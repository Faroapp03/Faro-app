import type { ConAlmacenDeEncuesta } from './panel-http.ts';
import {
  crearPuntoDeEncuesta,
  crearPuntoDeEncuestaAbierta,
  RUTA_DE_LA_ENCUESTA,
  RUTA_DE_LA_ENCUESTA_ABIERTA,
  RUTA_ESTADO_ABIERTA,
  responderEstadoAbierta,
} from './punto-publico.ts';

export function crearEntradasNode(montaje: ConAlmacenDeEncuesta | undefined) {
  const recibir = crearPuntoDeEncuesta();
  const recibirAbierta = crearPuntoDeEncuestaAbierta();
  const encuesta = montaje?.encuesta;
  const responderAbierta = encuesta?.responderAbierta?.bind(encuesta);
  const almacen = responderAbierta ? { responderAbierta } : undefined;
  const leerDisponible = montaje === undefined ? async () => false : encuesta?.abiertaDisponible?.bind(encuesta);
  return [
    [RUTA_ESTADO_ABIERTA, (peticion: Request) => responderEstadoAbierta(peticion, leerDisponible)],
    [RUTA_DE_LA_ENCUESTA, (peticion: Request) => recibir(peticion, encuesta)],
    [RUTA_DE_LA_ENCUESTA_ABIERTA, (peticion: Request) => recibirAbierta(peticion, almacen)],
  ] as const;
}
