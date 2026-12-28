import { esBooleano, esFormaDe, esListaDe, esNumero, esObjeto, esOpcional, esTexto } from './json.js';
import { pedirAlMotorLocal } from './motor-local/cliente.js';
import { antesDeQueNoCoincida } from './recorrido/instalacion-que-no-coincide.js';

const REVISION_MCP = '2026-07-28';
const RUTA_MCP = '/mcp';
const META = Object.freeze({
  'io.modelcontextprotocol/protocolVersion': REVISION_MCP,
  'io.modelcontextprotocol/clientCapabilities': Object.freeze({}),
});
const LISTA_INCOMPRENSIBLE = 'La lista de herramientas del servidor MCP no se entiende';
const NOMBRE_WEBMCP = /^[A-Za-z0-9_.-]{1,128}$/;
const MOTOR_SIN_RESPUESTA = 'El motor de Faro en este dispositivo no ha podido responder; vuelve a intentarlo.';
const RESULTADO_INCOMPRENSIBLE = 'El servidor MCP de este dispositivo ha respondido algo que no se entiende.';

/**
 * @typedef {{ registerTool: (herramienta: HerramientaWebMcp, opciones: { signal?: AbortSignal }) => Promise<void> }} ContextoDeModelo
 */
/**
 * @typedef {{ name: string, title: string, description: string, inputSchema: Record<string, unknown>,
 *   annotations: { readOnlyHint: boolean, untrustedContentHint: boolean },
 *   execute: (entrada: unknown, opciones: { signal?: AbortSignal }) => Promise<unknown> }} HerramientaWebMcp
 */
/** @typedef {typeof pedirAlMotorLocal} Transporte */

class FalloDelMcpLocal extends Error {}

const esAnotacionesMcp = esFormaDe({ readOnlyHint: esOpcional(esBooleano), openWorldHint: esOpcional(esBooleano) });
const esDefinicionMcp = esFormaDe({
  name: esTexto,
  title: esTexto,
  description: esTexto,
  inputSchema: esObjeto,
  annotations: esAnotacionesMcp,
});
/** @typedef {typeof esDefinicionMcp extends (valor: unknown) => valor is infer Forma ? Forma : never} DefinicionMcp */
const esListaMcp = esFormaDe({ tools: esListaDe(esDefinicionMcp) });
const esResultadoDeHerramienta = esFormaDe({
  content: esListaDe(esObjeto),
  isError: esOpcional(esBooleano),
  structuredContent: esOpcional(esObjeto),
});
const esRespuestaRpc = esFormaDe({ result: esObjeto });
const esErrorRpc = esFormaDe({ error: esFormaDe({ code: esNumero, message: esTexto }) });

/** @param {string} mensaje */
function errorParaElAsistente(mensaje) {
  return { content: [{ type: 'text', text: mensaje }], isError: true };
}

/**
 * @param {Response} respuesta
 * @returns {Promise<unknown>}
 */
async function cuerpoJson(respuesta) {
  try {
    return await respuesta.json();
  } catch {
    return null;
  }
}

/**
 * @param {Transporte} transporte
 * @param {string} metodo
 * @param {Record<string, unknown>} parametros
 * @param {AbortSignal | undefined} senal
 * @returns {Promise<Record<string, unknown>>}
 */
async function pedirAlMcp(transporte, metodo, parametros, senal) {
  senal?.throwIfAborted();
  /** @type {Record<string, string>} */
  const cabeceras = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    'mcp-protocol-version': REVISION_MCP,
    'mcp-method': metodo,
  };
  if (metodo === 'tools/call') {
    cabeceras['mcp-name'] = String(parametros.name);
  }
  const cuerpo = { jsonrpc: '2.0', id: crypto.randomUUID(), method: metodo, params: { ...parametros, _meta: META } };
  const opciones = {
    method: 'POST',
    headers: cabeceras,
    body: JSON.stringify(cuerpo),
    ...(senal ? { signal: senal } : {}),
  };
  const respuesta = await transporte(RUTA_MCP, opciones);
  const mensaje = await cuerpoJson(respuesta);
  senal?.throwIfAborted();
  if (esErrorRpc(mensaje)) {
    throw new FalloDelMcpLocal(mensaje.error.message);
  }
  if (!esRespuestaRpc(mensaje)) {
    throw new FalloDelMcpLocal(`${RESULTADO_INCOMPRENSIBLE} Estado HTTP: ${respuesta.status}.`);
  }
  return mensaje.result;
}

