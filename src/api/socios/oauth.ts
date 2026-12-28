import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { cabecerasDeDesafio } from '../../seguridad/desafio-http.ts';
import { type ContextoApi, redDe } from '../contexto-api.ts';
import { leerTextoLimitado } from '../cuerpo.ts';
import { type MotivoDelProblema, problema, SolicitudInvalida, TIPO_JSON } from '../errores.ts';
import { AccesoPublicoNoDisponible } from './acceso-publico.ts';
import { autenticarSocio, type SocioAutenticado } from './registro.ts';
import { RevocacionesLlenas } from './revocaciones.ts';
import {
  buscarSocio,
  consumirCredencialGlobal,
  consumirToken,
  destinoDe,
  HORA_S,
  REINO,
  respuestaDeUnProblema,
  respuestaJson,
  type ServidorDeSocios,
  tokenVigente,
  transporteSeguro,
} from './servidor-socios.ts';
import {
  AMBITO_DE_LECTURA,
  type Destino,
  type Reclamaciones,
  TIPO_DE_TOKEN,
  VIDA_DEL_TOKEN_S,
} from './token-de-acceso.ts';

const TIPO_FORMULARIO = 'application/x-www-form-urlencoded';
const CREDENCIALES_DEL_CLIENTE = 'client_credentials';
const DESAFIO_BASIC = `Basic realm="${REINO}", charset="UTF-8"`;
const BASIC = /^Basic +([A-Za-z0-9+/]+={0,2})$/i;
const MAX_SECRETO_CARACTERES = 256;
const REINTENTO_DE_REVOCACION_S = VIDA_DEL_TOKEN_S;

const descodificador = new TextDecoder('utf-8', { fatal: true });

type Atencion = (formulario: ReadonlyMap<string, string>, autenticado: SocioAutenticado) => Promise<Response>;

class ErrorDeOAuth extends Error {
  override readonly name = 'ErrorDeOAuth';
  readonly estado: number;
  readonly motivo: MotivoDelProblema;
  readonly codigo: string;

  constructor(estado: number, motivo: MotivoDelProblema, codigo: string, detalle: string) {
    super(detalle);
    this.estado = estado;
    this.motivo = motivo;
    this.codigo = codigo;
  }
}

function peticionMalHecha(detalle: string) {
  return new ErrorDeOAuth(ESTADO_HTTP.solicitudIncorrecta, 'solicitud_invalida', 'invalid_request', detalle);
}
function sinCredencialesValidas() {
  return new ErrorDeOAuth(
    ESTADO_HTTP.noAutenticado,
    'credenciales_no_validas',
    'invalid_client',
    'Las credenciales del socio no son válidas.',
  );
}

function respuestaDeErrorDeOAuth(error: ErrorDeOAuth): Response {
  const cuerpo = problema(error.estado, error.motivo, error.message, { error: error.codigo });
  return respuestaDeUnProblema(cuerpo, cabecerasDeDesafio(error.estado, DESAFIO_BASIC), TIPO_JSON);
}

function deFormulario(texto: string): string | null {
  try {
    return decodeURIComponent(texto.replaceAll('+', ' '));
  } catch (error) {
    if (!(error instanceof URIError)) {
      throw error;
    }
    return null;
  }
}

function credencialesBasic(cabecera: string | null): { id: string; secreto: string } | null {
  const codificadas = cabecera?.match(BASIC)?.[1];
  if (!codificadas) {
    return null;
  }
  let texto: string;
  try {
    texto = descodificador.decode(Uint8Array.from(atob(codificadas), (letra) => letra.charCodeAt(0)));
  } catch (error) {
    if (!(error instanceof DOMException || error instanceof TypeError)) {
      throw error;
    }
    return null;
  }
  const separador = texto.indexOf(':');
  if (separador < 0) {
    return null;
  }
  const id = deFormulario(texto.slice(0, separador));
  const secreto = deFormulario(texto.slice(separador + 1));
  if (id === null || secreto === null || secreto.length > MAX_SECRETO_CARACTERES) {
    return null;
  }
  return { id, secreto };
}

