import type { Persona, Simulacion } from './respuestas.ts';
import { responder } from './respuestas.ts';
import type { Pregunta } from './tipos.ts';

export const VERSION_DEL_RUIDO = '1';

const CONFUNDIDAS = 0.3;
const NO_SE_CONFUNDIDA_ABSTRACTA = 0.15;
const NO_SE_CONFUNDIDA_CONCRETA = 0.1;
const COMO_VECINO_CONFUNDIDA = 0.5;
const RUIDO_ABSTRACTAS = { noSe: 0.25, alAzar: 0.15, comoVecino: 0.2 } as const;
const RUIDO_CONCRETAS = { noSe: 0.1, alAzar: 0.05, comoVecino: 0.1 } as const;

const ABSTRACTAS = new Set([
  'nivel1',
  'nivel2',
  'nivel3',
  'campo',
  'precision',
  'trato',
  'universidad',
  'cuenta_propia',
]);
const NO_LO_SE = 'no_lo_se';

export const esPersistente = (sim: Simulacion): boolean => sim.opciones.ruido === 'persistente';
export const conRuido = (sim: Simulacion): boolean => sim.opciones.ruido === 'personas' || esPersistente(sim);
export const confundida = (sim: Simulacion, persona: Persona): boolean =>
  esPersistente(sim) && sim.azar(persona.clave, 'confundida') < CONFUNDIDAS;

const comoSuVecino = (persona: Persona): Persona => ({ grupo: persona.vecino, esco: [], clave: '', vecino: '' });
const esAbstracta = (pregunta: Pregunta): boolean => ABSTRACTAS.has(pregunta.id.split(':')[0] ?? '');

function responderConfundida(sim: Simulacion, pregunta: Pregunta, persona: Persona): string {
  const abstracta = esAbstracta(pregunta);
  const ids = pregunta.opciones.map((o) => String(o.id));
  const k = [persona.clave, pregunta.id, 'persistente'];
  const noSe = abstracta ? NO_SE_CONFUNDIDA_ABSTRACTA : NO_SE_CONFUNDIDA_CONCRETA;
  if (ids.includes(NO_LO_SE) && sim.azar(...k, 'nose') < noSe) {
    return NO_LO_SE;
  }
  if (abstracta || sim.azar(...k, 'vecino') < COMO_VECINO_CONFUNDIDA) {
    return responder(sim, pregunta, comoSuVecino(persona));
  }
  return responder(sim, pregunta, persona);
}

export function responderConRuido(sim: Simulacion, pregunta: Pregunta, persona: Persona): string {
  if (!conRuido(sim)) {
    return responder(sim, pregunta, persona);
  }
  if (confundida(sim, persona)) {
    return responderConfundida(sim, pregunta, persona);
  }
  const { noSe, alAzar, comoVecino } = esAbstracta(pregunta) ? RUIDO_ABSTRACTAS : RUIDO_CONCRETAS;
  const ids = pregunta.opciones.map((o) => String(o.id));
  const k = [persona.clave, pregunta.id];
  if (ids.includes(NO_LO_SE) && sim.azar(...k, 'nose') < noSe) {
    return NO_LO_SE;
  }
  const validas = ids.filter((i) => i !== NO_LO_SE);
  if (validas.length && sim.azar(...k, 'azar') < alAzar) {
    return validas[Math.floor(sim.azar(...k, 'cual') * validas.length)] as string;
  }
  if (sim.azar(...k, 'vecino') < comoVecino) {
    return responder(sim, pregunta, comoSuVecino(persona));
  }
  return responder(sim, pregunta, persona);
}
