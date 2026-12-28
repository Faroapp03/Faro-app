import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { leerDescriptorArtefactoCloudflare } from '../../herramientas/cloudflare/artefacto.ts';
import { montarAssetsDeEntrega } from '../../herramientas/cloudflare/assets-de-entrega.ts';
import { BANDERAS_DE_CURSOS, BANDERAS_DEL_PRINCIPAL } from '../../herramientas/cloudflare/compatibilidad.ts';

export const NOMBRE_DEL_WORKER = 'faro-ensayo';
export const NOMBRE_DEL_WORKER_DE_CURSOS = 'faro-ensayo-cursos';
const FECHA_DE_COMPATIBILIDAD = '2026-10-01';
const BANDERAS_DE_COMPATIBILIDAD = { principal: [...BANDERAS_DEL_PRINCIPAL], cursos: [...BANDERAS_DE_CURSOS] };

export interface OpcionesDelWorkerConstruido {
  readonly bindings: Readonly<Record<string, string>>;
  readonly persistencia?: string;
}

export interface WorkerLocal {
  dispatchFetch(url: string, init?: RequestInit): Promise<Response>;
  dispose(): Promise<void>;
}

interface Modulo {
  readonly type: 'ESModule' | 'Data';
  readonly path: string;
}

export function modulosDelWorker(carpeta: string, sinDatos = false): readonly Modulo[] {
  const script = join(carpeta, 'worker.mjs');
  assert.ok(existsSync(script), `Falta el script del Worker en ${basename(carpeta)}/worker.mjs`);
  const datos = readdirSync(carpeta, { recursive: true, withFileTypes: true })
    .filter((entrada) => entrada.isFile() && entrada.name.endsWith('.json') && basename(entrada.parentPath) === 'datos')
    .map((entrada) => join(entrada.parentPath, entrada.name))
    .sort();
  assert.ok(sinDatos || datos.length, `El Worker de ${basename(carpeta)} debe contener módulos de datos`);
  return [{ type: 'ESModule', path: script }, ...datos.map((path): Modulo => ({ type: 'Data', path }))];
}

type ActivosCompactos = { readonly principal: string; readonly cursos: string; readonly oficial: boolean };
const ASSETS_TRAS_WORKER = {
  binding: 'ASSETS',
  run_worker_first: true,
  routerConfig: { has_user_worker: true },
  assetConfig: { html_handling: 'none', not_found_handling: 'none' },
};
export function opcionesDelWorkerConstruido(
  directorio: string,
  opciones: OpcionesDelWorkerConstruido,
  compacto?: ActivosCompactos,
) {
  const worker = join(directorio, 'worker');
  const cursos = join(directorio, 'worker-cursos');
  const conCursos = existsSync(cursos);
  const comunes = { compatibilityDate: FECHA_DE_COMPATIBILIDAD };
  return {
    workers: [
      {
        ...comunes,
        compatibilityFlags: BANDERAS_DE_COMPATIBILIDAD.principal,
        name: NOMBRE_DEL_WORKER,
        modules: modulosDelWorker(worker),
        modulesRoot: worker,
        assets: { ...ASSETS_TRAS_WORKER, directory: compacto?.principal ?? join(directorio, 'web') },
        durableObjects: {
          REGISTRO_SOCIOS: { className: 'AccesoPublicoDurable', useSQLite: true },
          ...(compacto?.oficial ? { CALCULO_CONSULTAS: { className: 'ConsultasDurable', useSQLite: true } } : {}),
        },
        versionMetadata: 'CF_VERSION_METADATA',
        bindings: { ...opciones.bindings },
        ...(conCursos ? { serviceBindings: { CURSOS: NOMBRE_DEL_WORKER_DE_CURSOS } } : {}),
      },
      ...(conCursos
        ? [
            {
              ...comunes,
              compatibilityFlags: BANDERAS_DE_COMPATIBILIDAD.cursos,
              name: NOMBRE_DEL_WORKER_DE_CURSOS,
              modules: modulosDelWorker(cursos, compacto !== undefined),
              modulesRoot: cursos,
              ...(compacto
                ? {
                    assets: { ...ASSETS_TRAS_WORKER, directory: compacto.cursos },
                    durableObjects: { CALCULO_CURSOS: { className: 'CursosDurable', useSQLite: true } },
                    versionMetadata: 'CF_VERSION_METADATA',
                  }
                : {}),
            },
          ]
        : []),
    ],
    ...(opciones.persistencia === undefined ? {} : { resourcePersistencePath: opciones.persistencia }),
    cf: false,
    telemetry: { enabled: false },
  };
}

export function abrirWorkerConstruido(directorio: string, opciones: OpcionesDelWorkerConstruido): WorkerLocal {
  const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.url)('miniflare');
  const ruta = join(directorio, 'artefacto.json');
  const descriptor = existsSync(ruta)
    ? leerDescriptorArtefactoCloudflare(ruta, createHash('sha256').update(readFileSync(ruta)).digest('hex'))
    : undefined;
  if (descriptor?.version !== 2) {
    return new Miniflare(convertV4MiniflareOptions(opcionesDelWorkerConstruido(directorio, opciones)));
  }
  const temporal = mkdtempSync(join(tmpdir(), 'workerd-assets-'));
  const limpiar = () => rmSync(temporal, { recursive: true, force: true });
  try {
    const montar = (servicio: 'principal' | 'cursos') => {
      const carpeta = join(temporal, servicio);
      mkdirSync(carpeta);
      const assets = montarAssetsDeEntrega(directorio, carpeta, servicio, descriptor);
      assert.ok(assets);
      return assets;
    };
    const compacto = {
      principal: montar('principal'),
      cursos: montar('cursos'),
      oficial: descriptor.destino === 'oficial',
    };
    const worker: WorkerLocal = new Miniflare(
      convertV4MiniflareOptions(opcionesDelWorkerConstruido(directorio, opciones, compacto)),
    );
    return {
      dispatchFetch: (url, init) => worker.dispatchFetch(url, init),
      async dispose() {
        try {
          await worker.dispose();
        } finally {
          limpiar();
        }
      },
    };
  } catch (error) {
    limpiar();
    throw error;
  }
}
