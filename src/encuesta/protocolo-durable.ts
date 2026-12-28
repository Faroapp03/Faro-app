import { leerAccesoSesionPanel } from '../administracion/sesion.ts';
import { responderOperacionPrivada } from '../plataforma/acceso-publico/respuesta-durable.ts';
import {
  type AlmacenEncuesta,
  leerCeldas,
  leerDia,
  leerNombreRonda,
  leerNumeroRonda,
  leerRespuestaRecibida,
  objetoCerrado,
} from './contrato.ts';
import { leerCambioAbierta } from './contrato-abierta.ts';
import { leerLoteNuevo } from './contrato-lotes.ts';

const RUTAS = new Set([
  '/encuesta/crear-lote',
  '/encuesta/abrir-ronda',
  '/encuesta/cerrar',
  '/encuesta/resultados',
  '/encuesta/responder',
  '/encuesta/responder-abierta',
  '/encuesta/resultados-abierta',
  '/encuesta/cambiar-abierta',
  '/encuesta/estado-abierta',
]);
export const MAX_RESPUESTA_ENCUESTA = 32_768;

export function esRutaEncuestaDurable(ruta: string): boolean {
  return RUTAS.has(ruta);
}
function accionAbiertaDe(
  almacen: AlmacenEncuesta,
  ruta: string,
  entrada: unknown,
): (() => Promise<unknown>) | undefined {
  switch (ruta) {
    case '/encuesta/responder-abierta': {
      const { celdas } = objetoCerrado(entrada, ['celdas']);
      const respuesta = leerCeldas('participante', celdas);
      return () => almacen.responderAbierta(respuesta);
    }
    case '/encuesta/resultados-abierta': {
      const acceso = leerAccesoSesionPanel(objetoCerrado(entrada, ['acceso']).acceso);
      return () => almacen.leerAbiertaDeSesion(acceso);
    }
    case '/encuesta/cambiar-abierta': {
      const { acceso, cambio } = objetoCerrado(entrada, ['acceso', 'cambio']);
      const sesion = leerAccesoSesionPanel(acceso);
      const pedido = leerCambioAbierta(cambio);
      return () => almacen.cambiarAbiertaDeSesion(sesion, pedido);
    }
    case '/encuesta/estado-abierta':
      objetoCerrado(entrada, []);
      return async () => ({ disponible: await almacen.abiertaDisponible() });
    default:
      return undefined;
  }
}
function accionDe(almacen: AlmacenEncuesta, ruta: string, entrada: unknown): (() => Promise<unknown>) | undefined {
  switch (ruta) {
    case '/encuesta/crear-lote': {
      const o = objetoCerrado(entrada, ['acceso', 'lote']),
        acceso = leerAccesoSesionPanel(o.acceso),
        lote = leerLoteNuevo(o.lote);
      return () => almacen.crearLoteDeSesion(acceso, lote);
    }
    case '/encuesta/abrir-ronda': {
      const o = objetoCerrado(entrada, ['acceso', 'nombre', 'dia']),
        acceso = leerAccesoSesionPanel(o.acceso),
        nombre = leerNombreRonda(o.nombre),
        dia = leerDia(o.dia);
      return () => almacen.abrirRondaDeSesion(acceso, nombre, dia);
    }
    case '/encuesta/cerrar': {
      const o = objetoCerrado(entrada, ['acceso', 'dia']),
        acceso = leerAccesoSesionPanel(o.acceso),
        dia = leerDia(o.dia);
      return () => almacen.cerrarEncuestaDeSesion(acceso, dia);
    }
    case '/encuesta/resultados': {
      const o = objetoCerrado(entrada, ['acceso', 'ronda']),
        acceso = leerAccesoSesionPanel(o.acceso),
        ronda = leerNumeroRonda(o.ronda);
      return () => almacen.leerResultadosDeSesion(acceso, ronda);
    }
    case '/encuesta/responder': {
      const respuesta = leerRespuestaRecibida(objetoCerrado(entrada, ['respuesta']).respuesta);
      return async () => ({ aceptada: await almacen.responder(respuesta) });
    }
    default:
      return accionAbiertaDe(almacen, ruta, entrada);
  }
}
export async function operarEncuestaDurable(almacen: AlmacenEncuesta, ruta: string, cuerpo: unknown): Promise<unknown> {
  let accion: (() => Promise<unknown>) | undefined;
  try {
    accion = accionDe(almacen, ruta, cuerpo);
  } catch {
    return undefined;
  }
  return accion ? accion() : undefined;
}
export async function responderEncuestaDurable(
  almacen: AlmacenEncuesta,
  ruta: string,
  cuerpo: unknown,
): Promise<Response | null> {
  if (!esRutaEncuestaDurable(ruta)) {
    return null;
  }
  return responderOperacionPrivada(await operarEncuestaDurable(almacen, ruta, cuerpo), MAX_RESPUESTA_ENCUESTA);
}
