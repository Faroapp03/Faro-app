import type { EspacioAccesoPublicoDurable } from '../plataforma/acceso-publico/durable.ts';
import { AlmacenEncuestaDurable } from './cliente-durable.ts';
import { crearPuntoDeEncuesta, crearPuntoDeEncuestaAbierta, responderEstadoAbierta } from './punto-publico.ts';

export { RUTA_DE_LA_ENCUESTA, RUTA_DE_LA_ENCUESTA_ABIERTA, RUTA_ESTADO_ABIERTA } from './punto-publico.ts';

const recibirEncuesta = crearPuntoDeEncuesta();
const recibirAbierta = crearPuntoDeEncuestaAbierta();

export function responderEncuesta(
  peticion: Request,
  espacio: EspacioAccesoPublicoDurable | undefined,
  abierta = false,
): Promise<Response> {
  const recibir = abierta ? recibirAbierta : recibirEncuesta;
  return recibir(peticion, espacio ? new AlmacenEncuestaDurable(espacio) : undefined);
}

export function estadoEncuestaAbierta(
  peticion: Request,
  espacio: EspacioAccesoPublicoDurable | undefined,
): Promise<Response> {
  return responderEstadoAbierta(
    peticion,
    espacio ? () => new AlmacenEncuestaDurable(espacio).abiertaDisponible() : undefined,
  );
}
