import { objetoAdministrativo, respuestaAdministrativaInvalida } from './contrato-comun.js';
import { leerSesionActiva } from './contratos.js';
import { EXITO } from './estados-http-panel.js';

/** @typedef {import('./cliente.js').Privado} Privado */
/** @typedef {import('./cliente.js').Trabajo} Trabajo */
/** @typedef {'participante'|'profesional'} TipoEncuesta */
/** @typedef {Readonly<{id:string,numero:number,tipo:TipoEncuesta,nombre:string|null,emitidos:number,consumidos:number,sinUsar:number}>} LoteEncuesta */
/** @typedef {Readonly<{respuestas:number,suma:number}>} EscalaPregunta */
/** @typedef {Readonly<{criterio:'proporcion',favorables:number,base:number,fueraDeLaBase:number,objetivo:number}>|Readonly<{criterio:'media',objetivo:number}>} MetaPregunta */
/** @typedef {Readonly<{denominador:number,valores:Readonly<Record<string,number>>,escala:EscalaPregunta|null,meta:MetaPregunta|null}>} RecuentoPregunta */
/** @typedef {Readonly<{respuestas:number,preguntas:Readonly<Record<string,RecuentoPregunta>>}>} RecuentoTipo */
/** @typedef {Readonly<{emitidos:number,consumidos:number,sinUsar:number}>} TotalTipo */
/** @typedef {Readonly<{numero:number,nombre:string,inicio:string|null,cierre:string|null,abierta:boolean,invitaciones:number,respuestas:number}>} RondaEncuesta */
/** @typedef {Readonly<{version:3,ronda:RondaEncuesta,rondas:readonly RondaEncuesta[],cuestionario:string,abierta:boolean,lotes:readonly LoteEncuesta[],totales:Readonly<Record<TipoEncuesta,TotalTipo>>,recuentos:Readonly<Record<TipoEncuesta,RecuentoTipo>>|null}>} ResultadosEncuesta */
/** @typedef {Readonly<{codigo:string,enlaceRelativo:string}>} CodigoEncuesta */
/**
 * @typedef {{tipo:TipoEncuesta,cantidad:number,nombre:string,compartido?:true}} PedidoLote
 */

const ESCALA = Object.freeze(['1', '2', '3', '4', '5']);
export const CUESTIONARIO_ENCUESTA = 'faro-piloto-3';
export const PREGUNTAS_ENCUESTA = Object.freeze({
  participante: Object.freeze({
    informe: Object.freeze(['visto', 'sin_ver']),
    ocupacion: Object.freeze(['si', 'en_parte', 'no']),
    comprension: ESCALA,
    confianza: ESCALA,
    formacion: Object.freeze([...ESCALA, 'sin_ver']),
    inscripcion: Object.freeze(['ya', 'pronto', 'no_se', 'no', 'ninguno']),
    facilidad: ESCALA,
    dificultad: Object.freeze([
      'entrar',
      'describir_trabajo',
      'elegir_tareas',
      'entender_informe',
      'encontrar_formacion',
      'nada',
    ]),
    acompanamiento: Object.freeze(['por_mi_cuenta', 'orientacion', 'otra_persona']),
    recomendacion: Object.freeze(['si', 'quiza', 'no']),
  }),
  profesional: Object.freeze({
    ayudaOrientacion: ESCALA,
    explicarCambio: ESCALA,
    encajeFormacion: ESCALA,
    fiabilidad: ESCALA,
    mejora: Object.freeze([
      'explicacion_informe',
      'ocupacion',
      'datos_fuentes',
      'formacion',
      'uso_sesion',
      'accesibilidad',
      'nada',
    ]),
  }),
});
export const TIPOS_ENCUESTA = /** @type {const} */ (['participante', 'profesional']);
export const MINIMO_LOTE = 3;
export const MAXIMO_LOTE = 200;
export const MAXIMO_NOMBRE = 60;
const MAXIMO_LOTES = 50;
const MAXIMO_RONDAS = 20;
const VERSION_RESULTADOS = 3;
const CLAVES_RESULTADOS = Object.freeze([
  'version',
  'ronda',
  'rondas',
  'cuestionario',
  'abierta',
  'lotes',
  'totales',
  'recuentos',
]);
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const INCORRECTO = 400;
const CONFLICTO = 409;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ENLACES = Object.freeze({ participante: '/inicio.html#invitacion=', profesional: '/encuesta.html#codigo=' });
const CODIGO = /^(PART|PROF)(-[0-9A-HJKMNP-TV-Z]{4}){7}$/;
const PREFIJOS = Object.freeze({ participante: 'PART', profesional: 'PROF' });

