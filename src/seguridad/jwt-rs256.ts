import { deBase64Url } from '../comun/base64url.js';
import { cabecerasIdentidadWeb } from '../comun/identidad-web.ts';
import { esObjeto } from '../comun/json.ts';
import { MS_POR_MINUTO, MS_POR_SEGUNDO } from '../comun/tiempo.ts';

const PARTES_DE_UN_JWT = 3;
const ALGORITMO_JWT = 'RS256';
const ALGORITMO_CRIPTO: { name: string; hash: string } = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const VIGENCIA_CLAVES_MS = 60 * MS_POR_MINUTO;
const MIN_ENTRE_DESCARGAS_MS = MS_POR_MINUTO;
export const ESPERA_CLAVES_MS = 5000;

export type PeticionHttpJwt = typeof fetch;
export interface AplicacionJwtRs256 {
  readonly emisor: string;
  readonly audiencia: string;
  readonly urlClaves: string;
}
export type VerificadorJwtRs256 = (token: string) => Promise<Readonly<Record<string, unknown>> | null>;

export class ClavesNoDisponibles extends Error {
  override name = 'ClavesNoDisponibles';
}

interface JwtLeido {
  cabecera: { alg?: unknown; kid?: unknown };
  contenido: Record<string, unknown>;
  firmado: Uint8Array<ArrayBuffer>;
  firma: Uint8Array<ArrayBuffer>;
}

interface ClavePublica {
  kty: 'RSA';
  alg?: string;
  use?: string;
  key_ops?: string[];
  n: string;
  e: string;
  kid: string;
}

const codificador = new TextEncoder();
const descodificador = new TextDecoder();

function objetoDe(texto: string): Record<string, unknown> | null {
  const bytes = deBase64Url(texto);
  if (!bytes) {
    return null;
  }
  try {
    const valor: unknown = JSON.parse(descodificador.decode(bytes));
    return esObjeto(valor) ? valor : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    return null;
  }
}

function leerJwt(token: string): JwtLeido | null {
  const partes = token.split('.');
  if (partes.length !== PARTES_DE_UN_JWT) {
    return null;
  }
  const [cabeceraCodificada, contenidoCodificado, firmaCodificada] = partes;
  if (cabeceraCodificada === undefined || contenidoCodificado === undefined || firmaCodificada === undefined) {
    return null;
  }
  const cabecera = objetoDe(cabeceraCodificada);
  const contenido = objetoDe(contenidoCodificado);
  const firma = deBase64Url(firmaCodificada);
  if (!cabecera || !contenido || !firma) {
    return null;
  }
  return { cabecera, contenido, firmado: codificador.encode(`${partes[0]}.${partes[1]}`), firma };
}

function contenidoVigente(contenido: JwtLeido['contenido'], aplicacion: AplicacionJwtRs256, ahora: number): boolean {
  const audiencias = Array.isArray(contenido.aud) ? contenido.aud : [contenido.aud];
  if (!audiencias.includes(aplicacion.audiencia) || contenido.iss !== aplicacion.emisor) {
    return false;
  }
  if (typeof contenido.exp !== 'number' || !Number.isFinite(contenido.exp) || contenido.exp * MS_POR_SEGUNDO <= ahora) {
    return false;
  }
  return (
    contenido.nbf === undefined ||
    (typeof contenido.nbf === 'number' && Number.isFinite(contenido.nbf) && contenido.nbf * MS_POR_SEGUNDO <= ahora)
  );
}

function permiteVerificar(operaciones: unknown): boolean {
  return (
    operaciones === undefined ||
    (Array.isArray(operaciones) && operaciones.every((op) => typeof op === 'string') && operaciones.includes('verify'))
  );
}

function esClaveDeFirma(clave: Record<string, unknown>): clave is Record<string, unknown> & ClavePublica {
  if (
    clave.kty !== 'RSA' ||
    typeof clave.kid !== 'string' ||
    (clave.use !== undefined && clave.use !== 'sig') ||
    (clave.alg !== undefined && clave.alg !== ALGORITMO_JWT) ||
    clave.d !== undefined
  ) {
    return false;
  }
  return (
    typeof clave.n === 'string' &&
    deBase64Url(clave.n) !== null &&
    typeof clave.e === 'string' &&
    deBase64Url(clave.e) !== null &&
    permiteVerificar(clave.key_ops)
  );
}

async function importarClave(clave: ClavePublica): Promise<CryptoKey | null> {
  try {
    return await crypto.subtle.importKey('jwk', clave, ALGORITMO_CRIPTO, false, ['verify']);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'DataError') {
      return null;
    }
    throw error;
  }
}

