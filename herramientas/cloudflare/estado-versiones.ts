import { ErrorVersionesCloudflare, exigir, objeto, texto, UUID } from './contrato-versiones.ts';

const MAX_TAG = 256;
const MAX_MENSAJE = 1_024;
const PORCENTAJE_TOTAL = 100;
export const PLAZO_LECTURA_MS = 30_000;
const MAX_VERSIONES = 10;
const PRIMERA_PAUSA_MS = 2_000;
const SEGUNDA_PAUSA_MS = 4_000;
const TERCERA_PAUSA_MS = 8_000;

export interface Deployment {
  readonly deploymentId: string;
  readonly versiones: readonly { readonly versionId: string; readonly porcentaje: number }[];
}
export interface Versiones {
  readonly versiones: readonly {
    readonly versionId: string;
    readonly tag: string | null;
    readonly message: string | null;
  }[];
}
export function deploymentDe(valor: unknown): Deployment {
  exigir(objeto(valor) && texto(valor.id, UUID) && Array.isArray(valor.versions), 'resultado-invalido');
  exigir(valor.versions.length > 0 && valor.versions.length <= MAX_VERSIONES, 'resultado-invalido');
  const versiones = valor.versions.map((v: unknown) => {
    exigir(objeto(v) && texto(v.version_id, UUID), 'resultado-invalido');
    exigir(
      typeof v.percentage === 'number' &&
        Number.isFinite(v.percentage) &&
        v.percentage > 0 &&
        v.percentage <= PORCENTAJE_TOTAL,
      'resultado-invalido',
    );
    return { versionId: v.version_id, porcentaje: v.percentage };
  });
  exigir(new Set(versiones.map((v) => v.versionId)).size === versiones.length, 'resultado-invalido');
  exigir(versiones.reduce((s, v) => s + v.porcentaje, 0) === PORCENTAJE_TOTAL, 'resultado-invalido');
  return { deploymentId: valor.id, versiones };
}
function anotacion(valor: unknown, maximo: number): string | null {
  exigir(valor === undefined || (typeof valor === 'string' && valor.length <= maximo), 'resultado-invalido');
  return valor ?? null;
}
export function versionesDe(valor: unknown): Versiones {
  exigir(Array.isArray(valor) && valor.length <= MAX_VERSIONES, 'resultado-invalido');
  const versiones = valor.map((v: unknown) => {
    exigir(objeto(v) && texto(v.id, UUID), 'resultado-invalido');
    exigir(v.annotations === undefined || objeto(v.annotations), 'resultado-invalido');
    const annotations = v.annotations as Record<string, unknown> | undefined;
    return {
      versionId: v.id,
      tag: anotacion(annotations?.['workers/tag'], MAX_TAG),
      message: anotacion(annotations?.['workers/message'], MAX_MENSAJE),
    };
  });
  exigir(new Set(versiones.map((v) => v.versionId)).size === versiones.length, 'resultado-invalido');
  return { versiones };
}

export interface RelojDespliegue {
  readonly ahora: () => number;
  readonly esperar: (ms: number) => void;
}

export const RELOJ: RelojDespliegue = {
  ahora: () => performance.now(),
  esperar(ms) {
    const reloj = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
    Atomics.wait(reloj, 0, 0, ms);
  },
};

interface IdentidadDespliegue {
  readonly deploymentId: string;
  readonly versionId: string;
}

export class EstadoDespliegueAtrasado extends ErrorVersionesCloudflare {
  readonly acuse: IdentidadDespliegue & { readonly anteriorDeploymentId: string };

  constructor(esperado: IdentidadDespliegue, anteriorDeploymentId: string) {
    super('estado-atrasado', 'incierto');
    this.acuse = { versionId: esperado.versionId, deploymentId: esperado.deploymentId, anteriorDeploymentId };
  }
}

function versionUnica(estado: Deployment): string | undefined {
  const unica = estado.versiones[0];
  return estado.versiones.length === 1 && unica?.porcentaje === PORCENTAJE_TOTAL ? unica.versionId : undefined;
}

export function comprobarAnterior(estado: Deployment, esperado: string, destino: string): IdentidadDespliegue {
  const versionId = versionUnica(estado);
  exigir(estado.deploymentId === esperado && versionId && versionId !== destino, 'deployment-distinto');
  return { deploymentId: esperado, versionId };
}

export function confirmarDespliegue(
  anterior: IdentidadDespliegue,
  esperado: IdentidadDespliegue,
  leer: (plazoMs: number) => Deployment,
  reloj: RelojDespliegue,
): Deployment {
  exigir(esperado.deploymentId !== anterior.deploymentId, 'acuse-invalido');
  const limite = reloj.ahora() + PLAZO_LECTURA_MS;
  for (const pausa of [0, PRIMERA_PAUSA_MS, SEGUNDA_PAUSA_MS, TERCERA_PAUSA_MS]) {
    if (pausa) {
      if (reloj.ahora() + pausa >= limite) {
        break;
      }
      reloj.esperar(pausa);
    }
    const restante = Math.floor(limite - reloj.ahora());
    if (restante <= 0) {
      exigir(pausa > 0, 'resultado-invalido');
      break;
    }
    const actual = leer(restante);
    exigir(reloj.ahora() < limite, 'resultado-invalido');
    const versionId = versionUnica(actual);
    if (actual.deploymentId === esperado.deploymentId) {
      exigir(versionId === esperado.versionId, 'estado-distinto');
      return actual;
    }
    exigir(actual.deploymentId === anterior.deploymentId && versionId === anterior.versionId, 'estado-distinto');
  }
  throw new EstadoDespliegueAtrasado(esperado, anterior.deploymentId);
}
