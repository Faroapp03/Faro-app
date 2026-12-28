import { aBase64Url, deBase64Url } from '../base64url.js';
import { MAX_TAREAS_INFORME as MAX_TAREAS } from '../protocolo-web.js';
import { diaUtc, MS_POR_DIA } from '../tiempo.js';

const VERSION_DEL_FORMATO = 1;
const CLAVE_DEL_FRAGMENTO = 'pasar';
const FRAGMENTO = new RegExp(`^#${CLAVE_DEL_FRAGMENTO}=(.*)$`, 's');

export { MAX_TAREAS_INFORME as MAX_TAREAS } from '../protocolo-web.js';
export const MAX_LETRAS_DEL_CODIGO = 400;
export const TIEMPOS = Object.freeze(/** @type {const} */ (['mucho', 'algo', 'poco']));
export const PRIMER_DIA_DEL_FORMATO = '2026-10-01';
const IDIOMAS = Object.freeze(/** @type {const} */ (['es', 'ca']));
const ANIO_DEL_DIA_CERO = 2020;
const DIA_CERO = Date.UTC(ANIO_DEL_DIA_CERO, 0, 1);
const MAXIMO_DE_16_BITS = 0xffff;
const CIFRAS_DEL_GRUPO = 4;
const MAX_GRUPO = 9999;
const MAX_PARTE_ESCO = 999;
const MAX_NUMERO_DE_TAREA = 99;
const BYTES_MINIMOS_DEL_CODIGO = 3;
const BITS_POR_BYTE = 8;
const BANDERA = Object.freeze({ catalan: 1, esco: 2, secundario: 4, propuestoPorIa: 8, sinIa: 16 });
const BANDERAS_CONOCIDAS = Object.values(BANDERA).reduce((todas, bit) => todas | bit, 0);
const MAX_PARTES_ESCO = 4;

/**
 * @typedef {{ tareaOit: string, tiempo: 'mucho' | 'algo' | 'poco' }} TareaQueViaja
 * @typedef {{ idioma: 'es' | 'ca', isco08: string, ocupacionEsco?: string, isco08Secundario?: string,
 *   grupoPropuestoPorIa?: boolean, sinIa?: boolean, fecha: string, tareas: TareaQueViaja[], sinViajar: number }} Resultado
 */

export class CodigoNoValido extends Error {}

class Escritor {
  /** @type {number[]} */
  bytes = [];
  /** @param {number} valor */
  byte(valor) {
    this.bytes.push(valor & 0xff);
  }
  /** @param {number} valor */
  doble(valor) {
    this.byte(valor >> 8);
    this.byte(valor);
  }
}

class Lector {
  posicion = 0;
  /** @param {Uint8Array} bytes */
  constructor(bytes) {
    this.datos = bytes;
  }
  byte() {
    if (this.posicion >= this.datos.length) {
      rechazar('código cortado');
    }
    return /** @type {number} */ (this.datos[this.posicion++]);
  }
  doble() {
    return (this.byte() << 8) | this.byte();
  }
  /** @param {number} valor @param {number} min @param {number} max */
  entre(valor, min, max) {
    if (valor < min || valor > max) {
      rechazar(`valor ${valor} fuera de [${min}, ${max}]`);
    }
    return valor;
  }
}

/**
 * @param {string} motivo
 * @returns {never}
 */
function rechazar(motivo) {
  throw new CodigoNoValido(motivo);
}

/** @param {string} codigo @returns {Uint8Array} */
function bytesDelCodigo(codigo) {
  return (codigo && deBase64Url(codigo)) || rechazar('no es base64url');
}

/** @param {string} grupo @returns {number} */
function grupoANumero(grupo) {
  if (!/^\d{4}$/.test(grupo)) {
    rechazar(`grupo «${grupo}»`);
  }
  return Number(grupo);
}

/** @param {number} numero */
function numeroAGrupo(numero) {
  return String(numero).padStart(CIFRAS_DEL_GRUPO, '0');
}

/** @param {number} dias */
function diasAFecha(dias) {
  return diaUtc(DIA_CERO + dias * MS_POR_DIA);
}

/**
 * @param {string} fecha
 * @returns {number}
 */
function fechaADias(fecha) {
  const ms = Date.parse(`${fecha}T00:00:00Z`);
  const dias = (ms - DIA_CERO) / MS_POR_DIA;
  const real = Number.isInteger(dias) && dias >= 0 && dias <= MAXIMO_DE_16_BITS && diasAFecha(dias) === fecha;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !real) {
    rechazar(`fecha «${fecha}»`);
  }
  return dias;
}

