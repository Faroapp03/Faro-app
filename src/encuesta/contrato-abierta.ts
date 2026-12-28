import type { SesionPanelActiva, SesionPanelInactiva } from '../administracion/sesion.ts';
import { entero, exigirContrato, objetoCerrado, type RecuentosTipo } from './contrato.ts';

export type EnvioAbierto = { estado: 'registrada' | 'oculta' } | { estado: 'limitada'; espera: number };
export type ControlAbierta = { habilitada: boolean; revision: number };
export type CambioAbierta = { accion: 'pausar' | 'reanudar' | 'reiniciar'; revisionEsperada: number };
export type ResultadoAbiertaSesion =
  | {
      estado: 'activa' | 'conflicto';
      sesion: SesionPanelActiva;
      control: ControlAbierta;
      abierta: RecuentosTipo | null;
    }
  | SesionPanelInactiva;

export function leerCambioAbierta(entrada: unknown): CambioAbierta {
  const { accion, revisionEsperada } = objetoCerrado(entrada, ['accion', 'revisionEsperada']);
  exigirContrato(accion === 'pausar' || accion === 'reanudar' || accion === 'reiniciar');
  exigirContrato(entero(revisionEsperada));
  return { accion, revisionEsperada };
}
export function leerControlAbierta(entrada: unknown): ControlAbierta {
  const { habilitada, revision } = objetoCerrado(entrada, ['habilitada', 'revision']);
  exigirContrato(typeof habilitada === 'boolean' && entero(revision));
  return { habilitada, revision };
}

export function leerEnvioAbierto(entrada: unknown): EnvioAbierto {
  exigirContrato(entrada !== null && typeof entrada === 'object' && 'estado' in entrada);
  if (entrada.estado === 'registrada' || entrada.estado === 'oculta') {
    objetoCerrado(entrada, ['estado']);
    return { estado: entrada.estado };
  }
  const o = objetoCerrado(entrada, ['estado', 'espera']);
  exigirContrato(o.estado === 'limitada' && entero(o.espera) && o.espera >= 1 && o.espera <= 60);
  return { estado: 'limitada', espera: o.espera };
}
