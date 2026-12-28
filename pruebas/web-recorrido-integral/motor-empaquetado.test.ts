import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  huellaDeResultados,
  huellasDeReferencia,
  medir,
  prepararRaiz,
  variantesPedidas,
} from './motor-empaquetado/medicion.ts';
import { compararEnNavegador, muestraDelBanco, navegadoresPedidos } from './motor-empaquetado/navegador.ts';
import { prepararSalida } from './motor-empaquetado/salida.ts';

const CONSTRUCCION = process.env.FARO_CONSTRUCCION ?? '';
const WEB = join(CONSTRUCCION, 'web');
const MOTOR = join(WEB, 'motor/src/plataforma/navegador/motor.js');
if (CONSTRUCCION && !existsSync(MOTOR)) {
  throw new Error(`FARO_CONSTRUCCION no es una construcción: falta ${MOTOR}`);
}
const SIN_CONSTRUCCION = CONSTRUCCION ? false : 'sin construcción: FARO_CONSTRUCCION=<dist con web/>';
const PLAZO_DE_UNA_MEDICION_MS = 600_000;
const PLAZO_DE_LA_MUESTRA_MS = 180_000;
const MUESTRA = 50;
const CADA = 42;

const variantes = variantesPedidas(process.env.FARO_VARIANTES);
const navegadores = navegadoresPedidos(process.env.FARO_NAVEGADORES);
const raiz = SIN_CONSTRUCCION ? '' : mkdtempSync(join(tmpdir(), 'motor-empaquetado-'));
const SALIDA = raiz && process.env.FARO_SALIDA ? prepararSalida(process.env.FARO_SALIDA) : raiz;
if (raiz) {
  prepararRaiz(WEB, join(raiz, 'producto'));
  after(() => rmSync(raiz, { recursive: true, force: true }));
}

const resultados = (archivo: string): string =>
  JSON.stringify((JSON.parse(readFileSync(archivo, 'utf8')) as { resultados: unknown }).resultados);

function primerCasoDistinto(paquete: string, fuentes: string): string {
  type Medido = { resultados: { banco?: string; id?: string }[] };
  const a = (JSON.parse(readFileSync(paquete, 'utf8')) as Medido).resultados;
  const b = (JSON.parse(readFileSync(fuentes, 'utf8')) as Medido).resultados;
  const i = a.findIndex((caso, n) => JSON.stringify(caso) !== JSON.stringify(b[n]));
  return i < 0 ? `distinto número de casos (${a.length} y ${b.length})` : `${a[i]?.banco}/${a[i]?.id} (caso ${i + 1})`;
}

for (const variante of variantes) {
  test(`medición ${variante}: los resultados del paquete son byte a byte los de las fuentes`, {
    skip: SIN_CONSTRUCCION,
    timeout: PLAZO_DE_UNA_MEDICION_MS,
  }, (t) => {
    const salida = join(SALIDA, `paquete-${variante}.json`);
    const hecho = medir(join(raiz, 'producto'), variante, salida, WEB);
    assert.equal(hecho.codigo, 0, hecho.texto);
    const { base } = JSON.parse(readFileSync(salida, 'utf8')) as { base: Record<string, unknown> };
    assert.equal(base.origen_bancos, 'original', 'la medición tiene que ser de los tres bancos enteros');
    assert.equal(base.comparable_con_la_referencia, true, 'la medición tiene que ser comparable con la referencia');
    const fuentes = process.env.FARO_FUENTES ? join(process.env.FARO_FUENTES, `${variante}.json`) : '';
    if (fuentes && existsSync(fuentes)) {
      const iguales = resultados(salida) === resultados(fuentes);
      assert.ok(iguales, `el paquete se aparta de las fuentes en ${primerCasoDistinto(salida, fuentes)}`);
    }
    t.diagnostic(`${hecho.texto.trim()} · resultados ${huellaDeResultados(salida)}`);
    assert.equal(huellaDeResultados(salida), huellasDeReferencia()[variante], hecho.texto);
  });
}

for (const navegador of navegadores) {
  for (const variante of variantes) {
    test(`${MUESTRA} casos del banco por el Worker del paquete en ${navegador}, variante ${variante}, responden lo mismo que las fuentes`, {
      skip: SIN_CONSTRUCCION,
      timeout: PLAZO_DE_LA_MUESTRA_MS,
    }, async (t) => {
      const casos = await muestraDelBanco(MUESTRA, CADA);
      assert.equal(casos.length, MUESTRA);
      const celda = await compararEnNavegador(t, WEB, casos, { navegador, variante });
      writeFileSync(join(SALIDA, `navegador-${navegador}-${variante}.json`), `${JSON.stringify(celda, null, 2)}\n`);
      const { version, comparados, conLaIa, distintos } = celda;
      t.diagnostic(
        `${navegador} ${version} · ${variante} · ${casos.length} casos · ${comparados} pasos · ${conLaIa} con la IA de la variante · ${distintos.length} distintos`,
      );
      assert.ok(comparados >= MUESTRA, `solo se han comparado ${comparados} pasos`);
      assert.equal(conLaIa, comparados, 'cada paso tiene que ser un paso calculado con la IA de la variante');
      assert.deepEqual(distintos, [], `${distintos.length} de ${comparados} pasos distintos`);
    });
  }
}