/**
 * @param {Record<string, unknown>} resultado
 * @returns {unknown}
 */
function respuestaParaElAsistente(resultado) {
  if (!esResultadoDeHerramienta(resultado)) {
    return errorParaElAsistente(RESULTADO_INCOMPRENSIBLE);
  }
  if (resultado.isError !== true && resultado.structuredContent) {
    return resultado.structuredContent;
  }
  return { content: resultado.content, isError: resultado.isError === true };
}

/**
 * @param {Transporte} transporte
 * @param {string} nombre
 * @param {unknown} entrada
 * @param {AbortSignal | undefined} senal
 * @returns {Promise<unknown>}
 */
async function ejecutarEnElDispositivo(transporte, nombre, entrada, senal) {
  /** @type {Record<string, unknown>} */
  let resultado;
  try {
    resultado = await pedirAlMcp(transporte, 'tools/call', { name: nombre, arguments: entrada }, senal);
  } catch (error) {
    if (senal?.aborted) {
      throw senal.reason;
    }
    if (error instanceof FalloDelMcpLocal) {
      return errorParaElAsistente(error.message);
    }
    if (error instanceof TypeError) {
      return errorParaElAsistente(MOTOR_SIN_RESPUESTA);
    }
    throw error;
  }
  return respuestaParaElAsistente(resultado);
}

/**
 * @param {DefinicionMcp} definicion
 * @returns {boolean}
 */
function sePuedeOfrecer({ name, annotations }) {
  return annotations.readOnlyHint === true && NOMBRE_WEBMCP.test(name);
}

/**
 * @param {DefinicionMcp} definicion
 * @param {Transporte} transporte
 * @returns {HerramientaWebMcp}
 */
function herramientaWebMcp({ name, title, description, inputSchema, annotations }, transporte) {
  return {
    name,
    title,
    description,
    inputSchema,
    annotations: { readOnlyHint: true, untrustedContentHint: annotations.openWorldHint === true },
    execute: (entrada, { signal }) => ejecutarEnElDispositivo(transporte, name, entrada, signal),
  };
}

/**
 * @param {unknown} valor
 * @returns {valor is ContextoDeModelo}
 */
function esContextoDeModelo(valor) {
  return (
    typeof valor === 'object' && valor !== null && 'registerTool' in valor && typeof valor.registerTool === 'function'
  );
}

/**
 * @param {ContextoDeModelo} contexto
 * @param {{ transporte?: Transporte, senal?: AbortSignal }} [opciones]
 * @returns {Promise<string[]>}
 */
export async function ofrecerHerramientas(contexto, { transporte = alMotorLocal, senal } = {}) {
  const lista = await pedirAlMcp(transporte, 'tools/list', {}, senal);
  senal?.throwIfAborted();
  if (!esListaMcp(lista)) {
    throw new FalloDelMcpLocal(LISTA_INCOMPRENSIBLE);
  }
  const ofrecidas = lista.tools.filter(sePuedeOfrecer).map((definicion) => herramientaWebMcp(definicion, transporte));
  const retirada = new AbortController();
  const alRetirar = () => retirada.abort(senal?.reason);
  senal?.addEventListener('abort', alRetirar, { once: true });
  const registros = await Promise.allSettled(
    ofrecidas.map((herramienta) => contexto.registerTool(herramienta, { signal: retirada.signal })),
  );
  const rechazado = registros.find((registro) => registro.status === 'rejected');
  if (rechazado) {
    retirada.abort(rechazado.reason);
    senal?.removeEventListener('abort', alRetirar);
    throw rechazado.reason;
  }
  senal?.throwIfAborted();
  return ofrecidas.map(({ name }) => name);
}

/**
 * @type {Transporte}
 */
function alMotorLocal(direccion, opciones) {
  return antesDeQueNoCoincida(pedirAlMotorLocal(direccion, opciones));
}

/**
 * @returns {ContextoDeModelo | null}
 */
export function contextoDeLaPagina() {
  const documento = globalThis.document;
  if (!documento || !('modelContext' in documento)) {
    return null;
  }
  return esContextoDeModelo(documento.modelContext) ? documento.modelContext : null;
}

const contexto = contextoDeLaPagina();
if (contexto) {
  void ofrecerHerramientas(contexto).catch((error) => {
    console.warn('Faro: no se ofrecen herramientas al asistente del navegador.', error);
  });
}