/** @param {unknown} valor */
function natural(valor) {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < 0) {
    return respuestaAdministrativaInvalida();
  }
  return valor;
}
/** @param {unknown} valor @returns {TipoEncuesta} */
function tipo(valor) {
  return valor === 'participante' || valor === 'profesional' ? valor : respuestaAdministrativaInvalida();
}
const NO_ADMITIDOS_EN_NOMBRE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]/u;
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;
/**
 * @param {unknown} valor
 */
export function nombreDeEntidadValido(valor) {
  if (typeof valor !== 'string' || !valor.isWellFormed()) {
    return false;
  }
  const longitud = [...valor].length;
  return (
    longitud >= 1 &&
    longitud <= MAXIMO_NOMBRE &&
    valor === valor.trim() &&
    !NO_ADMITIDOS_EN_NOMBRE.test(valor) &&
    VISIBLE.test(valor)
  );
}
/** @param {unknown} entrada @returns {LoteEncuesta} */
function leerLote(entrada) {
  const d = objetoAdministrativo(entrada, ['id', 'numero', 'tipo', 'nombre', 'emitidos', 'consumidos', 'sinUsar']);
  const emitidos = natural(d.emitidos);
  const consumidos = natural(d.consumidos);
  const sinUsar = natural(d.sinUsar);
  if (
    typeof d.id !== 'string' ||
    !UUID.test(d.id) ||
    natural(d.numero) < 1 ||
    (d.nombre !== null && !nombreDeEntidadValido(d.nombre)) ||
    consumidos + sinUsar > emitidos
  ) {
    return respuestaAdministrativaInvalida();
  }
  return Object.freeze({
    id: d.id,
    numero: /** @type {number} */ (d.numero),
    tipo: tipo(d.tipo),
    nombre: /** @type {string|null} */ (d.nombre),
    emitidos,
    consumidos,
    sinUsar,
  });
}
/**
 * @param {unknown} entrada
 * @param {number} denominador
 * @returns {EscalaPregunta|null}
 */
function leerEscala(entrada, denominador) {
  if (entrada === null) {
    return null;
  }
  const d = objetoAdministrativo(entrada, ['respuestas', 'suma']);
  const respuestas = natural(d.respuestas);
  const suma = natural(d.suma);
  if (respuestas > denominador || suma > respuestas * ESCALA.length) {
    return respuestaAdministrativaInvalida();
  }
  return Object.freeze({ respuestas, suma });
}
/**
 * @param {unknown} entrada
 * @param {number} denominador
 * @returns {MetaPregunta|null}
 */
function leerMeta(entrada, denominador) {
  if (entrada === null) {
    return null;
  }
  const criterio =
    entrada && typeof entrada === 'object' ? /** @type {{criterio?:unknown}} */ (entrada).criterio : null;
  if (criterio === 'media') {
    const d = objetoAdministrativo(entrada, ['criterio', 'objetivo']);
    return Object.freeze({ criterio, objetivo: natural(d.objetivo) });
  }
  const d = objetoAdministrativo(entrada, ['criterio', 'favorables', 'base', 'fueraDeLaBase', 'objetivo']);
  const favorables = natural(d.favorables);
  const base = natural(d.base);
  const fueraDeLaBase = natural(d.fueraDeLaBase);
  if (d.criterio !== 'proporcion' || favorables > base || base + fueraDeLaBase !== denominador) {
    return respuestaAdministrativaInvalida();
  }
  return Object.freeze({ criterio: 'proporcion', favorables, base, fueraDeLaBase, objetivo: natural(d.objetivo) });
}
/** @param {unknown} entrada @param {readonly string[]} valores @returns {RecuentoPregunta} */
function leerRecuentoPregunta(entrada, valores) {
  const p = objetoAdministrativo(entrada, ['denominador', 'valores', 'escala', 'meta']);
  const v = objetoAdministrativo(p.valores, [...valores]);
  const cuentas = Object.fromEntries(valores.map((valor) => [valor, natural(v[valor])]));
  const denominador = natural(p.denominador);
  if (Object.values(cuentas).reduce((a, b) => a + b, 0) !== denominador) {
    return respuestaAdministrativaInvalida();
  }
  return Object.freeze({
    denominador,
    valores: Object.freeze(cuentas),
    escala: leerEscala(p.escala, denominador),
    meta: leerMeta(p.meta, denominador),
  });
}
/** @param {unknown} entrada @param {TipoEncuesta} clase @param {boolean} [piloto] @returns {RecuentoTipo} */
function leerRecuentoTipo(entrada, clase, piloto = false) {
  const d = objetoAdministrativo(entrada, ['respuestas', 'preguntas']);
  const preguntas = PREGUNTAS_ENCUESTA[clase];
  const dadas = objetoAdministrativo(d.preguntas, Object.keys(preguntas));
  /** @type {Record<string,RecuentoPregunta>} */
  const leidas = {};
  for (const [pregunta, valores] of Object.entries(preguntas)) {
    if (!piloto || dadas[pregunta] !== null) {
      leidas[pregunta] = leerRecuentoPregunta(dadas[pregunta], valores);
    }
  }
  return Object.freeze({ respuestas: natural(d.respuestas), preguntas: Object.freeze(leidas) });
}
/**
 * @param {unknown} entrada
 * @returns {RondaEncuesta}
 */
