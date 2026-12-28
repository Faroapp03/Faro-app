import { esCalendario } from '../../../recursos/catalogo-cursos/lector.js';
import { crear } from '../../dom.js';
import { escribir } from '../../idioma.js';
import { conVersiones, enIdioma, traducible } from '../../textos.js';
import { avisosPorConfirmar, textoDelLimite, textoDelRitmo } from '../plan-formacion/ficha-oferta.js';

/** @import { OpcionPlan, RequisitoRevisado } from '../../../../src/seleccion-formacion/contrato.ts' */
/** @param {string} clave */
const t = (clave) => traducible(`formacion.dos.${clave}`);
/** @param {string} clave */
const parrafo = (clave) => escribir(crear('p'), t(clave));
/**
 * @param {RequisitoRevisado} requisito
 * @returns {import('../../textos.js').Parte}
 */
export function textoDeRequisito(requisito) {
  if (requisito.resumen) {
    return conVersiones({ es: requisito.resumen.es, ca: requisito.resumen.ca });
  }
  return requisito.idioma ? enIdioma(requisito.descripcion, requisito.idioma) : requisito.descripcion;
}
/** @param {string} clave @param {readonly RequisitoRevisado[]} requisitos */
function bloqueDeRequisitos(clave, requisitos) {
  const elementos = requisitos.map((r) => escribir(crear('li'), textoDeRequisito(r)));
  return crear('div', {}, parrafo(clave), crear('ul', {}, ...elementos));
}
/**
 * @param {OpcionPlan} opcion
 */
function requisitosDeOpcion(opcion) {
  if (!opcion.aprendizaje) {
    return [parrafo('sin-ficha')];
  }
  const condiciones = opcion.requisitos.filter((r) => r.caso !== 'informativa');
  const informacion = opcion.requisitos.filter((r) => r.caso === 'informativa');
  if (condiciones.length === 0 && informacion.length === 0) {
    return [parrafo('sin-requisitos')];
  }
  return [
    ...(condiciones.length > 0 ? [bloqueDeRequisitos('requisitos', condiciones)] : []),
    ...(informacion.length > 0 ? [bloqueDeRequisitos('informacion', informacion)] : []),
  ];
}
/** @param {OpcionPlan} opcion */
export function condicionesDeOpcion(opcion) {
  const { oferta } = opcion;
  const { hechos } = oferta;
  const lista = [];
  if (hechos.sincronia.motivo === 'conocido') {
    lista.push(
      escribir(crear('p'), conVersiones({ es: textoDelRitmo(opcion, 'es'), ca: textoDelRitmo(opcion, 'ca') })),
    );
  }
  const registro = hechos.requiere_registro_previo;
  if (registro.motivo === 'conocido' && typeof registro.valor === 'boolean') {
    lista.push(parrafo(registro.valor ? 'registro-si' : 'registro-no'));
  }
  const catalan = avisosPorConfirmar(opcion, 'ca');
  for (const [indice, es] of avisosPorConfirmar(opcion, 'es').entries()) {
    lista.push(escribir(crear('p'), conVersiones({ es, ca: catalan[indice] ?? es })));
  }
  const limite = { es: textoDelLimite(opcion, 'es'), ca: textoDelLimite(opcion, 'ca') };
  if (limite.es && limite.ca) {
    lista.push(escribir(crear('p'), conVersiones({ es: limite.es, ca: limite.ca })));
  }
  if (
    !oferta.preinscripcion &&
    (hechos.calendario_matricula.motivo !== 'conocido' || !esCalendario(hechos.calendario_matricula.valor))
  ) {
    lista.push(parrafo('sin-matricula'));
  }
  lista.push(...requisitosDeOpcion(opcion));

  return lista;
}
