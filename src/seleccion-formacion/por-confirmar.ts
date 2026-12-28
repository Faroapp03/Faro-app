import type { OfertaCatalogo } from '../catalogo-cursos/contrato.ts';
import type { IdiomaConOrigen } from '../catalogo-cursos/proyeccion-listado.ts';
import type { DatoPorConfirmar, PreferenciasSeleccion } from './contrato.ts';
import { idiomaPorConfirmar } from './idioma-del-plan.ts';

export function registroNoAceptado(oferta: OfertaCatalogo, aceptaRegistro: PreferenciasSeleccion['aceptaRegistro']) {
  const registro = oferta.hechos.requiere_registro_previo;
  return registro.motivo === 'conocido' && registro.valor === true && aceptaRegistro === false;
}

function modalidadPublicada(oferta: OfertaCatalogo): string | null {
  const modalidad = oferta.hechos.modalidad;
  return modalidad.motivo === 'conocido' && typeof modalidad.valor === 'string' ? modalidad.valor : null;
}

export function modalidadNoCoincide(oferta: OfertaCatalogo, pedida: PreferenciasSeleccion['modalidad']) {
  const publicada = modalidadPublicada(oferta);
  return pedida !== 'cualquiera' && publicada !== null && publicada !== pedida;
}

function modalidadPorConfirmar(oferta: OfertaCatalogo, pedida: PreferenciasSeleccion['modalidad']): boolean {
  return pedida !== 'cualquiera' && modalidadPublicada(oferta) === null;
}

function registroPorConfirmar(oferta: OfertaCatalogo): boolean {
  const registro = oferta.hechos.requiere_registro_previo;
  return registro.motivo !== 'conocido' || typeof registro.valor !== 'boolean';
}

export function datosPorConfirmar(
  oferta: OfertaCatalogo,
  idioma: IdiomaConOrigen,
  modalidadPedida: PreferenciasSeleccion['modalidad'],
): readonly DatoPorConfirmar[] {
  const datos: DatoPorConfirmar[] = [];
  if (registroPorConfirmar(oferta)) {
    datos.push('registro_previo');
  }
  if (idiomaPorConfirmar(idioma)) {
    datos.push('idioma');
  }
  if (modalidadPorConfirmar(oferta, modalidadPedida)) {
    datos.push('modalidad');
  }
  return datos;
}

export function primeroLoQueConsta<T>(elementos: readonly T[], pendientes: (elemento: T) => number): T[] {
  const completos = elementos.filter((elemento) => pendientes(elemento) === 0);
  const conPendientes = elementos.filter((elemento) => pendientes(elemento) > 0);
  return [...completos, ...conPendientes];
}