function leerRonda(entrada) {
  const d = objetoAdministrativo(entrada, [
    'numero',
    'nombre',
    'inicio',
    'cierre',
    'abierta',
    'invitaciones',
    'respuestas',
  ]);
  const dia = (/** @type {unknown} */ valor) => valor === null || (typeof valor === 'string' && DIA.test(valor));
  const invitaciones = natural(d.invitaciones);
  const respuestas = natural(d.respuestas);
  if (
    natural(d.numero) < 1 ||
    !nombreDeEntidadValido(d.nombre) ||
    !dia(d.inicio) ||
    !dia(d.cierre) ||
    typeof d.abierta !== 'boolean' ||
    (d.abierta && d.cierre !== null) ||
    respuestas > invitaciones
  ) {
    return respuestaAdministrativaInvalida();
  }
  return Object.freeze({
    numero: /** @type {number} */ (d.numero),
    nombre: /** @type {string} */ (d.nombre),
    inicio: /** @type {string|null} */ (d.inicio),
    cierre: /** @type {string|null} */ (d.cierre),
    abierta: d.abierta,
    invitaciones,
    respuestas,
  });
}
/**
 * @param {unknown} lista
 * @param {RondaEncuesta} ronda
 */
function leerRondas(lista, ronda) {
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > MAXIMO_RONDAS) {
    return respuestaAdministrativaInvalida();
  }
  const rondas = lista.map(leerRonda);
  const enOrden = rondas.every((r, i) => i === 0 || r.numero > (rondas[i - 1]?.numero ?? 0));
  const abiertaAlFinal = rondas.every((r, i) => !r.abierta || i === rondas.length - 1);
  if (!enOrden || !abiertaAlFinal || !rondas.some((r) => JSON.stringify(r) === JSON.stringify(ronda))) {
    return respuestaAdministrativaInvalida();
  }
  return Object.freeze(rondas);
}
/** @param {unknown} entrada @returns {TotalTipo} */
function leerTotal(entrada) {
  const d = objetoAdministrativo(entrada, ['emitidos', 'consumidos', 'sinUsar']);
  return Object.freeze({
    emitidos: natural(d.emitidos),
    consumidos: natural(d.consumidos),
    sinUsar: natural(d.sinUsar),
  });
}
/**
 * @param {unknown} entrada
 * @returns {ResultadosEncuesta}
 */
