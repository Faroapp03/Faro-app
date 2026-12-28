import type { PeticionHttpJwt } from '../seguridad/jwt-rs256.ts';
import {
  type ConfianzaOidcGitHub,
  crearAdmisorOidcGitHub,
  esIdentificadorGitHub,
  type IdentidadEjecucionGitHub,
} from './oidc-github.ts';

const EVENTO_A_DEMANDA = 'workflow_dispatch';
const RUNNER_ALOJADO = 'github-hosted';
const PRIMER_INTENTO = '1';
const MAX_ACTORES = 8;
const NOMBRE_ACTOR = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}(?:\[bot\])?$/;
const ERROR_ACTORES = 'Actores de la actualización a demanda no válidos';
export function esNombreDeActorGitHub(valor: unknown): valor is string {
  return typeof valor === 'string' && NOMBRE_ACTOR.test(valor);
}

export interface ActorDemandaGitHub {
  readonly id: string;
  readonly nombre: string;
}
export interface IdentidadDemandaGitHub {
  readonly ejecucion: IdentidadEjecucionGitHub;
  readonly actor: ActorDemandaGitHub;
  readonly repositorioPublico?: true;
}

export function sonActoresDemanda(entrada: unknown): entrada is readonly string[] {
  if (!Array.isArray(entrada) || Object.getPrototypeOf(entrada) !== Array.prototype || entrada.length > MAX_ACTORES) {
    return false;
  }
  const actores = Array.from(entrada, (actor: unknown) => actor);
  return actores.every(esIdentificadorGitHub) && new Set(actores).size === actores.length;
}
export function leerActoresDemanda(entrada: unknown): readonly string[] {
  if (!sonActoresDemanda(entrada)) {
    throw new Error(ERROR_ACTORES);
  }
  return Object.freeze(Array.from(entrada));
}

function actorDeDemanda(
  afirmaciones: Readonly<Record<string, unknown>>,
  actores: readonly string[],
): ActorDemandaGitHub | null {
  if (afirmaciones.event_name !== EVENTO_A_DEMANDA) {
    return null;
  }
  if (afirmaciones.runner_environment !== RUNNER_ALOJADO) {
    return null;
  }
  const { actor_id: id, actor: nombre } = afirmaciones;
  if (!esIdentificadorGitHub(id) || !actores.includes(id) || !esNombreDeActorGitHub(nombre)) {
    return null;
  }
  return Object.freeze({ id, nombre });
}

type VerificadorDemanda = (token: string) => Promise<IdentidadDemandaGitHub | null>;
export function crearVerificadorDemandaGitHub(
  confianza: ConfianzaOidcGitHub,
  actoresAdmitidos: readonly string[],
  pedir: PeticionHttpJwt = fetch,
  ahora: () => number = Date.now,
): VerificadorDemanda {
  const actores = leerActoresDemanda(actoresAdmitidos);
  const admitir = crearAdmisorOidcGitHub(confianza, pedir, ahora);
  return async (token) => {
    const admision = await admitir(token);
    if (admision === null) {
      return null;
    }
    const actor = actorDeDemanda(admision.afirmaciones, actores);
    if (actor === null) {
      return null;
    }
    return Object.freeze({
      ejecucion: admision.identidad,
      actor,
      ...(admision.afirmaciones.repository_visibility === 'public' && { repositorioPublico: true as const }),
    });
  };
}
export function puedeReservar(identidad: IdentidadDemandaGitHub): boolean {
  return identidad.ejecucion.runAttempt === PRIMER_INTENTO;
}
