import { partesEnZona, ZONA_BARCELONA } from '../comun/fechas.js';

export const CRONS_MADRID = ['15 3 * * *', '15 4 * * *'] as const;
export const CRON_TRIGGER_MADRID = '15 3,4,5 * * *';
export const CRON_LOCAL_MADRID = '15 5 * * *';
const DIA_MS = 86_400_000;
const MINUTO_MS = 60_000;
const MINUTOS_HORA = 60;
const [MINUTO_LOCAL, HORA_LOCAL] = CRON_LOCAL_MADRID.split(' ').map(Number);

export function esEventoMadrid(eventoEn: number, cron: string): boolean {
  if (!Number.isSafeInteger(eventoEn) || eventoEn <= 0 || !CRONS_MADRID.some((c) => c === cron)) {
    return false;
  }
  const fecha = new Date(eventoEn);
  const [minuto, hora] = cron.split(' ').map(Number);
  if (fecha.getUTCMinutes() !== minuto || fecha.getUTCHours() !== hora || eventoEn % MINUTO_MS !== 0) {
    return false;
  }
  const local = partesEnZona(fecha, ZONA_BARCELONA);
  return local.hora === HORA_LOCAL && local.minuto === MINUTO_LOCAL;
}

export function cronFisicoMadrid(eventoEn: number): string {
  const fecha = new Date(eventoEn);
  const minuto = fecha.getUTCMinutes();
  const hora = fecha.getUTCHours();
  const crons = [...CRONS_MADRID, '15 5 * * *'];
  const cron = `${minuto} ${hora} * * *`;
  if (
    !Number.isSafeInteger(eventoEn) ||
    eventoEn <= 0 ||
    eventoEn % MINUTO_MS !== 0 ||
    !crons.some((c) => c === cron)
  ) {
    throw new Error('Instante ajeno al trigger de Madrid');
  }
  return cron;
}

export function eventoMadridDelDia(dia: number): { eventoEn: number; cron: string } {
  const fecha = new Date(dia);
  if (!Number.isFinite(fecha.getTime())) {
    throw new Error('Día programado inválido');
  }
  const base = Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate());
  const candidatos = CRONS_MADRID.map((cron) => {
    const partes = cron.split(' ');
    const minuto = Number(partes[0]);
    const hora = Number(partes[1]);
    return { cron, eventoEn: base + (hora * MINUTOS_HORA + minuto) * MINUTO_MS };
  }).filter(({ cron, eventoEn }) => esEventoMadrid(eventoEn, cron));
  const candidato = candidatos[0];
  if (candidatos.length !== 1 || candidato === undefined) {
    throw new Error('Los disparadores UTC no cubren la hora de Madrid');
  }
  return candidato;
}

export function ultimoEventoMadrid(ahora: number): number {
  const hoy = eventoMadridDelDia(ahora).eventoEn;
  return hoy <= ahora ? hoy : eventoMadridDelDia(ahora - DIA_MS).eventoEn;
}

export function mismoTurnoAlVolverAUTC(anterior: number, siguiente: number): boolean {
  return siguiente - anterior === MINUTOS_HORA * MINUTO_MS && esEventoMadrid(anterior, CRONS_MADRID[0]);
}