async function leerFormulario(peticion: Request): Promise<ReadonlyMap<string, string>> {
  const primero = (peticion.headers.get('content-type') ?? '').split(';')[0] as string;
  const tipo = primero.trim().toLowerCase();
  if (tipo !== TIPO_FORMULARIO) {
    throw peticionMalHecha(`El cuerpo debe enviarse como ${TIPO_FORMULARIO}.`);
  }
  let texto: string;
  try {
    texto = await leerTextoLimitado(peticion);
  } catch (error) {
    if (error instanceof SolicitudInvalida) {
      throw peticionMalHecha('La petición es demasiado grande.');
    }
    throw error;
  }
  const formulario = new Map<string, string>();
  for (const [nombre, valor] of new URLSearchParams(texto)) {
    if (formulario.has(nombre)) {
      throw peticionMalHecha('Cada parámetro va una sola vez.');
    }
    formulario.set(nombre, valor);
  }
  return formulario;
}

async function autenticar(
  servidor: ServidorDeSocios,
  peticion: Request,
  formulario: ReadonlyMap<string, string>,
): Promise<SocioAutenticado> {
  const cabecera = peticion.headers.get('authorization');
  if (formulario.has('client_secret') && cabecera !== null) {
    throw peticionMalHecha('Las credenciales van solo en la cabecera Authorization.');
  }
  const credenciales = credencialesBasic(cabecera);
  if (!credenciales) {
    throw sinCredencialesValidas();
  }
  const idDelCuerpo = formulario.get('client_id');
  if (idDelCuerpo !== undefined && idDelCuerpo !== credenciales.id) {
    throw peticionMalHecha('El client_id del cuerpo no es el de la cabecera Authorization.');
  }
  const socio = await buscarSocio(servidor, credenciales.id);
  const autenticado = autenticarSocio(socio, credenciales.secreto);
  if (!autenticado) {
    throw sinCredencialesValidas();
  }
  return autenticado;
}

function demasiadasPeticionesConCredenciales(): Response {
  return respuestaDeUnProblema(
    problema(
      ESTADO_HTTP.demasiadasPeticiones,
      'demasiadas_peticiones',
      'Demasiadas peticiones con credenciales. Vuelve a intentarlo más tarde.',
    ),
  );
}

async function conOAuth(
  contexto: ContextoApi,
  servidor: ServidorDeSocios,
  peticion: Request,
  atencion: Atencion,
): Promise<Response> {
  try {
    if (!transporteSeguro(peticion)) {
      throw peticionMalHecha('La API institucional solo atiende por HTTPS.');
    }
    if (!(await servidor.limites.credencialesPorRed(redDe(contexto, peticion)))) {
      return demasiadasPeticionesConCredenciales();
    }
    const formulario = await leerFormulario(peticion);
    const autenticado = await autenticar(servidor, peticion, formulario);
    if (!(await consumirCredencialGlobal(servidor))) {
      return demasiadasPeticionesConCredenciales();
    }
    return await atencion(formulario, autenticado);
  } catch (error) {
    if (error instanceof AccesoPublicoNoDisponible) {
      return respuestaDeUnProblema(problema(ESTADO_HTTP.noDisponible, 'no_configurado', error.message));
    }
    if (error instanceof ErrorDeOAuth) {
      return respuestaDeErrorDeOAuth(error);
    }
    throw error;
  }
}

function comprobarConcesion(formulario: ReadonlyMap<string, string>): void {
  const concesion = formulario.get('grant_type');
  if (concesion === undefined) {
    throw peticionMalHecha('Falta grant_type.');
  }
  if (concesion !== CREDENCIALES_DEL_CLIENTE) {
    const detalle = `Esta API solo admite grant_type=${CREDENCIALES_DEL_CLIENTE}.`;
    throw new ErrorDeOAuth(ESTADO_HTTP.solicitudIncorrecta, 'concesion_no_admitida', 'unsupported_grant_type', detalle);
  }
}

