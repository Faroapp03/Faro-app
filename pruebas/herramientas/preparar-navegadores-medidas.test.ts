import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseDocument } from 'yaml';

const INSTALL_DEPS_SANO_MAS_LENTO_S = 59;
const INTENTOS_MEDIDOS = 45;
const INTENTOS_SIN_ESPEJO_UTIL = 9;
const MOTORES_MAS_LENTO_S = 74.1;
const ATASCO_MEDIDO_S = 30;
const ARRANQUE_TRAS_UN_CORTE_S = 2.6;
const DESCARGAS_FALLIDAS = 14;
const DESCARGAS_PEDIDAS = 65;
const PAQUETES_DE_LOS_TRES_MOTORES = 187;
const PROBABILIDAD_ADMITIDA = 0.01;
const SEGUNDOS_POR_MINUTO = 60;
const POR_CIENTO = 100;
const GUION = 'herramientas/mantenimiento/preparar-navegadores.sh';

function leer(ruta: string): string {
  return readFileSync(new URL(`../../${ruta}`, import.meta.url), 'utf8');
}
function entero(fuente: string, patron: RegExp, nombre: string): number {
  const valor = patron.exec(fuente)?.[1];
  assert.ok(valor, nombre);
  return Number(valor);
}
function margen(): number {
  const fuente = leer('plataforma_datos/orquestacion/medidas_del_ciclo.py');
  return (POR_CIENTO + entero(fuente, /^MARGEN_POR_CIENTO = (\d+)$/m, 'MARGEN_POR_CIENTO')) / POR_CIENTO;
}
function pasosDe(workflow: string, job: string): Array<Record<string, unknown>> {
  const documento = parseDocument(leer(`.github/workflows/${workflow}.yml`), { uniqueKeys: true });
  assert.deepEqual(documento.errors, []);
  const pasos = (documento.toJS() as { jobs: Record<string, { steps: Array<Record<string, unknown>> }> }).jobs[job]
    ?.steps;
  assert.ok(Array.isArray(pasos));
  return pasos;
}
function pasoDelGuion(workflow: string, job: string): Record<string, unknown> {
  const pasos = pasosDe(workflow, job).filter((p) => String(p.run ?? '').startsWith(`bash ${GUION} `));
  assert.equal(pasos.length, 1);
  return pasos[0] as Record<string, unknown>;
}

function valor(nombre: string): number {
  return entero(leer(GUION), new RegExp(`^${nombre}=(\\d+)$`, 'm'), nombre);
}

test('cada intento de las bibliotecas tiene de tope el más lento con el espejo sano, con el margen del proyecto', () => {
  assert.equal(valor('tope_intento_apt_s'), Math.ceil(INSTALL_DEPS_SANO_MAS_LENTO_S * margen()));
});

test('las bibliotecas se intentan lo bastante para que agotar los intentos tenga menos de un 1 % con lo medido', () => {
  const intentos = valor('intentos_apt');
  const sinEspejo = INTENTOS_SIN_ESPEJO_UTIL / INTENTOS_MEDIDOS;
  assert.ok(sinEspejo ** intentos < PROBABILIDAD_ADMITIDA);
  assert.ok(sinEspejo ** (intentos - 1) >= PROBABILIDAD_ADMITIDA);
});

test('el plazo de la preparación de Chromium en el ciclo suma los intentos cortados y el arranque', () => {
  const intento = valor('tope_intento_apt_s') + 2 * valor('gracia_apt_s');
  const segundos = valor('intentos_apt') * intento + MOTORES_MAS_LENTO_S * margen();
  const plazo = Math.ceil(segundos / SEGUNDOS_POR_MINUTO);
  const calidad = pasosDe('calidad', 'calidad');
  assert.ok(calidad.some((p) => p.run === 'bash herramientas/mantenimiento/navegadores-en-imagen.sh --preparar'));
  assert.ok(calidad.every((p) => !String(p.run ?? '').includes(GUION)));
  assert.equal(pasoDelGuion('actualizar', 'candidato')['timeout-minutes'], plazo);
});

test('el job del ciclo reserva para Chromium exactamente el plazo de su paso', () => {
  const herramientas = pasosDe('actualizar', 'candidato').find((p) => p.id === 'herramientas');
  assert.ok(herramientas);
  const reservados = entero(String(herramientas.run), /then navegadores=(\d+); fi$/m, 'navegadores');
  assert.equal(reservados, pasoDelGuion('actualizar', 'candidato')['timeout-minutes']);
});

test('APT corta una conexión sin datos poco después del arranque más lento medido, mucho antes que el atasco', () => {
  const espera = entero(leer(GUION), /^espera_apt_s=(\d+)$/m, 'espera_apt_s');
  assert.equal(espera, Math.ceil(ARRANQUE_TRAS_UN_CORTE_S * margen()));
  assert.ok(espera < ATASCO_MEDIDO_S);
});

test('APT reintenta lo bastante para que ningún paquete agote sus intentos con la tasa de fallos medida', () => {
  const reintentos = entero(leer(GUION), /^reintentos_apt=(\d+)$/m, 'reintentos_apt');
  const fallo = DESCARGAS_FALLIDAS / DESCARGAS_PEDIDAS;
  const agotar = (intentos: number) => PAQUETES_DE_LOS_TRES_MOTORES * fallo ** intentos;
  assert.ok(agotar(reintentos + 1) < PROBABILIDAD_ADMITIDA);
  assert.ok(agotar(reintentos) >= PROBABILIDAD_ADMITIDA);
});
