import type { ConfiguracionAdministrativa } from '../administracion/configuracion.ts';
import type { ConfiguracionActualizacionGitHub } from '../administracion/configuracion-actualizacion.ts';
import { crearConsultorEjecucionGitHub } from '../administracion/consulta-ejecucion-github.ts';
import { crearReconciliadorSinSesion } from '../administracion/reconciliacion.ts';
import { crearReceptorReservaADemanda } from '../administracion/reserva-a-demanda.ts';
import type { AlmacenTrabajosActualizacion } from '../administracion/trabajos.ts';
import type { AlmacenTrabajosDemanda } from './acceso-publico/trabajos-durable.ts';

export interface DemandaDelMontaje {
  readonly almacen: AlmacenTrabajosDemanda;
  readonly configuracion: string | undefined;
}
interface OpcionesReserva {
  readonly configuracion: ConfiguracionAdministrativa;
  readonly trabajos?: Pick<
    AlmacenTrabajosActualizacion,
    'prepararTrabajos' | 'leerTrabajoPrivado' | 'finalizarEjecucionSinRecibo'
  >;
  readonly actualizacion?: {
    readonly configuracion: () => ConfiguracionActualizacionGitHub;
    readonly pedir?: typeof fetch;
  };
  readonly demanda?: DemandaDelMontaje;
}
type Receptor = (peticion: Request) => Promise<Response>;

export function reservaDelMontaje(opciones: OpcionesReserva): { readonly recibirReserva?: Receptor } {
  const { configuracion, trabajos, actualizacion, demanda } = opciones;
  if (!demanda || !actualizacion) {
    return {};
  }
  let actual: Receptor | undefined;
  const montar = async () => {
    if (!trabajos) {
      throw new Error('La reserva a demanda requiere un almacén durable de trabajos');
    }
    const { confianza, obtenerToken } = actualizacion.configuracion();
    const transporte = actualizacion.pedir ? { pedir: actualizacion.pedir } : {};
    const consultar = crearConsultorEjecucionGitHub({ obtenerToken, ...transporte });
    const recibir = crearReceptorReservaADemanda({
      origen: configuracion.origen,
      permitirHttpLocal: configuracion.permitirHttpLocal,
      confianza,
      configuracionDemanda: demanda.configuracion,
      almacen: demanda.almacen,
      reconciliar: crearReconciliadorSinSesion({ almacen: trabajos, consultar }),
      ...transporte,
    });
    await trabajos.prepararTrabajos();
    return recibir;
  };
  const obtener = async () => {
    if (!actual) {
      const montaje = await montar();
      actual ??= montaje;
    }
    return actual;
  };
  return { recibirReserva: async (peticion) => (await obtener())(peticion) };
}
