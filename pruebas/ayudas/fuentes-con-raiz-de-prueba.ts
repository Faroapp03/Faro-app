import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const VARIABLE_DE_LA_RAIZ = 'FARO_RAIZ_DE_PRUEBA';
const VARIABLE_DE_LA_CLAVE = 'FARO_FIRMA_DIARIA';
const CLAVES = new URL('../../web/scripts/firmas/claves-raiz.js', import.meta.url).href;
const DECLARACION = /^export const CLAVES_RAIZ = \[[^;]*\];$/mu;
const ORDEN_DE_LA_CADENA = fileURLToPath(new URL('../../herramientas/firmas/raiz-de-prueba.ts', import.meta.url));
const FIRMAR = '../../herramientas/firmas/firmar-manifiesto.ts';
const PLAZO_DE_LA_CADENA_MS = 60_000;

export const PRECARGA = `--import=${new URL('./precarga-de-la-raiz-de-prueba.ts', import.meta.url).href}`;

export type Raices = readonly Readonly<{ algoritmo: string; id: string; publica: string }>[];

export interface FuentesDePrueba {
  readonly entorno: Readonly<Record<string, string>>;
  readonly raices: Raices;
  readonly entornoDelHijo: Readonly<Record<string, string>>;
  readonly firmar: (manifiesto: Uint8Array, paquete: string) => Buffer;
}

export function sustituirLaRaizDeLasFuentes(raices: Raices): void {
  registerHooks({
    load(url, contexto, siguiente) {
      if (url !== CLAVES) {
        return siguiente(url, contexto);
      }
      const original = readFileSync(fileURLToPath(url), 'utf8');
      if (original.match(new RegExp(DECLARACION.source, 'gmu'))?.length !== 1) {
        throw new Error('claves-raiz.js no conserva la forma de la declaración de CLAVES_RAIZ');
      }
      return {
        format: 'module',
        shortCircuit: true,
        source: original.replace(DECLARACION, () => `export const CLAVES_RAIZ = ${JSON.stringify(raices)};`),
      };
    },
  });
}

function cadenaDePrueba(): Record<string, string> {
  const nombres = [VARIABLE_DE_LA_RAIZ, VARIABLE_DE_LA_CLAVE];
  const heredada = nombres.map((nombre) => process.env[nombre]?.trim() ?? '');
  if (heredada.every(Boolean)) {
    return Object.fromEntries(nombres.map((nombre, indice) => [nombre, heredada[indice] ?? '']));
  }
  const imprimir = `process.stdout.write(JSON.stringify(Object.fromEntries(${JSON.stringify(nombres)}.map((n) => [n, process.env[n]]))))`;
  const hecho = spawnSync(process.execPath, [ORDEN_DE_LA_CADENA, '--siempre', process.execPath, '-e', imprimir], {
    encoding: 'utf8',
    timeout: PLAZO_DE_LA_CADENA_MS,
    env: {},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.equal(hecho.status, 0, `No se pudo crear la cadena de prueba: ${hecho.stderr}`);
  return JSON.parse(hecho.stdout) as Record<string, string>;
}

export async function fuentesConRaizDePrueba(): Promise<FuentesDePrueba> {
  const entorno = cadenaDePrueba();
  const raices = JSON.parse(entorno[VARIABLE_DE_LA_RAIZ] ?? '') as Raices;
  sustituirLaRaizDeLasFuentes(raices);
  const { CLAVES_RAIZ } = (await import(CLAVES)) as { CLAVES_RAIZ: Raices };
  assert.deepEqual(
    CLAVES_RAIZ,
    raices,
    'La raíz de las fuentes ya estaba cargada: fuentesConRaizDePrueba va antes de importar el producto',
  );
  const { firmarManifiesto } = (await import(
    FIRMAR
  )) as typeof import('../../herramientas/firmas/firmar-manifiesto.ts');
  const firmadas = new Map<string, Buffer>();
  return {
    entorno,
    raices,
    entornoDelHijo: { [VARIABLE_DE_LA_RAIZ]: entorno[VARIABLE_DE_LA_RAIZ] ?? '' },
    firmar(manifiesto, paquete) {
      const clave = `${paquete}:${createHash('sha256').update(manifiesto).digest('hex')}`;
      let firma = firmadas.get(clave);
      if (firma === undefined) {
        const firmado = firmarManifiesto(manifiesto, paquete, { raices, entorno });
        assert.ok(firmado !== null);
        firma = Buffer.from(firmado);
        firmadas.set(clave, firma);
      }
      return Buffer.from(firma);
    },
  };
}
