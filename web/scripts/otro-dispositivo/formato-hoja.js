import { aBase64Url, deBase64Url } from '../base64url.js';
import { disponibilidadValida } from '../recorrido/plan-formacion/contrato.js';
import { CodigoNoValido, MAX_LETRAS_DEL_CODIGO } from './formato.js';

/** @import { IdiomaPlan, PlanElegido, DisponibilidadPlan } from '../recorrido/plan-formacion/contrato.js' */
/** @import { OfertaCatalogo } from '../../../src/catalogo-cursos/contrato.ts' */
/** @typedef {[OfertaCatalogo['unidad']['tipo'], string]} ReferenciaCurso */
/** @typedef {{ idioma: IdiomaPlan, confirmadoEl: string, inicio: string, disponibilidad: DisponibilidadPlan, ia: ReferenciaCurso|null, digital: ReferenciaCurso|null }} HojaCompartida */

export const PREFIJO_HOJA = 'hoja1-';
const CAMPOS_DE_LA_HOJA = 7;
const CODIGO_CURSO = /^[a-zA-Z0-9._:-]{1,72}$/u;

/** @param {unknown} dato @returns {dato is ReferenciaCurso|null} */
function referenciaValida(dato) {
  return (
    dato === null ||
    (Array.isArray(dato) &&
      dato.length === 2 &&
      (dato[0] === 'recurso' || dato[0] === 'edicion') &&
      typeof dato[1] === 'string' &&
      CODIGO_CURSO.test(dato[1]))
  );
}

/** @param {unknown} fecha @param {boolean} dia */
function fechaValida(fecha, dia) {
  if (typeof fecha !== 'string' || fecha.length !== (dia ? 10 : 24)) {
    return false;
  }
  const tiempo = Date.parse(fecha);
  return Number.isFinite(tiempo) && new Date(tiempo).toISOString().slice(0, fecha.length) === fecha;
}

/**
 * @param {PlanElegido} plan
 */
export function codificarHoja(plan) {
  /** @param {'ia'|'digital'} bloque @returns {ReferenciaCurso|null} */
  const referencia = (bloque) => {
    const unidad = plan.elecciones.find((opcion) => opcion.bloque === bloque)?.oferta.unidad;
    return unidad ? [unidad.tipo, unidad.id] : null;
  };
  const ia = referencia('ia');
  const digital = referencia('digital');
  if (!referenciaValida(ia) || !referenciaValida(digital)) {
    return null;
  }
  const datos = [
    plan.idioma,
    plan.confirmadoEl,
    plan.preferencias.inicio,
    plan.disponibilidad.dias,
    plan.disponibilidad.minutosPorDia,
    ia,
    digital,
  ];
  const codigo = PREFIJO_HOJA + aBase64Url(new TextEncoder().encode(JSON.stringify(datos)));
  return codigo.length <= MAX_LETRAS_DEL_CODIGO ? codigo : null;
}

/** @param {string} codigo @returns {HojaCompartida} */
export function decodificarHoja(codigo) {
  try {
    const bytes =
      codigo.startsWith(PREFIJO_HOJA) && codigo.length <= MAX_LETRAS_DEL_CODIGO
        ? deBase64Url(codigo.slice(PREFIJO_HOJA.length))
        : null;
    const datos = bytes && JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (Array.isArray(datos) && datos.length === CAMPOS_DE_LA_HOJA) {
      const [idioma, confirmadoEl, inicio, dias, minutosPorDia, ia, digital] = datos;
      const disponibilidad = { dias, minutosPorDia };
      if (
        (idioma === 'es' || idioma === 'ca') &&
        fechaValida(confirmadoEl, false) &&
        fechaValida(inicio, true) &&
        disponibilidadValida(disponibilidad) &&
        referenciaValida(ia) &&
        referenciaValida(digital) &&
        !(ia && digital && ia[0] === digital[0] && ia[1] === digital[1])
      ) {
        return { idioma, confirmadoEl, inicio, disponibilidad, ia, digital };
      }
    }
  } catch {}
  throw new CodigoNoValido('Hoja de ruta');
}
