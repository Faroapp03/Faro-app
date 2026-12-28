import type { ActivacionPrivada } from '../../administracion/activacion.ts';
import { trabajoEnPlazo } from '../../administracion/programacion-trabajos.ts';
import type { EstadoTrabajosPrivado } from '../../administracion/trabajos.ts';
import { leerActivacionSqlite, TERMINALES } from './activacion-sqlite.ts';
import type { SqlAccesoPublico } from './sqlite.ts';
import { leerTrabajosSqlite } from './trabajos-sqlite.ts';

export type MotivoReservaNoAdmitida = 'ocupado' | 'activacion_pendiente' | 'candidato_en_plazo';
export type AdmisionReserva =
  | { readonly admitida: true }
  | { readonly admitida: false; readonly motivo: MotivoReservaNoAdmitida };

function candidatoAunActivable(trabajos: EstadoTrabajosPrivado, activacion: ActivacionPrivada | null, ahora: number) {
  const t = trabajos.ultimoTrabajo;
  return (
    t?.estado === 'terminado' &&
    t.resultado?.resultado === 'validado' &&
    trabajoEnPlazo(t, ahora) &&
    activacion?.trabajo.solicitudId !== t.solicitudId
  );
}

export function decidirAdmisionReserva(
  trabajos: EstadoTrabajosPrivado,
  activacion: ActivacionPrivada | null,
  ahora: number,
): AdmisionReserva {
  if (activacion && !TERMINALES.includes(activacion.fase)) {
    return { admitida: false, motivo: 'activacion_pendiente' };
  }
  if (candidatoAunActivable(trabajos, activacion, ahora)) {
    return { admitida: false, motivo: 'candidato_en_plazo' };
  }
  if (trabajos.ultimoTrabajo && trabajos.ultimoTrabajo.estado !== 'terminado') {
    return { admitida: false, motivo: 'ocupado' };
  }
  return { admitida: true };
}

function activacionObservada(sql: SqlAccesoPublico, ahora: number): ActivacionPrivada | null {
  const metadata = sql.filas('SELECT * FROM publico_estado WHERE id=1')[0];
  if (metadata === undefined || !Object.hasOwn(metadata, 'activacion_panel_version')) {
    return null;
  }
  return leerActivacionSqlite(sql, ahora).ultimaActivacion;
}

export function admitirReservaSqlite(sql: SqlAccesoPublico, ahora: number): AdmisionReserva {
  return decidirAdmisionReserva(leerTrabajosSqlite(sql, ahora), activacionObservada(sql, ahora), ahora);
}
