import { fechaIso, partesEnZona } from '../comun/fechas.js';
import type { DatosTich, EdicionNuevaDeLaTich } from './tipos-contexto.ts';

const ANIO = /^\d{4}$/u;
const GRUPO = /^\d{2}$/u;
const HUELLA = /^[0-9a-f]{64}$/u;
const INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;
const ESTADOS: readonly EdicionNuevaDeLaTich['estado'][] = ['publicada-sin-microdatos', 'pendiente-de-incorporar'];

function rechazar(motivo: string): never {
  throw new Error(`TIC-H: ${motivo}`);
}

export function aniosMedidos(tich: DatosTich): string[] {
  const anios = tich.anios_medidos ?? [tich.anio];
  const enOrden = anios.every((anio, i) => ANIO.test(anio) && (i === 0 || Number(anios[i - 1]) < Number(anio)));
  if (anios.length === 0 || !enOrden || anios.at(-1) !== tich.anio) {
    rechazar(`los años medidos ${JSON.stringify(anios)} no van en orden, sin repetir y terminando en ${tich.anio}`);
  }
  return [...anios];
}

export function diaObservado(nueva: EdicionNuevaDeLaTich, anioDelDato: string): string {
  const instante = new Date(nueva.observado_utc);
  const valida =
    ESTADOS.includes(nueva.estado) &&
    ANIO.test(nueva.anio) &&
    Number(nueva.anio) > Number(anioDelDato) &&
    INSTANTE.test(nueva.observado_utc) &&
    Number.isFinite(instante.getTime()) &&
    HUELLA.test(nueva.sha256_catalogo);
  if (!valida) {
    rechazar('la edición nueva del dato no tiene la forma esperada');
  }
  return fechaIso(partesEnZona(instante));
}

function gruposSinClase(tich: DatosTich): void {
  const grupos = tich.grupos_sin_clase ?? [];
  const validos = grupos.every(
    (grupo, i) =>
      GRUPO.test(grupo) && (i === 0 || (grupos[i - 1] ?? '') < grupo) && !Object.hasOwn(tich.clase_por_isco2, grupo),
  );
  if (!validos) {
    rechazar(`los grupos sin clase ${JSON.stringify(grupos)} no son grupos de 2 cifras, en orden y sin clase`);
  }
}

export function comprobarTich(tich: DatosTich): DatosTich {
  aniosMedidos(tich);
  gruposSinClase(tich);
  if (tich.edicion_nueva !== undefined) {
    diaObservado(tich.edicion_nueva, tich.anio);
  }
  return tich;
}
