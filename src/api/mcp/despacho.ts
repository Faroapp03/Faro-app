import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { esObjeto } from '../../comun/json.ts';
import { MS_POR_MINUTO } from '../../comun/tiempo.ts';
import { VERSION_FARO } from '../../comun/version.ts';
import type { AmbitoConsulta } from './consultas.ts';
import { type FirmadorMcp, firmarResultado } from './firma-de-respuesta.ts';
import { definiciones, llamarHerramientaConElMotor } from './herramientas.ts';
import {
  CODIGO,
  ErrorMcp,
  type ErrorRpc,
  META,
  metaDe,
  type PeticionRpc,
  type RespuestaRpc,
  respuestaRpc,
  VERSION_MODERNA,
  VERSION_SIN_CABECERA,
  VERSIONES,
  VERSIONES_ANTERIORES,
  valorDeCabecera,
} from './protocolo.ts';
import { leerRecurso, listaDeRecursos } from './recursos.ts';

export interface Respondido {
  estado: number;
  cuerpo: RespuestaRpc | ErrorRpc | null;
  cabeceras?: Record<string, string>;
}

export type AmbitoDespacho = AmbitoConsulta;

type Epoca = 'vigente' | 'anterior';

const SERVIDOR = { name: 'faro', title: 'Faro', version: VERSION_FARO };
const CAPACIDADES = { tools: { listChanged: false }, resources: { listChanged: false } };
const MINUTOS_DE_CACHE = 60;
const CACHE = { ttlMs: MINUTOS_DE_CACHE * MS_POR_MINUTO, cacheScope: 'public' } as const;
const INSTRUCCIONES =
  'Datos comprobados de Faro sobre el trabajo y la IA generativa en Cataluña. De solo lectura y sin llamadas a modelos durante la consulta. Antes de buscar, Faro retira los datos personales que reconoce su filtro. No envíes datos personales en las consultas. Busca la ocupación con buscar_ocupacion y confirma el grupo con la persona antes de usar ficha_grupo, formacion_oficial, acreditacion_competencias o contexto_del_grupo. Cita la procedencia de cada respuesta y distingue lo oficial de lo elaborado por Faro. Es orientación, no una decisión sobre nadie.';

const NOMBRE_EN_CABECERA = new Map<string, (parametros: Record<string, unknown>) => unknown>([
  ['tools/call', (parametros) => parametros.name],
  ['resources/read', (parametros) => parametros.uri],
]);

function comprobarCabeceras(cabeceras: Headers, { metodo, parametros }: PeticionRpc): void {
  const metodoDeCabecera = cabeceras.get('mcp-method');
  if (metodoDeCabecera !== metodo) {
    throw new ErrorMcp(
      CODIGO.cabeceras,
      'Header mismatch: Mcp-Method no coincide con el cuerpo',
      ESTADO_HTTP.solicitudIncorrecta,
    );
  }
  const nombre = NOMBRE_EN_CABECERA.get(metodo)?.(parametros);
  if (nombre === undefined) {
    return;
  }
  const crudo = cabeceras.get('mcp-name');
  if (crudo === null || valorDeCabecera(crudo) !== nombre) {
    throw new ErrorMcp(
      CODIGO.cabeceras,
      'Header mismatch: Mcp-Name no coincide con el cuerpo',
      ESTADO_HTTP.solicitudIncorrecta,
    );
  }
}

function versionNoAdmitida() {
  return new ErrorMcp(CODIGO.version, 'Unsupported protocol version', ESTADO_HTTP.solicitudIncorrecta, {
    supported: VERSIONES,
  });
}