/** @param {string} codigo */
function partesEsco(codigo) {
  if (!/^\d{4}(\.\d{1,3}){1,4}$/.test(codigo)) {
    rechazar(`ocupación ESCO «${codigo}»`);
  }
  const [grupo, ...partes] = codigo.split('.');
  if (partes.some((parte) => parte !== String(Number(parte)))) {
    rechazar(`ocupación ESCO «${codigo}»`);
  }
  return { grupo: Number(grupo), partes: partes.map(Number) };
}

/** @param {string} id */
function partesTarea(id) {
  const encaja = /^(\d{4})-([1-9]\d?)$/.exec(id);
  if (!encaja) {
    rechazar(`tarea «${id}»`);
  }
  return { grupo: Number(encaja[1]), numero: Number(encaja[2]) };
}

/** @param {Resultado} resultado */
function banderasDe(resultado) {
  let banderas = resultado.idioma === 'ca' ? BANDERA.catalan : 0;
  if (resultado.ocupacionEsco) {
    banderas |= BANDERA.esco;
  }
  if (resultado.isco08Secundario) {
    banderas |= BANDERA.secundario;
  }
  if (resultado.grupoPropuestoPorIa) {
    banderas |= BANDERA.propuestoPorIa;
  }
  if (resultado.sinIa) {
    banderas |= BANDERA.sinIa;
  }
  return banderas;
}

/** @param {Resultado} resultado */
function comprobarCoherencia(resultado) {
  if (resultado.isco08Secundario === resultado.isco08) {
    rechazar('el mismo grupo dos veces');
  }
  if (!resultado.tareas.length && !(resultado.sinViajar ?? 0)) {
    rechazar('sin tareas');
  }
}

/** @param {Resultado} resultado */
function comprobarAntesDeCodificar(resultado) {
  if (!IDIOMAS.includes(resultado.idioma)) {
    rechazar(`idioma «${resultado.idioma}»`);
  }
  if (resultado.tareas.length > MAX_TAREAS) {
    rechazar('demasiadas tareas');
  }
  if (new Set(resultado.tareas.map((tarea) => tarea.tareaOit)).size !== resultado.tareas.length) {
    rechazar('repetida');
  }
  const sinViajar = resultado.sinViajar ?? 0;
  if (!Number.isInteger(sinViajar) || sinViajar < 0 || sinViajar + resultado.tareas.length > MAX_TAREAS) {
    rechazar('tareas sin viajar');
  }
  comprobarCoherencia(resultado);
}

/** @param {string} codigo @returns {Uint8Array} */
function bytesComprobados(codigo) {
  if (typeof codigo !== 'string' || !codigo || codigo.length > MAX_LETRAS_DEL_CODIGO) {
    rechazar('longitud');
  }
  const bytes = bytesDelCodigo(codigo);
  if (bytes.length < BYTES_MINIMOS_DEL_CODIGO) {
    rechazar('código cortado');
  }
  const cuerpo = bytes.subarray(0, -2);
  const alto = /** @type {number} */ (bytes[bytes.length - 2]);
  const bajo = /** @type {number} */ (bytes[bytes.length - 1]);
  if (crc16(cuerpo) !== ((alto << 8) | bajo)) {
    rechazar('la suma no cuadra');
  }
  return cuerpo;
}

/** @param {Lector} lector */
function leerEsco(lector) {
  const grupo = lector.entre(lector.doble(), 0, MAX_GRUPO);
  const cuantas = lector.entre(lector.byte(), 1, MAX_PARTES_ESCO);
  const partes = Array.from({ length: cuantas }, () => lector.entre(lector.doble(), 0, MAX_PARTE_ESCO));
  return [numeroAGrupo(grupo), ...partes].join('.');
}

/** @param {Lector} lector @returns {TareaQueViaja[]} */
function leerTareas(lector) {
  const cuantas = lector.entre(lector.byte(), 0, MAX_TAREAS);
  const tareas = Array.from({ length: cuantas }, () => {
    const grupo = numeroAGrupo(lector.entre(lector.doble(), 0, MAX_GRUPO));
    const numero = lector.entre(lector.byte(), 1, MAX_NUMERO_DE_TAREA);
    const tiempo = /** @type {TareaQueViaja['tiempo']} */ (TIEMPOS[lector.entre(lector.byte(), 0, TIEMPOS.length - 1)]);
    return { tareaOit: `${grupo}-${numero}`, tiempo };
  });
  if (new Set(tareas.map((tarea) => tarea.tareaOit)).size !== tareas.length) {
    rechazar('tarea repetida');
  }
  return tareas;
}

