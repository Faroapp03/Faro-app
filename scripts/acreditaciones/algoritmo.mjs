import { buscarAMano, prepararBuscador } from '../../motores/ocupaciones/src/index.ts';
import { conRelacionesCompactas } from '../../src/plataforma/relaciones-esco.ts';

const MAX_RESULTADOS = 12;

export function iniciar(datos) {
  const buscador = { ...datos, esco: conRelacionesCompactas(datos.esco) };
  prepararBuscador(buscador);
  return (texto, idioma) => buscarAMano(buscador, texto, idioma).slice(0, MAX_RESULTADOS);
}