function epocaDe(cabeceras: Headers, peticion: PeticionRpc): Epoca {
  if (peticion.metodo === 'initialize') {
    return 'anterior';
  }
  const meta = metaDe(peticion.parametros);
  const pedida = meta[META.version];
  const deCabecera = cabeceras.get('mcp-protocol-version');
  if (pedida === undefined) {
    if (deCabecera === VERSION_MODERNA) {
      throw new ErrorMcp(CODIGO.parametros, `Falta ${META.version} en _meta`, ESTADO_HTTP.solicitudIncorrecta);
    }
    const anterior = deCabecera ?? VERSION_SIN_CABECERA;
    const anteriores: readonly string[] = VERSIONES_ANTERIORES;
    if (!anteriores.includes(anterior)) {
      throw versionNoAdmitida();
    }
    return 'anterior';
  }
  if (deCabecera !== pedida) {
    throw new ErrorMcp(
      CODIGO.cabeceras,
      'Header mismatch: MCP-Protocol-Version no coincide con _meta',
      ESTADO_HTTP.solicitudIncorrecta,
    );
  }
  if (pedida !== VERSION_MODERNA) {
    throw versionNoAdmitida();
  }
  const capacidades = meta[META.capacidades];
  if (!esObjeto(capacidades)) {
    throw new ErrorMcp(CODIGO.parametros, `Falta ${META.capacidades} en _meta`, ESTADO_HTTP.solicitudIncorrecta);
  }
  comprobarCabeceras(cabeceras, peticion);
  return 'vigente';
}

function sinCursor(parametros: Record<string, unknown>): void {
  if (parametros.cursor !== undefined) {
    throw new ErrorMcp(CODIGO.parametros, 'Cursor no válido');
  }
}

function saludo(parametros: Record<string, unknown>, instrucciones = INSTRUCCIONES) {
  const pedida = parametros.protocolVersion;
  const anteriores: readonly string[] = VERSIONES_ANTERIORES;
  const version = typeof pedida === 'string' && anteriores.includes(pedida) ? pedida : VERSIONES_ANTERIORES[0];
  return { protocolVersion: version, capabilities: CAPACIDADES, serverInfo: SERVIDOR, instructions: instrucciones };
}

async function resultadoDe(ambito: AmbitoDespacho, epoca: Epoca, { metodo, parametros }: PeticionRpc) {
  const instrucciones = INSTRUCCIONES;
  switch (metodo) {
    case 'tools/list':
      sinCursor(parametros);
      return {
        cacheable: true,
        resultado: {
          tools: definiciones(),
        },
      };
    case 'tools/call':
      return {
        cacheable: false,
        resultado: await llamarHerramientaConElMotor(ambito, parametros),
      };
    case 'resources/list':
      sinCursor(parametros);
      return { cacheable: true, resultado: { resources: listaDeRecursos() } };
    case 'resources/read':
      return { cacheable: true, resultado: leerRecurso(parametros) };
  }
  if (epoca === 'vigente' && metodo === 'server/discover') {
    const descubrir = { supportedVersions: VERSIONES, capabilities: CAPACIDADES, instructions: instrucciones };
    return { cacheable: true, resultado: descubrir };
  }
  if (epoca === 'anterior' && metodo === 'initialize') {
    return { cacheable: false, resultado: saludo(parametros, instrucciones) };
  }
  if (epoca === 'anterior' && metodo === 'ping') {
    return { cacheable: false, resultado: {} };
  }
  return undefined;
}

export async function despachar(
  ambito: AmbitoDespacho,
  cabeceras: Headers,
  peticion: PeticionRpc,
  firmador: FirmadorMcp | null = null,
): Promise<Respondido> {
  const epoca = epocaDe(cabeceras, peticion);
  const atendido = await resultadoDe(ambito, epoca, peticion);
  if (!atendido) {
    throw new ErrorMcp(
      CODIGO.metodo,
      'Method not found',
      epoca === 'vigente' ? ESTADO_HTTP.noEncontrado : ESTADO_HTTP.correcto,
    );
  }
  const resultado: Record<string, unknown> =
    epoca === 'anterior'
      ? { ...atendido.resultado }
      : {
          resultType: 'complete',
          ...atendido.resultado,
          ...(atendido.cacheable ? CACHE : {}),
          _meta: { [META.servidor]: SERVIDOR },
        };
  const cuerpo = firmador ? await firmarResultado(resultado, firmador) : resultado;
  return { estado: 200, cuerpo: respuestaRpc(peticion.id, cuerpo) };
}