export function leerResultadosEncuesta(entrada) {
  const d = objetoAdministrativo(entrada, [...CLAVES_RESULTADOS]);
  if (
    d.version !== VERSION_RESULTADOS ||
    d.cuestionario !== CUESTIONARIO_ENCUESTA ||
    typeof d.abierta !== 'boolean' ||
    !Array.isArray(d.lotes) ||
    d.lotes.length > MAXIMO_LOTES
  ) {
    return respuestaAdministrativaInvalida();
  }
  const lotes = d.lotes.map(leerLote);
  if (lotes.some((lote, i) => i > 0 && lote.numero <= (lotes[i - 1]?.numero ?? 0))) {
    return respuestaAdministrativaInvalida();
  }
  const totales = objetoAdministrativo(d.totales, [...TIPOS_ENCUESTA]);
  if (d.abierta ? d.recuentos !== null : d.recuentos === null) {
    return respuestaAdministrativaInvalida();
  }
  const recuentos = d.recuentos === null ? null : objetoAdministrativo(d.recuentos, [...TIPOS_ENCUESTA]);
  const ronda = leerRonda(d.ronda);
  if (ronda.abierta !== d.abierta) {
    return respuestaAdministrativaInvalida();
  }
  return Object.freeze({
    version: VERSION_RESULTADOS,
    ronda,
    rondas: leerRondas(d.rondas, ronda),
    cuestionario: CUESTIONARIO_ENCUESTA,
    abierta: d.abierta,
    lotes: Object.freeze(lotes),
    totales: Object.freeze({
      participante: leerTotal(totales.participante),
      profesional: leerTotal(totales.profesional),
    }),
    recuentos: recuentos
      ? Object.freeze({
          participante: leerRecuentoTipo(recuentos.participante, 'participante', true),
          profesional: leerRecuentoTipo(recuentos.profesional, 'profesional', true),
        })
      : null,
  });
}
/** @param {unknown} entrada @param {LoteEncuesta} lote @param {number} cuantos @returns {readonly CodigoEncuesta[]} */
function leerCodigos(entrada, lote, cuantos) {
  if (!Array.isArray(entrada) || entrada.length !== cuantos) {
    return respuestaAdministrativaInvalida();
  }
  const vistos = new Set();
  return Object.freeze(
    entrada.map((item) => {
      const d = objetoAdministrativo(item, ['codigo', 'enlaceRelativo']);
      if (
        typeof d.codigo !== 'string' ||
        !CODIGO.test(d.codigo) ||
        !d.codigo.startsWith(`${PREFIJOS[lote.tipo]}-`) ||
        vistos.has(d.codigo) ||
        d.enlaceRelativo !== `${ENLACES[lote.tipo]}${d.codigo}`
      ) {
        return respuestaAdministrativaInvalida();
      }
      vistos.add(d.codigo);
      return Object.freeze({ codigo: d.codigo, enlaceRelativo: d.enlaceRelativo });
    }),
  );
}
/**
 * @param {unknown} cuerpo
 * @param {PedidoLote} pedido
 */
function leerLoteCreado(cuerpo, pedido) {
  const d = objetoAdministrativo(cuerpo, ['estado', 'sesion', 'lote', 'codigos']);
  const lote = leerLote(d.lote);
  if (
    d.estado !== 'activa' ||
    lote.tipo !== pedido.tipo ||
    lote.emitidos !== pedido.cantidad ||
    lote.nombre !== pedido.nombre ||
    lote.consumidos !== 0 ||
    lote.sinUsar !== lote.emitidos
  ) {
    return respuestaAdministrativaInvalida();
  }
  const codigos = leerCodigos(d.codigos, lote, pedido.compartido ? 1 : lote.emitidos);
  return { sesion: leerSesionActiva(d.sesion), lote, codigos };
}
/** @param {unknown} cuerpo */
function leerLectura(cuerpo) {
  const d = objetoAdministrativo(cuerpo, ['estado', 'sesion', 'encuesta']);
  if (d.estado !== 'activa') {
    return respuestaAdministrativaInvalida();
  }
  return { sesion: leerSesionActiva(d.sesion), encuesta: leerResultadosEncuesta(d.encuesta) };
}
/** @param {unknown} cuerpo */
function leerLecturaAbierta(cuerpo) {
  const d = objetoAdministrativo(cuerpo, ['estado', 'sesion', 'control', 'abierta']);
  const { habilitada, revision } = objetoAdministrativo(d.control, ['habilitada', 'revision']);
  const abierta = d.abierta === null ? null : leerRecuentoTipo(d.abierta, 'participante');
  if ((d.estado !== 'activa' && d.estado !== 'conflicto') || typeof habilitada !== 'boolean') {
    return respuestaAdministrativaInvalida();
  }
  if (abierta && Object.values(abierta.preguntas).some((pregunta) => pregunta.meta !== null)) {
    return respuestaAdministrativaInvalida();
  }
  return {
    estado: d.estado,
    sesion: leerSesionActiva(d.sesion),
    control: { habilitada, revision: natural(revision) },
    abierta,
  };
}

/**
 * @typedef {'lote_demasiado_pequeno'|'encuesta_cerrada'|'limite_lotes'|'cuestionario_anterior'|'ronda_abierta'|'limite_rondas'} ErrorEncuesta
 */
