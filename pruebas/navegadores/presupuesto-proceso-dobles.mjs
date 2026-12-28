import { spawn } from 'node:child_process';
import fs, { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { registerHooks, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { registrarProceso } from '../ayudas/procesos-de-prueba.ts';
import { CONDICIONES as CONDICIONES_REALES } from './presupuesto-condiciones.mjs';
import { ESTADO } from './presupuesto-plazo.mjs';
import { construccionPrivadaSintetica } from './presupuesto-privado-sintetico.mjs';

export { argumentos, workerPrivadoDe } from './paquete-comun.mjs';
export { bytesPorSegundo, DISPOSITIVO } from './presupuesto-condiciones.mjs';
export * from './presupuesto-plazo.mjs';

const DESVIADOS = new Set([
  './paquete-comun.mjs',
  './presupuesto-condiciones.mjs',
  './presupuesto-medida.mjs',
  './presupuesto-plazo.mjs',
]);
const QUIENES_LOS_VEN_DOBLES = ['/presupuesto-rendimiento.mjs', '/presupuesto-ejecucion.mjs'].map(
  (archivo) => new URL(`.${archivo}`, import.meta.url).href,
);
registerHooks({
  resolve(especificador, contexto, siguiente) {
    if (DESVIADOS.has(especificador) && QUIENES_LOS_VEN_DOBLES.includes(contexto.parentURL)) {
      return { url: import.meta.url, shortCircuit: true };
    }
    return siguiente(especificador, contexto);
  },
});

if (process.env.PRESUPUESTO_DOBLE_ESCRITURAS === '1') {
  const { writeFileSync, renameSync } = fs;
  fs.writeFileSync = (ruta, ...resto) => {
    process.stdout.write(`\nESCRITO ${JSON.stringify(String(ruta))}\n`);
    return writeFileSync(ruta, ...resto);
  };
  fs.renameSync = (de, a) => {
    process.stdout.write(`\nRENOMBRADO ${JSON.stringify([String(de), String(a)])}\n`);
    return renameSync(de, a);
  };
  syncBuiltinESMExports();
}

const MODO = process.env.PRESUPUESTO_DOBLE_MODO ?? 'normal';
const REGISTRO = process.env.PRESUPUESTO_DOBLE_REGISTRO;
const LIMITE_MS = Number(process.env.PRESUPUESTO_DOBLE_LIMITE_MS);
const MARGEN_MS = Number(process.env.PRESUPUESTO_DOBLE_MARGEN_MS);
if (!(LIMITE_MS > 0 && MARGEN_MS > 0)) {
  throw new Error('Faltan PRESUPUESTO_DOBLE_LIMITE_MS y PRESUPUESTO_DOBLE_MARGEN_MS');
}

export const MARGEN_DE_CIERRE_MS = MARGEN_MS;
const PREPARACION_POR_OMISION_MS = 1000;
const ARRANQUE_POR_OMISION_MS = 500;
export const PREPARACION_MS = Number(process.env.PRESUPUESTO_DOBLE_PREPARACION_MS ?? PREPARACION_POR_OMISION_MS);
export const ARRANQUE_MS = Number(process.env.PRESUPUESTO_DOBLE_ARRANQUE_MS ?? ARRANQUE_POR_OMISION_MS);
export const CIERRE_DEL_ESCENARIO_MS = MARGEN_MS / 2;
export const CIERRE_DEL_NAVEGADOR_MS = MARGEN_MS - CIERRE_DEL_ESCENARIO_MS;
export const CONDICIONES = Object.freeze({
  escritorio: { ...CONDICIONES_REALES.escritorio, limiteTotalMs: LIMITE_MS },
});
export const ESCENARIOS = [{ nombre: 'inicio', ruta: '/inicio.html', serviceWorker: true }];

const PROCESO_TERCO = `
const { createServer } = require('node:http');
const { spawn } = require('node:child_process');
process.on('SIGTERM', () => undefined);
process.on('SIGINT', () => undefined);
const servidor = createServer((_req, res) => res.end());
servidor.listen(0, '127.0.0.1', () => {
  process.stdout.write('\\nPROCESO ' + process.pid + '\\nPUERTO ' + servidor.address().port + '\\n');
  if (process.argv[1] === 'padre') {
    spawn(process.execPath, ['-e', process.argv[2], 'nieto'], { stdio: ['ignore', 'inherit', 'ignore'] });
  }
});
`;
function lanzarTerco() {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  const proceso = spawn(process.execPath, ['-e', PROCESO_TERCO, 'padre', PROCESO_TERCO], {
    detached: true,
    env,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (REGISTRO) {
    registrarProceso(REGISTRO, proceso.pid);
  }
  return new Promise((ok, fallo) => {
    let texto = '';
    proceso.once('error', fallo);
    proceso.stdout.once('end', () => fallo(new Error('Se cerró la salida antes de arrancar los dos servidores')));
    proceso.stdout.on('data', (trozo) => {
      process.stdout.write(trozo);
      texto += trozo;
      const activos = new Set([...texto.matchAll(/^PROCESO (\d+)\nPUERTO \d+\n/gmu)].map((m) => Number(m[1])));
      if (activos.has(proceso.pid) && activos.size === 2) {
        ok(proceso);
      }
    });
  });
}
const colgada = () => new Promise(() => undefined);

export async function arrancarCon() {
  const proceso = await lanzarTerco();
  if (MODO === 'colgado-arranque') {
    return colgada();
  }
  return {
    navegador: { version: () => 'doble' },
    cerrar: () => (MODO === 'colgado-cierre' ? colgada() : Promise.resolve(proceso.kill('SIGKILL'))),
  };
}
const PREPARACION_SIMULADA_MS = 200;
const fasesEscritas = (carpeta) =>
  Object.fromEntries(
    readdirSync(carpeta)
      .filter((archivo) => /^presupuesto-.+\.json$/u.test(archivo))
      .map((archivo) => JSON.parse(readFileSync(join(carpeta, archivo), 'utf8')))
      .map(({ nombre, fase }) => [nombre, fase]),
  );

export async function servible(carpeta) {
  process.stdout.write(`\nPREPARANDO ${JSON.stringify(fasesEscritas(carpeta))}\n`);
  if (MODO === 'colgado-preparacion') {
    const servidor = createServer((_req, res) => res.end());
    await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
    process.stdout.write(`\nPUERTO ${servidor.address().port}\n`);
    await lanzarTerco();
    return colgada();
  }
  await new Promise((ok) => setTimeout(ok, PREPARACION_SIMULADA_MS));
  const construccion = await construccionPrivadaSintetica();
  process.once('exit', construccion.retirar);
  process.stdout.write('\nPREPARADA\n');
  return construccion;
}

const HITO_INTERFAZ = { alcanzado: true, ms: 120, peticiones: 3, bytesServidos: 4096 };
const PENDIENTE = { pendiente: true };
const SERVIDOR = {
  sinIdentidadEsperada: 0,
  get: { bytesServidos: 4096, bytesSinComprimir: 8192, peticiones: 3, direcciones: 3, repetidas: 0, autenticacion: 0 },
  javascriptAlCorte: { peticiones: 1, direcciones: 1, autenticacion: 0 },
  mismoContenido: { bytesDuplicadosSinComprimir: 0, grupos: [] },
  compresion: {},
};

export async function medir({ plazoTotal, alAvanzar }) {
  const servidor = createServer((_req, res) => res.end());
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const plazo = { limiteTotalMs: plazoTotal.limiteTotalMs, usadoMs: plazoTotal.usadoMs() };
  const hitos = { interfaz: HITO_INTERFAZ, analisis: PENDIENTE, copiaWeb: PENDIENTE, copiaCompleta: PENDIENTE };
  alAvanzar({ estado: ESTADO.enCurso, plazo, hitos });
  process.stdout.write(`\nHITO ${servidor.address().port}\n`);
  if (MODO === 'colgado') {
    return colgada();
  }
  await new Promise((ok) => servidor.close(ok));
  return {
    estado: ESTADO.completa,
    plazo: { ...plazo, usadoMs: plazoTotal.usadoMs() },
    errores: [],
    estadoNavegacion: ESTADO_HTTP.correcto,
    cotaMs: 0,
    hitos: { interfaz: HITO_INTERFAZ, analisis: null, copiaWeb: HITO_INTERFAZ, copiaCompleta: HITO_INTERFAZ },
    servidor: SERVIDOR,
  };
}
