import { type AccesoSesionPanel, leerAccesoSesionPanel } from '../administracion/sesion.ts';
import { AlmacenPublicoDurable } from '../plataforma/acceso-publico/durable.ts';
import {
  type AlmacenEncuesta,
  type Celda,
  leerCeldas,
  leerDia,
  leerNombreRonda,
  leerNumeroRonda,
  leerRespuestaRecibida,
  objetoCerrado,
  type RespuestaRecibida,
  type ResultadoAbrirRonda,
  type ResultadoCrearLote,
  type ResultadoEncuestaSesion,
} from './contrato.ts';
import { type CambioAbierta, leerCambioAbierta, leerEnvioAbierto } from './contrato-abierta.ts';
import { emitidosDe, type LoteNuevo, leerLoteNuevo } from './contrato-lotes.ts';
import {
  leerResultadoAbiertaSesion,
  leerResultadoAbrirRonda,
  leerResultadoCrearLote,
  leerResultadoEncuestaSesion,
} from './contrato-sesion.ts';

export class AlmacenEncuestaDurable extends AlmacenPublicoDurable implements AlmacenEncuesta {
  async cambiarAbiertaDeSesion(acceso: AccesoSesionPanel, cambio: CambioAbierta) {
    const cuerpo = { acceso: leerAccesoSesionPanel(acceso), cambio: leerCambioAbierta(cambio) };
    return this.enviar('/encuesta/cambiar-abierta', cuerpo, leerResultadoAbiertaSesion);
  }
  async abiertaDisponible() {
    return this.enviar('/encuesta/estado-abierta', {}, (valor) => {
      const { disponible } = objetoCerrado(valor, ['disponible']);
      return typeof disponible === 'boolean' ? { disponible } : undefined;
    }).then(({ disponible }) => disponible);
  }
  async leerAbiertaDeSesion(acceso: AccesoSesionPanel) {
    return this.enviar(
      '/encuesta/resultados-abierta',
      { acceso: leerAccesoSesionPanel(acceso) },
      leerResultadoAbiertaSesion,
    );
  }
  async responderAbierta(entrada: readonly Celda[]) {
    const celdas = leerCeldas('participante', entrada);
    return this.enviar('/encuesta/responder-abierta', { celdas }, leerEnvioAbierto);
  }
  async crearLoteDeSesion(acceso: AccesoSesionPanel, entrada: LoteNuevo): Promise<ResultadoCrearLote> {
    const lote = leerLoteNuevo(entrada);
    return this.enviar('/encuesta/crear-lote', { acceso: leerAccesoSesionPanel(acceso), lote }, (valor) => {
      const resultado = leerResultadoCrearLote(valor);
      if (
        resultado.estado === 'creado' &&
        (resultado.lote.id !== lote.id ||
          resultado.lote.tipo !== lote.tipo ||
          resultado.lote.nombre !== lote.nombre ||
          resultado.lote.emitidos !== emitidosDe(lote) ||
          resultado.lote.consumidos !== 0)
      ) {
        return undefined;
      }
      return resultado;
    });
  }
  async abrirRondaDeSesion(acceso: AccesoSesionPanel, nombre: string, dia: string): Promise<ResultadoAbrirRonda> {
    const cuerpo = { acceso: leerAccesoSesionPanel(acceso), nombre: leerNombreRonda(nombre), dia: leerDia(dia) };
    return this.enviar('/encuesta/abrir-ronda', cuerpo, (valor) => {
      const resultado = leerResultadoAbrirRonda(valor);
      return resultado.estado === 'activa' &&
        (resultado.encuesta.ronda.nombre !== nombre || resultado.encuesta.ronda.inicio !== dia)
        ? undefined
        : resultado;
    });
  }
  async cerrarEncuestaDeSesion(acceso: AccesoSesionPanel, dia: string): Promise<ResultadoEncuestaSesion> {
    const cuerpo = { acceso: leerAccesoSesionPanel(acceso), dia: leerDia(dia) };
    return this.enviar('/encuesta/cerrar', cuerpo, (valor) => {
      const resultado = leerResultadoEncuestaSesion(valor);
      return resultado.estado === 'activa' && resultado.encuesta.abierta ? undefined : resultado;
    });
  }
  async leerResultadosDeSesion(acceso: AccesoSesionPanel, ronda: number | null): Promise<ResultadoEncuestaSesion> {
    const cuerpo = { acceso: leerAccesoSesionPanel(acceso), ronda: leerNumeroRonda(ronda) };
    return this.enviar('/encuesta/resultados', cuerpo, (valor) => {
      const resultado = leerResultadoEncuestaSesion(valor);
      return resultado.estado === 'activa' && ronda !== null && resultado.encuesta.ronda.numero !== ronda
        ? undefined
        : resultado;
    });
  }
  async responder(entrada: RespuestaRecibida): Promise<boolean> {
    const respuesta = leerRespuestaRecibida(entrada);
    return this.enviar('/encuesta/responder', { respuesta }, (valor) => {
      if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) {
        return undefined;
      }
      const o = valor as Record<string, unknown>;
      return Object.keys(o).join(',') === 'aceptada' && typeof o.aceptada === 'boolean' ? o.aceptada : undefined;
    });
  }
}