const POLINOMIO_CRC16 = 0x1021;
const BIT_ALTO_DEL_CRC = 0x8000;

/** @param {Uint8Array} bytes @returns {number} */
export function crc16(bytes) {
  let crc = MAXIMO_DE_16_BITS;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < BITS_POR_BYTE; bit++) {
      const desplazado = (crc << 1) & MAXIMO_DE_16_BITS;
      crc = crc & BIT_ALTO_DEL_CRC ? desplazado ^ POLINOMIO_CRC16 : desplazado;
    }
  }
  return crc;
}

/**
 * @param {Resultado} resultado
 * @returns {string}
 */
export function codificar(resultado) {
  comprobarAntesDeCodificar(resultado);
  const sinViajar = resultado.sinViajar ?? 0;
  const escritor = new Escritor();
  escritor.byte(VERSION_DEL_FORMATO);
  escritor.byte(banderasDe(resultado));
  escritor.doble(grupoANumero(resultado.isco08));
  escritor.doble(fechaADias(resultado.fecha));
  if (resultado.ocupacionEsco) {
    const { grupo, partes } = partesEsco(resultado.ocupacionEsco);
    escritor.doble(grupo);
    escritor.byte(partes.length);
    for (const parte of partes) {
      escritor.doble(parte);
    }
  }
  if (resultado.isco08Secundario) {
    escritor.doble(grupoANumero(resultado.isco08Secundario));
  }
  escritor.byte(resultado.tareas.length);
  for (const { tareaOit, tiempo } of resultado.tareas) {
    const { grupo, numero } = partesTarea(tareaOit);
    if (!TIEMPOS.includes(tiempo)) {
      rechazar(`tiempo «${tiempo}»`);
    }
    escritor.doble(grupo);
    escritor.byte(numero);
    escritor.byte(TIEMPOS.indexOf(tiempo));
  }
  escritor.byte(sinViajar);
  escritor.doble(crc16(Uint8Array.from(escritor.bytes)));
  return aBase64Url(Uint8Array.from(escritor.bytes));
}

/**
 * @param {string} codigo
 * @returns {Resultado}
 */
export function decodificar(codigo) {
  const lector = new Lector(bytesComprobados(codigo));
  if (lector.byte() !== VERSION_DEL_FORMATO) {
    rechazar('otra versión');
  }
  const banderas = lector.byte();
  if (banderas & ~BANDERAS_CONOCIDAS) {
    rechazar('bandera desconocida');
  }
  /** @type {Resultado} */
  const resultado = {
    idioma: banderas & BANDERA.catalan ? 'ca' : 'es',
    isco08: numeroAGrupo(lector.entre(lector.doble(), 0, MAX_GRUPO)),
    fecha: diasAFecha(lector.doble()),
    tareas: [],
    sinViajar: 0,
  };
  if (banderas & BANDERA.esco) {
    resultado.ocupacionEsco = leerEsco(lector);
  }
  if (banderas & BANDERA.secundario) {
    resultado.isco08Secundario = numeroAGrupo(lector.entre(lector.doble(), 0, MAX_GRUPO));
  }
  if (banderas & BANDERA.propuestoPorIa) {
    resultado.grupoPropuestoPorIa = true;
  }
  if (banderas & BANDERA.sinIa) {
    resultado.sinIa = true;
  }
  resultado.tareas = leerTareas(lector);
  resultado.sinViajar = lector.entre(lector.byte(), 0, MAX_TAREAS - resultado.tareas.length);
  if (lector.posicion !== lector.datos.length) {
    rechazar('bytes de más');
  }
  comprobarCoherencia(resultado);
  return resultado;
}

/**
 * @param {Resultado} resultado
 * @param {Date} [ahora]
 */
export function comprobarFecha(resultado, ahora = new Date()) {
  const manana = diaUtc(ahora.getTime() + MS_POR_DIA);
  if (resultado.fecha < PRIMER_DIA_DEL_FORMATO || resultado.fecha > manana) {
    rechazar(`fecha «${resultado.fecha}»`);
  }
}

/**
 * @param {string} fragmento
 * @returns {string | null}
 */
export function codigoDelFragmento(fragmento) {
  const encaja = FRAGMENTO.exec(fragmento);
  return encaja ? /** @type {string} */ (encaja[1]) : null;
}

/**
 * @param {string} base
 * @param {string} codigo
 * @returns {string}
 */
export function enlaceConCodigo(base, codigo) {
  const enlace = new URL('recorrido.html', base);
  enlace.hash = `${CLAVE_DEL_FRAGMENTO}=${codigo}`;
  return enlace.href;
}