const CONFLICTOS = Object.freeze([
  'encuesta_cerrada',
  'limite_lotes',
  'cuestionario_anterior',
  'ronda_abierta',
  'limite_rondas',
]);
/** @param {{estado:number,cuerpo:unknown}} respuesta @returns {ErrorEncuesta|null} */
export function errorDeEncuesta(respuesta) {
  const cuerpo = respuesta.cuerpo;
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
    return null;
  }
  const d = /** @type {Record<string,unknown>} */ (cuerpo);
  const claves = Object.keys(d).sort().join(',');
  if (respuesta.estado === INCORRECTO && claves === 'error,minimo' && d.error === 'lote_demasiado_pequeno') {
    return d.minimo === MINIMO_LOTE ? 'lote_demasiado_pequeno' : null;
  }
  if (respuesta.estado === CONFLICTO && claves === 'error' && CONFLICTOS.includes(/** @type {string} */ (d.error))) {
    return /** @type {ErrorEncuesta} */ (d.error);
  }
  return null;
}
/** @typedef {{ejecutar:(p:Privado,o:'encuesta',f:(t:Trabajo)=>Promise<void>)=>Promise<import('./cliente.js').EstadoClientePanel>, enviar:(p:Privado,t:Trabajo,pedido:{ruta:string,cuerpo:object,token:string})=>Promise<{estado:number,cuerpo:unknown}>, vigente:(p:Privado,t:Trabajo)=>boolean, rechazar:(r:{estado:number,cuerpo:unknown})=>never, activar:(p:Privado,d:{controles:import('./cliente.js').DocumentoControles,sesion:import('./cliente.js').SesionPanelActiva},c:boolean)=>void}} Ayudas */
/**
 * @param {Privado} privado
 * @param {Ayudas} ayudas
 */
export function crearOperacionesEncuesta(privado, ayudas) {
  /**
   * @template T
   * @param {'resultados'|'resultados-abierta'|'cambiar-abierta'|'cerrar'|'crear-lote'|'abrir-ronda'} operacion
   * @param {object} cuerpo
   * @param {(cuerpo:unknown)=>{sesion:import('./cliente.js').SesionPanelActiva}&T} leer
   * @returns {Promise<T|{error:ErrorEncuesta}|null>}
   */
  async function solicitar(operacion, cuerpo, leer) {
    const anterior = privado.estado;
    if (anterior.estado !== 'activa' || !privado.token || privado.trabajo) {
      return null;
    }
    /** @type {T|{error:ErrorEncuesta}|null} */
    let resultado = null;
    await ayudas.ejecutar(privado, 'encuesta', async (trabajo) => {
      trabajo.mutacion = operacion !== 'resultados' && operacion !== 'resultados-abierta';
      const respuesta = await ayudas.enviar(privado, trabajo, {
        ruta: `encuesta/${operacion}`,
        cuerpo,
        token: privado.token,
      });
      if (!ayudas.vigente(privado, trabajo)) {
        return;
      }
      const error = errorDeEncuesta(respuesta);
      if (error && privado.sesion) {
        ayudas.activar(privado, { controles: anterior.controles, sesion: privado.sesion }, anterior.conflicto);
        resultado = { error };
        return;
      }
      if (respuesta.estado !== EXITO) {
        ayudas.rechazar(respuesta);
      }
      const leido = leer(respuesta.cuerpo);
      ayudas.activar(privado, { controles: anterior.controles, sesion: leido.sesion }, anterior.conflicto);
      resultado = leido;
    });
    return resultado;
  }
  return {
    consultarEncuestaAbierta: () => solicitar('resultados-abierta', {}, leerLecturaAbierta),
    cambiarEncuestaAbierta: (/** @type {import('../../src/encuesta/contrato-abierta.ts').CambioAbierta} */ cambio) =>
      solicitar('cambiar-abierta', cambio, leerLecturaAbierta),
    consultarEncuesta: (/** @type {number|null} */ ronda = null) =>
      solicitar('resultados', ronda === null ? {} : { ronda }, leerLectura),
    cerrarEncuesta: () => solicitar('cerrar', {}, leerLectura),
    abrirRondaEncuesta: (/** @type {string} */ nombre) => solicitar('abrir-ronda', { nombre }, leerLectura),
    crearLoteEncuesta: (/** @type {PedidoLote} */ pedido) => {
      const { tipo, cantidad, nombre } = pedido;
      const cuerpo = pedido.compartido ? { tipo, cantidad, nombre, compartido: true } : { tipo, cantidad, nombre };
      return solicitar('crear-lote', cuerpo, (c) => leerLoteCreado(c, pedido));
    },
  };
}
