export const PRIMER_ANALISIS_DEL_PAQUETE = 'PRIMER_ANALISIS_DEL_PAQUETE';

export const ARCHIVOS_DEL_PRIMER_ANALISIS = [
  'esco.json',
  'oit.json',
  'clasificaciones.json',
  'exposicion-cambra.json',
  'textos.json',
  'correspondencia-eures.json',
  'ocupados.json',
  'catalan.json',
  'vectores-movil.json',
  'clasificador-movil.json',
];

const DEL_PRIMER_ANALISIS = new Set(ARCHIVOS_DEL_PRIMER_ANALISIS);
const MS_ENTRE_AVISOS_DE_BYTES = 250;

/** @param {string} archivo @returns {boolean} */
export const esDelPrimerAnalisis = (archivo) => DEL_PRIMER_ANALISIS.has(archivo);

/**
 * @param {readonly string[]} nombres
 * @param {ReadonlySet<string>} faltan
 * @param {{ peso: (archivo: string) => number, total: number, exacto: boolean }} pesos
 * @param {(avance: { archivos: number, guardados: number, bytes: number, total: number, exacto: boolean,
 *   primerAnalisis: { archivos: number, guardados: number, bytes: number, total: number } }, bytesEnCurso?: number) => void} contar
 */
export function avanceDeLaCopia(nombres, faltan, { peso, total, exacto }, contar) {
  /** @param {readonly string[]} archivos */
  const cuenta = (archivos) => ({
    archivos: archivos.length,
    guardados: archivos.filter((archivo) => !faltan.has(archivo)).length,
    bytes: archivos.filter((archivo) => !faltan.has(archivo)).reduce((suma, archivo) => suma + peso(archivo), 0),
    total: archivos.reduce((suma, archivo) => suma + peso(archivo), 0),
  });
  const avance = {
    ...cuenta(nombres),
    total,
    exacto,
    primerAnalisis: cuenta(nombres.filter(esDelPrimerAnalisis)),
  };
  /** @type {Map<string, number>} */
  const enCurso = new Map();
  let ultimoAviso = Date.now();
  contar(avance);
  /** @param {string} archivo */
  const guardar = (archivo) => {
    enCurso.delete(archivo);
    avance.guardados += 1;
    avance.bytes += peso(archivo);
    if (esDelPrimerAnalisis(archivo)) {
      avance.primerAnalisis.guardados += 1;
      avance.primerAnalisis.bytes += peso(archivo);
    }
    emitir();
  };
  function emitir() {
    ultimoAviso = Date.now();
    const bytesEnCurso = Array.from(enCurso.values()).reduce((suma, bytes) => suma + bytes, 0);
    contar(avance, bytesEnCurso);
  }
  /** @param {string} archivo @param {number} bytes */
  const recibir = (archivo, bytes) => {
    if (!exacto || !esDelPrimerAnalisis(archivo)) {
      return;
    }
    enCurso.set(archivo, Math.min(bytes, peso(archivo)));
    if (Date.now() - ultimoAviso >= MS_ENTRE_AVISOS_DE_BYTES || bytes === 0) {
      emitir();
    }
  };
  return { guardar, recibir };
}

/**
 * @param {readonly (readonly [archivo: string, huella: string])[]} pendientes
 * @param {(tanda: readonly (readonly [archivo: string, huella: string])[]) => Promise<string[]>} guardar
 * @param {() => void} alGuardarElPrimerAnalisis
 * @returns {Promise<string[]>}
 */
export async function guardarPorOrden(pendientes, guardar, alGuardarElPrimerAnalisis) {
  const fallos = await guardar(pendientes.filter(([archivo]) => esDelPrimerAnalisis(archivo)));
  if (fallos.length) {
    return fallos;
  }
  alGuardarElPrimerAnalisis();
  return guardar(pendientes.filter(([archivo]) => !esDelPrimerAnalisis(archivo)));
}

/**
 * @type {{ manifiesto: string, respuesta: () => Response, archivos: ReadonlySet<string>,
 *   deLaCopia: (clave: string) => Promise<Response | undefined> } | null}
 */
let primerAnalisisAnotado = null;

/**
 * @param {typeof primerAnalisisAnotado} anotado
 */
export function anotarElPrimerAnalisis(anotado) {
  primerAnalisisAnotado = anotado;
}

/**
 * @param {string} clave
 * @returns {Promise<Response | null>}
 */
export async function delPrimerAnalisisGuardado(clave) {
  const anotado = primerAnalisisAnotado;
  if (!anotado) {
    return null;
  }
  if (clave === anotado.manifiesto) {
    return anotado.respuesta();
  }
  if (!anotado.archivos.has(clave)) {
    return null;
  }
  return (await anotado.deLaCopia(clave)) ?? null;
}