function destinoSolicitado(
  formulario: ReadonlyMap<string, string>,
  peticion: Request,
): { destino: Destino; ambito: string } {
  const pedido = formulario.get('scope') ?? AMBITO_DE_LECTURA;
  const ambito = pedido.split(' ').every((valor) => valor === AMBITO_DE_LECTURA) ? AMBITO_DE_LECTURA : pedido;
  if (ambito !== AMBITO_DE_LECTURA) {
    throw new ErrorDeOAuth(
      ESTADO_HTTP.solicitudIncorrecta,
      'ambito_no_valido',
      'invalid_scope',
      'El ámbito solicitado no está concedido al cliente.',
    );
  }
  const destino = destinoDe(peticion);
  const recurso = formulario.get('resource');
  if (recurso !== undefined && recurso !== destino.audiencia) {
    throw peticionMalHecha('El recurso no corresponde al ámbito solicitado.');
  }
  return { destino, ambito };
}

async function tokenConocido(
  servidor: ServidorDeSocios,
  token: string,
  peticion: Request,
  vigente: boolean,
): Promise<Reclamaciones | null> {
  return vigente ? tokenVigente(servidor, token, peticion) : servidor.emisor.comprobar(token, destinoDe(peticion));
}

function tokenDelFormulario(formulario: ReadonlyMap<string, string>): string {
  const token = formulario.get('token');
  if (!token) {
    throw peticionMalHecha('Falta token.');
  }
  return token;
}

export function atenderToken(contexto: ContextoApi, servidor: ServidorDeSocios, peticion: Request): Promise<Response> {
  return conOAuth(contexto, servidor, peticion, async (formulario, autenticado) => {
    comprobarConcesion(formulario);
    const { destino, ambito } = destinoSolicitado(formulario, peticion);
    if (!(await consumirToken(servidor, autenticado.socio.id))) {
      const detalle = 'Esta institución ha pedido demasiados tokens en la hora UTC actual: reutiliza el que tiene.';
      return respuestaDeUnProblema(problema(ESTADO_HTTP.demasiadasPeticiones, 'demasiadas_peticiones', detalle), {
        'retry-after': String(HORA_S),
      });
    }
    const { token, reclamaciones } = await servidor.emisor.emitir(autenticado, destino, ambito);
    return respuestaJson(ESTADO_HTTP.correcto, {
      access_token: token,
      token_type: TIPO_DE_TOKEN,
      expires_in: VIDA_DEL_TOKEN_S,
      scope: reclamaciones.scope,
    });
  });
}

export function atenderRevocacion(
  contexto: ContextoApi,
  servidor: ServidorDeSocios,
  peticion: Request,
): Promise<Response> {
  return conOAuth(contexto, servidor, peticion, async (formulario, autenticado) => {
    const reclamaciones = await tokenConocido(servidor, tokenDelFormulario(formulario), peticion, false);
    if (!reclamaciones) {
      return respuestaJson(ESTADO_HTTP.correcto, null);
    }
    if (reclamaciones.client_id !== autenticado.socio.id) {
      throw new ErrorDeOAuth(
        ESTADO_HTTP.solicitudIncorrecta,
        'token_de_otro_socio',
        'unauthorized_client',
        'Ese token es de otro socio.',
      );
    }
    try {
      await servidor.revocaciones.revocar(reclamaciones.jti, reclamaciones.exp);
    } catch (error) {
      if (!(error instanceof RevocacionesLlenas)) {
        throw error;
      }
      const detalle = 'No se ha podido revocar el token: sigue vivo. Vuelve a intentarlo más tarde.';
      const reintento = { 'retry-after': String(REINTENTO_DE_REVOCACION_S) };
      return respuestaDeUnProblema(problema(ESTADO_HTTP.noDisponible, 'revocacion_no_disponible', detalle), reintento);
    }
    return respuestaJson(ESTADO_HTTP.correcto, null);
  });
}

export function atenderIntrospeccion(
  contexto: ContextoApi,
  servidor: ServidorDeSocios,
  peticion: Request,
): Promise<Response> {
  return conOAuth(contexto, servidor, peticion, async (formulario, autenticado) => {
    const reclamaciones = await tokenConocido(servidor, tokenDelFormulario(formulario), peticion, true);
    if (!reclamaciones || reclamaciones.client_id !== autenticado.socio.id) {
      return respuestaJson(ESTADO_HTTP.correcto, { active: false });
    }
    const { credencial: _interna, ...publicas } = reclamaciones;
    return respuestaJson(ESTADO_HTTP.correcto, { active: true, token_type: TIPO_DE_TOKEN, ...publicas });
  });
}