async function descargarClaves(urlClaves: string, pedir: PeticionHttpJwt): Promise<Map<string, CryptoKey>> {
  let respuesta: Response;
  try {
    respuesta = await pedir(urlClaves, {
      headers: { ...cabecerasIdentidadWeb() },
      signal: AbortSignal.timeout(ESPERA_CLAVES_MS),
    });
  } catch (error) {
    throw new ClavesNoDisponibles('no se han podido pedir las claves JWKS', { cause: error });
  }
  if (!respuesta.ok) {
    throw new ClavesNoDisponibles(`las claves JWKS han respondido ${respuesta.status}`);
  }
  let cuerpo: unknown;
  try {
    cuerpo = await respuesta.json();
  } catch (error) {
    throw new ClavesNoDisponibles('las claves JWKS no son JSON', { cause: error });
  }
  const claves = new Map<string, CryptoKey>();
  const vistos = new Set<string>();
  const recibidas = esObjeto(cuerpo) && Array.isArray(cuerpo.keys) ? cuerpo.keys.filter(esObjeto) : [];
  for (const clave of recibidas) {
    if (!esClaveDeFirma(clave)) {
      continue;
    }
    if (vistos.has(clave.kid)) {
      claves.delete(clave.kid);
      continue;
    }
    vistos.add(clave.kid);
    const importada = await importarClave(clave);
    if (importada) {
      claves.set(clave.kid, importada);
    }
  }
  return claves;
}

function clavesDelEquipo(
  urlClaves: string,
  pedir: PeticionHttpJwt,
  ahora: () => number,
): (kid: string) => Promise<CryptoKey | null> {
  let claves = new Map<string, CryptoKey>();
  let descargadas = Number.NEGATIVE_INFINITY;
  let ultimoIntento = Number.NEGATIVE_INFINITY;
  let enCurso: Promise<void> | null = null;
  const descargar = (): Promise<void> => {
    ultimoIntento = ahora();
    const tarea = descargarClaves(urlClaves, pedir)
      .then((nuevas) => {
        const fin = ahora();
        if (enCurso !== tarea || fin - ultimoIntento >= ESPERA_CLAVES_MS) {
          throw new ClavesNoDisponibles('la descarga de claves ya no está vigente');
        }
        claves = nuevas;
        descargadas = fin;
      })
      .finally(() => {
        if (enCurso === tarea) {
          enCurso = null;
        }
      });
    enCurso = tarea;
    return tarea;
  };
  const esperar = async (tarea: Promise<void>, ms: number) => {
    const plazo = Promise.withResolvers<never>();
    const reloj = setTimeout(() => {
      if (enCurso === tarea) {
        enCurso = null;
      }
      plazo.reject(new ClavesNoDisponibles('se ha agotado el plazo del servicio de claves'));
    }, ms);
    try {
      await Promise.race([tarea, plazo.promise]);
    } finally {
      clearTimeout(reloj);
    }
  };
  return async (kid) => {
    if (enCurso) {
      const transcurrido = Math.max(0, ahora() - ultimoIntento);
      if (transcurrido >= ESPERA_CLAVES_MS) {
        enCurso = null;
      } else {
        await esperar(enCurso, ESPERA_CLAVES_MS - transcurrido);
      }
    }
    const antiguas = ahora() - descargadas >= VIGENCIA_CLAVES_MS;
    const puedePedir = ahora() - ultimoIntento >= MIN_ENTRE_DESCARGAS_MS;
    if ((antiguas || !claves.has(kid)) && puedePedir) {
      await esperar(descargar(), ESPERA_CLAVES_MS);
    }
    if (ahora() - descargadas >= VIGENCIA_CLAVES_MS) {
      return null;
    }
    return claves.get(kid) ?? null;
  };
}

export function crearVerificadorJwtRs256(
  aplicacion: AplicacionJwtRs256,
  pedir: PeticionHttpJwt,
  ahora: () => number,
): VerificadorJwtRs256 {
  const configuracion = { ...aplicacion };
  const claveDe = clavesDelEquipo(configuracion.urlClaves, pedir, ahora);
  return async (token) => {
    const jwt = leerJwt(token);
    if (!jwt || jwt.cabecera.alg !== ALGORITMO_JWT || typeof jwt.cabecera.kid !== 'string') {
      return null;
    }
    if (!contenidoVigente(jwt.contenido, configuracion, ahora())) {
      return null;
    }
    const clave = await claveDe(jwt.cabecera.kid);
    if (clave === null || !(await crypto.subtle.verify(ALGORITMO_CRIPTO, clave, jwt.firma, jwt.firmado))) {
      return null;
    }
    if (!contenidoVigente(jwt.contenido, configuracion, ahora())) {
      return null;
    }
    return Object.freeze(jwt.contenido);
  };
}
