import { dentroDelPlazo } from '../api/plazo.ts';
import { ESTADO_HTTP } from '../comun/estados-http.ts';
import { principalAutorizado } from './administradores-http.ts';
import {
  type AlmacenAvisosDestinoPanel,
  esRevisionDestino,
  leerResultadoCambioDestino,
  leerResultadoLecturaDestino,
  type ResultadoCambioDestino,
} from './avisos-destino.ts';
import { validarOrigenAdministrativo } from './configuracion.ts';
import { DestinoCorreoInvalido, leerDestinoCorreo } from './destino-correo.ts';
import { registrar503 } from './diagnostico-disponibilidad.ts';
import {
  accesoDelPanel,
  comprobarPeticionPanel,
  cuerpoDelPanel,
  rechazar,
  respuestaDeErrorPanel,
  respuestaPanel,
  respuestaSesionPanel,
} from './frontera-panel.ts';
import { crearRouterAdministrativo, type OpcionesRouterAdministrativo, PLAZO_PANEL_MS } from './http.ts';
import { type PruebaAvisos, tienePrueba } from './prueba-aviso-correo.ts';
import { type AccesoSesionPanel, leerEstadoSesionPanel } from './sesion.ts';

type OperacionAvisos = 'leer' | 'cambiar' | 'quitar' | 'probar';
export const RUTAS_AVISOS: ReadonlyMap<string, OperacionAvisos> = new Map([
  ['/administracion/api/avisos/leer', 'leer'],
  ['/administracion/api/avisos/cambiar', 'cambiar'],
  ['/administracion/api/avisos/quitar', 'quitar'],
  ['/administracion/api/avisos/probar', 'probar'],
]);
export interface OpcionesAvisosPanel
  extends Pick<
    OpcionesRouterAdministrativo,
    'guardiaAdministrativa' | 'almacen' | 'administradores' | 'origen' | 'permitirHttpLocal'
  > {
  readonly avisos?: AlmacenAvisosDestinoPanel;
}
type Responder = (peticion: Request) => Promise<Response>;

function solicitudDe(operacion: OperacionAvisos, cuerpo: Record<string, unknown>) {
  const claves = Object.keys(cuerpo).sort().join(',');
  const esperadas = { leer: '', cambiar: 'correo,revisionEsperada', quitar: 'revisionEsperada', probar: '' }[operacion];
  const sinRevision = operacion === 'leer' || operacion === 'probar';
  if (claves !== esperadas || (!sinRevision && !esRevisionDestino(cuerpo.revisionEsperada))) {
    return rechazar(ESTADO_HTTP.solicitudIncorrecta, 'solicitud_invalida');
  }
  if (operacion !== 'cambiar') {
    return { revisionEsperada: cuerpo.revisionEsperada as number, correo: null };
  }
  try {
    return { revisionEsperada: cuerpo.revisionEsperada as number, correo: leerDestinoCorreo(cuerpo.correo) };
  } catch (error) {
    if (error instanceof DestinoCorreoInvalido) {
      rechazar(ESTADO_HTTP.solicitudIncorrecta, 'correo_invalido');
    }
    throw error;
  }
}
function respuestaDelCambio(resultado: ResultadoCambioDestino): Response {
  if (!('sesion' in resultado)) {
    return respuestaSesionPanel(resultado);
  }
  return respuestaPanel(resultado, resultado.estado === 'conflicto' ? ESTADO_HTTP.conflicto : ESTADO_HTTP.correcto);
}
async function probarAviso(avisos: PruebaAvisos, acceso: AccesoSesionPanel, senal: AbortSignal): Promise<Response> {
  const resultado = await avisos.enviarAvisoDePruebaDeSesion(acceso);
  senal.throwIfAborted();
  return 'sesion' in resultado ? respuestaPanel(resultado) : respuestaSesionPanel(resultado);
}
async function operar(
  opciones: OpcionesAvisosPanel,
  acceso: AccesoSesionPanel,
  { operacion, cuerpo }: { operacion: OperacionAvisos; cuerpo: Record<string, unknown> },
  senal: AbortSignal,
): Promise<Response> {
  const solicitud = solicitudDe(operacion, cuerpo);
  const { avisos } = opciones;
  if (!avisos || (operacion === 'probar' && !tienePrueba(avisos))) {
    const sesion = leerEstadoSesionPanel(await opciones.almacen.comprobarSesion(acceso));
    senal.throwIfAborted();
    return sesion.estado === 'activa'
      ? respuestaPanel({ error: 'no_disponible' }, ESTADO_HTTP.noDisponible)
      : respuestaSesionPanel(sesion);
  }
  if (operacion === 'probar' && tienePrueba(avisos)) {
    return probarAviso(avisos, acceso, senal);
  }
  if (operacion === 'leer') {
    const resultado = leerResultadoLecturaDestino(await avisos.leerDestinoAvisosDeSesion(acceso));
    senal.throwIfAborted();
    return 'sesion' in resultado ? respuestaPanel(resultado) : respuestaSesionPanel(resultado);
  }
  const resultado = leerResultadoCambioDestino(
    solicitud.correo === null
      ? await avisos.quitarDestinoAvisosDeSesion(acceso, solicitud.revisionEsperada)
      : await avisos.cambiarDestinoAvisosDeSesion(acceso, solicitud.revisionEsperada, solicitud.correo),
  );
  senal.throwIfAborted();
  return respuestaDelCambio(resultado);
}
async function atender(opciones: OpcionesAvisosPanel, peticion: Request, operacion: OperacionAvisos) {
  const acceso = await accesoDelPanel(peticion, (p) => principalAutorizado(opciones, p, rechazar));
  const cuerpo = await cuerpoDelPanel(peticion);
  peticion.signal.throwIfAborted();
  return operar(opciones, acceso, { operacion, cuerpo }, peticion.signal);
}

export function conRutasDeAvisos(opciones: OpcionesAvisosPanel, siguiente: Responder): Responder {
  const canonico = validarOrigenAdministrativo(opciones.origen, opciones.permitirHttpLocal);
  return async (peticion) => {
    const operacion = RUTAS_AVISOS.get(new URL(peticion.url).pathname);
    if (!operacion) {
      return siguiente(peticion);
    }
    try {
      comprobarPeticionPanel(peticion, canonico);
      const resultado = await dentroDelPlazo(
        (signal) => atender(opciones, new Request(peticion, { signal }), operacion),
        PLAZO_PANEL_MS,
        peticion.signal,
      );
      return registrar503('panel-avisos', resultado, undefined, 'capacidad-no-montada');
    } catch (error) {
      return registrar503('panel-avisos', respuestaDeErrorPanel(error), error);
    }
  };
}
export function crearRouterConAvisos(
  avisos: AlmacenAvisosDestinoPanel | undefined,
  opciones: OpcionesRouterAdministrativo,
): Responder {
  return conRutasDeAvisos({ ...opciones, ...(avisos ? { avisos } : {}) }, crearRouterAdministrativo(opciones));
}
