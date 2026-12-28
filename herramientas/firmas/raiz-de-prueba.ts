import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLAVES_RAIZ } from '../../web/scripts/firmas/claves-raiz.js';
import { aBase64, COMBINACIONES, clavesPublicas, FirmaRechazada } from '../../web/scripts/firmas/firmas.js';
import { FORMATO_DEL_MANIFIESTO } from '../../web/scripts/firmas/manifiesto-firmado.js';
import { ejecutar } from '../comun/opciones.ts';
import { generarClaves, publicasDe } from './claves.ts';
import { VARIABLE_DE_LA_CLAVE_DIARIA } from './firmar-manifiesto.ts';
import { claveDiariaCon } from './generar-claves.ts';

export const VARIABLE_DE_LA_RAIZ_DE_PRUEBA = 'FARO_RAIZ_DE_PRUEBA';
const CLAVES_DE_LA_WEB = 'scripts/firmas/claves-raiz.js';
const DECLARACION = /^export const CLAVES_RAIZ = \[[^;]*\];$/mu;
const DIAS_DE_LA_PRUEBA = 90;

export type Raices = readonly Readonly<{ algoritmo: string; id: string; publica: string }>[];
type Entorno = Readonly<Record<string, string | undefined>>;

export interface RaizDeLaConstruccion {
  readonly raices: Raices;
  readonly dePrueba: boolean;
}

export class RaizDePruebaInvalida extends Error {
  override name = 'RaizDePruebaInvalida';
}

export function raizDeLaConstruccion(entorno: Entorno = process.env): RaizDeLaConstruccion {
  const texto = entorno[VARIABLE_DE_LA_RAIZ_DE_PRUEBA];
  if (!texto?.trim()) {
    return { raices: CLAVES_RAIZ, dePrueba: false };
  }
  try {
    const raices = clavesPublicas(JSON.parse(texto) as unknown, COMBINACIONES.raiz).map(
      ({ algoritmo, id, publica }) => ({ algoritmo, id, publica: aBase64(publica) }),
    );
    return { raices, dePrueba: true };
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof FirmaRechazada) {
      throw new RaizDePruebaInvalida(`${VARIABLE_DE_LA_RAIZ_DE_PRUEBA} no es la lista de las públicas de una raíz`);
    }
    throw error;
  }
}

export function ponerRaizDePrueba(web: string, raices: Raices): void {
  const ruta = join(web, CLAVES_DE_LA_WEB);
  const original = readFileSync(ruta, 'utf8');
  if (original.match(new RegExp(DECLARACION.source, 'gmu'))?.length !== 1) {
    throw new RaizDePruebaInvalida(`${CLAVES_DE_LA_WEB} no conserva la forma de la declaración de CLAVES_RAIZ`);
  }
  writeFileSync(ruta, original.replace(DECLARACION, `export const CLAVES_RAIZ = ${JSON.stringify(raices)};`));
  console.warn('Faro: esta web se construye con una raíz de firmas de prueba; no es publicable.');
}

export function entornoConRaizDePrueba(ahora: Date = new Date()): Record<string, string> {
  const raiz = generarClaves(COMBINACIONES.raiz);
  const { claves, certificado } = claveDiariaCon(raiz, DIAS_DE_LA_PRUEBA, ahora);
  return {
    [VARIABLE_DE_LA_RAIZ_DE_PRUEBA]: JSON.stringify(publicasDe(raiz)),
    [VARIABLE_DE_LA_CLAVE_DIARIA]: JSON.stringify({ formato: FORMATO_DEL_MANIFIESTO, claves, certificado }),
  };
}

export function entornoParaConstruirSinPublicar(
  entorno: Entorno = process.env,
  siempre = false,
): Record<string, string> {
  if (!siempre && CLAVES_RAIZ.length === 0) {
    return {};
  }
  const cadenaDePrueba = Boolean(
    entorno[VARIABLE_DE_LA_RAIZ_DE_PRUEBA]?.trim() && entorno[VARIABLE_DE_LA_CLAVE_DIARIA]?.trim(),
  );
  return cadenaDePrueba ? {} : entornoConRaizDePrueba();
}

function principal(): void {
  const argumentos = process.argv.slice(2);
  const siempre = argumentos[0] === '--siempre';
  const [orden, ...resto] = argumentos
    .slice(siempre ? 1 : 0)
    .filter((argumento, indice) => indice > 0 || argumento !== '--');
  if (!orden) {
    throw new Error('Uso: npm run firmas:prueba -- [--siempre] <orden> [argumentos]');
  }
  const hecho = spawnSync(orden, resto, {
    stdio: 'inherit',
    env: { ...process.env, ...entornoParaConstruirSinPublicar(process.env, siempre) },
  });
  if (hecho.error) {
    throw hecho.error;
  }
  process.exitCode = hecho.status ?? 1;
}

if (import.meta.main) {
  await ejecutar(principal, 'Raíz de prueba');
}
