import { cargarCatalogo, fichaDelListado } from '../../recursos/catalogo-cursos/lector.js';
import { REFERENCIA } from '../catalogo-cursos/referencia.js';
import { CodigoNoValido } from './formato.js';
import { decodificarHoja } from './formato-hoja.js';

/** @import { BloquePlan, OpcionPlan, PlanElegido } from '../recorrido/plan-formacion/contrato.js' */
/** @import { ReferenciaCurso } from './formato-hoja.js' */

/**
 * @param {import('../../../src/catalogo-cursos/contrato.ts').EntregaCatalogo|null} catalogo
 * @param {ReferenciaCurso|null} referencia
 * @param {BloquePlan} bloque
 * @returns {OpcionPlan[]}
 */
function curso(catalogo, referencia, bloque) {
  if (!referencia || !catalogo) {
    return [];
  }
  const [tipo, id] = referencia;
  const oferta = catalogo.ofertas.find(({ unidad }) => unidad.tipo === tipo && unidad.id === id);
  const proveedor = catalogo.proveedores.find(({ id }) => id === oferta?.proveedor_id)?.nombre;
  if (!oferta || !proveedor) {
    throw new CodigoNoValido('Curso ausente del catálogo');
  }
  const { idiomas, origenIdioma } = fichaDelListado(oferta, proveedor);
  return [
    {
      oferta,
      proveedor,
      bloque,
      idioma: { idiomas, origen: origenIdioma },
      aprendizaje: null,
      requisitos: [],
      motivo: { es: '', ca: '' },
      porConfirmar: [],
    },
  ];
}

/**
 * @param {string} codigo
 * @param {AbortSignal} signal
 * @returns {Promise<PlanElegido>}
 */
export async function planDelCodigo(codigo, signal) {
  const datos = decodificarHoja(codigo);
  const catalogo =
    datos.ia || datos.digital
      ? await cargarCatalogo(REFERENCIA, new URL('./', location.href), (peticion) =>
          fetch(peticion, { signal: AbortSignal.any([signal, peticion.signal]) }),
        )
      : null;
  signal.throwIfAborted();

  return {
    version: 1,
    fuente: REFERENCIA,
    idioma: datos.idioma,
    confirmadoEl: datos.confirmadoEl,
    perfil: null,
    objetivo: '',
    preferencias: {
      inicio: datos.inicio,
      nivel: 'inicial',
      nivelDigital: 'inicial',
      idiomas: [],
      modalidad: 'cualquiera',
      aceptaRegistro: null,
    },
    disponibilidad: datos.disponibilidad,
    elecciones: [...curso(catalogo, datos.ia, 'ia'), ...curso(catalogo, datos.digital, 'digital')],
    requisitosConfirmados: [],
  };
}
