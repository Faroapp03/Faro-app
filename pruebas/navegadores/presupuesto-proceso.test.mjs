import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { detenerArbol, listarConPs } from '../../scripts/detener-arbol.ts';
import {
  gruposVivos,
  leerRegistro,
  limpiarEnOrden,
  pidsDeLineas,
  terminarGrupos,
  terminarSiSiguen,
} from '../ayudas/procesos-de-prueba.ts';
import { ESTADO, SALIDA_POR_CIERRE_FORZADO } from './presupuesto-plazo.mjs';
import { ahora } from './presupuesto-servidor.mjs';

const LIMITE_MS = 1500;
const MARGEN_MS = 1000;
const HOLGURA_MS = 700;
const TOPE_DEL_HIJO_MS = 15_000;
const PLAZO_DEL_CIERRE_DEL_HIJO_MS = 5000;
const ARNES = fileURLToPath(new URL('./presupuesto-rendimiento.mjs', import.meta.url));
const DOBLES = new URL('./presupuesto-proceso-dobles.mjs', import.meta.url).href;
const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const NOMBRE = 'doble';

const ordenDelHijo = (salida, nombres) => [
  `--import=${DOBLES}`,
  ARNES,
  ...nombres.flatMap((nombre) => ['--artefacto', `${nombre}=${salida}`]),
  '--motor',
  'chromium',
  '--condicion',
  'escritorio',
  '--escenario',
  'inicio',
  '--salida',
  salida,
];

function anotarTercos(hijo, pids, tercos) {
  const tabla = listarConPs();
  for (const pid of pids) {
    const visto = tabla.get(pid);
    const delArbol =
      visto &&
      (visto.ppid === hijo.pid || tercos.some((terco) => terco.pid === terco.pgid && terco.pid === visto.pgid));
    if (delArbol && !visto.terminado) {
      tercos.push(visto);
    }
  }
}

function anotarDescendientes(hijo, tabla, lista) {
  const delArbol = new Set([hijo.pid]);
  let crece = true;
  while (crece) {
    crece = false;
    for (const proceso of tabla.values()) {
      if (!proceso.terminado && delArbol.has(proceso.ppid) && !delArbol.has(proceso.pid)) {
        delArbol.add(proceso.pid);
        crece = true;
        if (!lista.some(({ pid, inicio }) => pid === proceso.pid && inicio === proceso.inicio)) {
          lista.push(proceso);
        }
      }
    }
  }
}

async function terminarConSuGrupo(lista) {
  const problemas = [];
  for (const visto of lista.filter(({ pid, pgid }) => pid === pgid)) {
    problemas.push(...(await detenerArbol(visto.pid, { raizTerminada: () => siguenVivos([visto]).length === 0 })));
  }
  terminarSiSiguen(lista);
  return problemas;
}

function procesosTercos(hijo) {
  /** @type {import('../../scripts/detener-arbol.ts').Proceso[]} */
  const lista = [];
  const leidos = new Set();
  /** @type {unknown} */
  let sinIdentidad;
  /** @type {{ n: number, ok: () => void }[]} */
  const esperas = [];
  return {
    lista,
    leer(texto) {
      const nuevos = [...texto.matchAll(/^PROCESO (\d+)\n/gmu)]
        .map(([, pid]) => Number(pid))
        .filter((pid) => !leidos.has(pid));
      if (!nuevos.length) {
        return;
      }
      for (const pid of nuevos) {
        leidos.add(pid);
      }
      try {
        anotarTercos(hijo, nuevos, lista);
      } catch (error) {
        sinIdentidad ??= error;
      }
      for (const espera of esperas.filter(({ n }) => lista.length >= n)) {
        espera.ok();
      }
    },
    vistos: (n) =>
      new Promise((ok) => {
        esperas.push({ n, ok });
        if (lista.length >= n) {
          ok();
        }
      }),
    anotarArbol() {
      anotarDescendientes(hijo, listarConPs(), lista);
    },
    async terminar() {
      const leidaEntera = hijo.stdout.readableEnded;
      const problemas = await terminarConSuGrupo(lista);
      if (!leidaEntera) {
        problemas.push('la salida del hijo no se había leído entera: puede quedar un proceso terco sin anotar');
      }
      if (sinIdentidad) {
        problemas.push(`no se pudo anotar la identidad de los procesos tercos del hijo: ${sinIdentidad}`);
      }
      if (problemas.length) {
        throw new Error(`Los procesos tercos del hijo: ${problemas.join('; ')}`, { cause: sinIdentidad });
      }
    },
  };
}

async function terminarElHijo(hijo, tercos, cerrado) {
  /** @type {unknown} */
  let sinArbol;
  if (hijo.exitCode === null && hijo.signalCode === null) {
    hijo.kill('SIGSTOP');
    try {
      tercos.anotarArbol();
    } catch (error) {
      sinArbol = error;
    } finally {
      matarAlHijo(hijo);
    }
  }
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let temporizador;
  const vencido = new Promise((_ok, mal) => {
    temporizador = setTimeout(
      () => mal(new Error(`La salida del hijo no se cerró en ${PLAZO_DEL_CIERRE_DEL_HIJO_MS} ms`)),
      PLAZO_DEL_CIERRE_DEL_HIJO_MS,
    );
  });
  try {
    await Promise.race([cerrado, vencido]);
  } finally {
    clearTimeout(temporizador);
  }
  if (sinArbol) {
    throw sinArbol;
  }
}

function matarAlHijo(hijo) {
  try {
    process.kill(-hijo.pid, 'SIGKILL');
  } catch {}
  hijo.kill('SIGKILL');
}

const pidsDe = (texto, marca) => pidsDeLineas(lineasCon(texto.slice(0, texto.lastIndexOf('\n') + 1), marca));
const pidsAnunciados = (texto) => pidsDe(texto, 'PROCESO');

function comprobarSinGrupos(pids) {
  const quedan = gruposVivos(pids());
  if (quedan.length) {
    throw new Error(`Quedan vivos los grupos de procesos ${quedan.join(', ')} del hijo y sus dobles`);
  }
}

function limpiar({ hijo, tercos, cerrado, pids, carpetas }) {
  return limpiarEnOrden([
    () => terminarElHijo(hijo, tercos, cerrado),
    async () => {
      const quedan = await terminarGrupos(pids());
      if (quedan.length) {
        throw new Error(`No se han podido terminar los grupos de procesos ${quedan.join(', ')}`);
      }
    },
    tercos.terminar,
    () => comprobarSinGrupos(pids),
    ...carpetas.map((carpeta) => () => rmSync(carpeta, { recursive: true, force: true })),
  ]);
}

function limpiarAlAcabar(prueba, { hijo, tercos, pids, carpetas }) {
  const cerrado = new Promise((ok) => {
    hijo.once('close', ok);
  });
  prueba.after(() => limpiar({ hijo, tercos, cerrado, pids, carpetas }));
}

const entornoDeLosDobles = ({ modo, registro, temporal, salida }) => ({
  PRESUPUESTO_DOBLE_MODO: modo,
  PRESUPUESTO_DOBLE_LIMITE_MS: String(LIMITE_MS),
  PRESUPUESTO_DOBLE_MARGEN_MS: String(MARGEN_MS),
  PRESUPUESTO_DOBLE_REGISTRO: registro,
  TMPDIR: temporal,
  PLAYWRIGHT_BROWSERS_PATH: join(salida, 'sin-navegadores'),
});

function lanzar(modo, prueba, { nombres = [NOMBRE], entorno = {} } = {}) {
  const salida = mkdtempSync(join(tmpdir(), 'faro-presupuesto-proceso-'));
  const temporal = mkdtempSync(join(tmpdir(), 'faro-presupuesto-proceso-tmp-'));
  const registro = join(temporal, 'procesos-de-los-dobles.txt');
  const hijo = spawn(process.execPath, ordenDelHijo(salida, nombres), {
    cwd: RAIZ,
    detached: true,
    env: { ...process.env, ...entorno, ...entornoDeLosDobles({ modo, registro, temporal, salida }) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const tercos = procesosTercos(hijo);
  let texto = '';
  const pids = () => [...new Set([...leerRegistro(registro), ...pidsAnunciados(texto)])];
  limpiarAlAcabar(prueba, { hijo, tercos, pids, carpetas: [salida, temporal] });
  let errores = '';
  let avisar;
  const hito = new Promise((ok) => {
    avisar = ok;
  });
  hijo.stdout.on('data', (trozo) => {
    texto += trozo;
    const encontrado = /^HITO (\d+)$/mu.exec(texto);
    if (encontrado) {
      avisar({ puerto: Number(encontrado[1]), t: ahora() });
    }
    tercos.leer(texto);
  });
  hijo.stderr.on('data', (trozo) => {
    errores += trozo;
  });
  let matado = false;
  const tope = setTimeout(() => {
    matado = true;
    hijo.kill('SIGKILL');
  }, TOPE_DEL_HIJO_MS);
  const fin = new Promise((ok) => {
    hijo.once('exit', (codigo, senal) => {
      clearTimeout(tope);
      ok({ codigo, senal, t: ahora(), matado, texto, errores });
    });
  });
  return { hijo, hito, fin, salida, temporal, tercos, pids, texto: () => texto };
}

function documentoDe(salida, nombre = NOMBRE) {
  const ruta = join(salida, `presupuesto-${nombre}.json`);
  assert.ok(existsSync(ruta), 'El arnés ha escrito el JSON');
  const documento = JSON.parse(readFileSync(ruta, 'utf8'));
  assert.ok(existsSync(join(salida, `presupuesto-${nombre}.md`)), 'El arnés ha escrito el resumen');
  return { documento, medida: documento.resultados?.escritorio?.chromium?.inicio };
}

function vivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const escuchando = (puerto) =>
  new Promise((ok) => {
    const conexion = connect(puerto, '127.0.0.1');
    conexion.once('connect', () => {
      conexion.destroy();
      ok(true);
    });
    conexion.once('error', () => ok(false));
  });

async function sinNadaVivo(hijo, puerto) {
  assert.equal(vivo(hijo.pid), false, 'El proceso del arnés ya no existe');
  assert.equal(await escuchando(puerto), false, 'El servidor que dejó medir() ya no escucha');
}

function conservaElHito(medida) {
  assert.equal(medida?.estado, ESTADO.enCurso, 'Lo medido hasta el corte consta «en curso»');
  assert.equal(medida.hitos.interfaz.alcanzado, true, 'Consta el hito alcanzado');
  assert.equal(medida.hitos.copiaCompleta.pendiente, true, 'Consta el hito sin llegar');
  assert.equal(medida.plazo.limiteTotalMs, LIMITE_MS, 'Con el límite total de la condición');
}

test('si la medida se cuelga, el vigilante escribe lo medido con cierreForzado y sale con 3 en límite + margen', async (prueba) => {
  const { hijo, hito, fin, salida } = lanzar('colgado', prueba);
  const terminado = await fin;
  const { puerto, t } = await Promise.race([hito, Promise.reject(new Error(`Sin hito: ${terminado.errores}`))]);
  const ms = terminado.t - t;
  prueba.diagnostic(`del hito a la salida: ${Math.round(ms)} ms (límite + margen: ${LIMITE_MS + MARGEN_MS} ms)`);
  assert.equal(terminado.matado, false, `El proceso sale solo antes del tope de ${TOPE_DEL_HIJO_MS} ms`);
  assert.equal(terminado.codigo, SALIDA_POR_CIERRE_FORZADO, `Sale con el código del cierre forzado (${ms} ms)`);
  assert.ok(ms >= LIMITE_MS + MARGEN_MS - HOLGURA_MS, `No corta antes del límite más el margen: ${ms} ms`);
  assert.ok(ms <= LIMITE_MS + MARGEN_MS + HOLGURA_MS, `Corta al pasar el límite más el margen: ${ms} ms`);
  const { documento, medida } = documentoDe(salida);
  assert.equal(documento.cierreForzado, 'escenario inicio', 'El JSON dice que el cierre se forzó y en qué escenario');
  assert.equal(documento.interrumpido, undefined);
  conservaElHito(medida);
  await sinNadaVivo(hijo, puerto);
});

for (const senal of ['SIGTERM', 'SIGINT']) {
  test(`cortado con ${senal} a mitad, el JSON queda con interrumpido y los hitos alcanzados`, async (prueba) => {
    const { hijo, hito, fin, salida } = lanzar('colgado', prueba);
    const { puerto } = await Promise.race([
      hito,
      fin.then(({ errores }) => Promise.reject(new Error(`Sin hito: ${errores}`))),
    ]);
    const enviada = ahora();
    hijo.kill(senal);
    const terminado = await fin;
    const ms = terminado.t - enviada;
    prueba.diagnostic(`de la señal a la salida: ${Math.round(ms)} ms (tope: ${HOLGURA_MS} ms)`);
    assert.equal(terminado.matado, false, `El proceso termina antes del tope de ${TOPE_DEL_HIJO_MS} ms`);
    assert.ok(ms <= HOLGURA_MS, `Termina enseguida tras la señal: ${ms} ms`);
    assert.ok(ms < LIMITE_MS + MARGEN_MS, 'Termina por la señal, no por el vigilante');
    const { documento, medida } = documentoDe(salida);
    assert.equal(documento.interrumpido, senal, 'El JSON dice qué señal lo cortó');
    assert.equal(documento.cierreForzado, undefined);
    assert.equal(terminado.codigo, SALIDA_POR_CIERRE_FORZADO, 'Sale con el código del corte, no con 0');
    conservaElHito(medida);
    await sinNadaVivo(hijo, puerto);
  });
}

test('si la medida termina, el JSON queda con la medida completa y el proceso sale con 0', async (prueba) => {
  const { hijo, hito, fin, salida } = lanzar('normal', prueba);
  const terminado = await fin;
  const { puerto, t } = await Promise.race([hito, Promise.reject(new Error(`Sin hito: ${terminado.errores}`))]);
  const ms = terminado.t - t;
  prueba.diagnostic(`del hito a la salida: ${Math.round(ms)} ms (tope: el límite, ${LIMITE_MS} ms)`);
  assert.equal(terminado.matado, false, `El proceso sale solo antes del tope de ${TOPE_DEL_HIJO_MS} ms`);
  assert.equal(terminado.codigo, 0, `Sale con 0 (${ms} ms): ${terminado.errores}`);
  assert.ok(ms < LIMITE_MS, `Sale en cuanto termina, sin esperar al límite: ${ms} ms`);
  const { documento, medida } = documentoDe(salida);
  assert.equal(medida?.estado, ESTADO.completa, 'La medida consta completa');
  assert.equal(medida.hitos.copiaCompleta.alcanzado, true);
  assert.equal(documento.cierreForzado, undefined);
  assert.equal(documento.interrumpido, undefined);
  assert.ok(documento.cierreDelNavegador['escritorio · chromium'], 'Consta el cierre del navegador');
  await sinNadaVivo(hijo, puerto);
});

function siguenVivos(vistos) {
  const tabla = listarConPs();
  return vistos.filter((visto) => {
    const actual = tabla.get(visto.pid);
    return actual && !actual.terminado && actual.inicio === visto.inicio;
  });
}

const PAUSA_DE_COMPROBACION_MS = 25;

test('si el caso acaba antes que el hijo, su after termina también los procesos tercos y sus servidores', async (prueba) => {
  /** @type {ReturnType<typeof lanzar> | undefined} */
  let lanzado;
  prueba.after(() => terminarSiSiguen(lanzado?.tercos.lista ?? []));
  await prueba.test('el caso que acaba antes que el hijo', async (caso) => {
    lanzado = lanzar('colgado', caso);
    await Promise.race([
      lanzado.tercos.vistos(2),
      lanzado.fin.then(({ errores }) => Promise.reject(new Error(`Sin procesos tercos: ${errores}`))),
    ]);
  });
  assert.ok(lanzado);
  const anunciados = pidsAnunciados(lanzado.texto());
  assert.equal(anunciados.length, 2, 'Se anunciaron el navegador simulado y su nieto');
  const grupo = lanzado.tercos.lista.filter(({ pgid }) => pgid === anunciados[0]);
  assert.deepEqual(
    grupo.map(({ pid }) => pid),
    anunciados,
    'Constan los dos procesos del navegador simulado',
  );
  const limite = ahora() + HOLGURA_MS;
  while (siguenVivos(lanzado.tercos.lista).length && ahora() < limite) {
    await new Promise((ok) => setTimeout(ok, PAUSA_DE_COMPROBACION_MS));
  }
  assert.deepEqual(siguenVivos(lanzado.tercos.lista), [], 'Ningún proceso terco del hijo sigue vivo');
  const puertos = lineasCon(lanzado.texto(), 'PUERTO').map(Number);
  assert.equal(puertos.length, 2, 'Constan los servidores de los dos procesos tercos');
  for (const puerto of puertos) {
    assert.equal(await escuchando(puerto), false, `El servidor del puerto ${puerto} ya no escucha`);
  }
});

async function esperarA(condicion, ms, descripcion) {
  const limite = ahora() + ms;
  while (!condicion()) {
    if (ahora() > limite) {
      throw new Error(`Sin ${descripcion} en ${ms} ms`);
    }
    await new Promise((ok) => setTimeout(ok, PAUSA_DE_COMPROBACION_MS));
  }
}

test('si el caso falla a mitad y ps no está disponible, su after recoge los dobles por su PID y su grupo', async (prueba) => {
  const sinPs = mkdtempSync(join(tmpdir(), 'faro-presupuesto-proceso-sin-ps-'));
  /** @type {(() => unknown)[]} */
  const despues = [];
  const lanzado = lanzar('colgado', { after: (paso) => despues.push(paso) });
  prueba.after(() => limpiarEnOrden([() => terminarGrupos(lanzado.pids()), () => rmSync(sinPs, { recursive: true })]));
  /** @type {number[]} */
  let pids = [];
  await assert.rejects(async () => {
    await esperarA(
      () => gruposVivos(lanzado.pids()).length === 2,
      TOPE_DEL_HIJO_MS,
      'el navegador simulado y su nieto',
    );
    pids = lanzado.pids();
    assert.fail('el caso falla a propósito a mitad, con los dobles vivos');
  }, /falla a propósito/u);
  assert.equal(pids.length, 2, 'Constan el navegador simulado y su nieto');
  assert.deepEqual(gruposVivos(pids), pids, 'Antes de la limpieza, los dos siguen vivos');
  assert.ok(leerRegistro(join(lanzado.temporal, 'procesos-de-los-dobles.txt')).length >= 1, 'El doble los anotó');
  const puertos = lineasCon(lanzado.texto(), 'PUERTO').map(Number);
  assert.equal(puertos.length, 2, 'Constan los servidores de los dos procesos tercos');
  const PATH = process.env.PATH;
  process.env.PATH = sinPs;
  try {
    assert.throws(listarConPs, /ps no se puede ejecutar/u, 'Sin PATH, ps no se puede ejecutar');
    assert.equal(despues.length, 1, 'El caso dejó su after');
    await assert.rejects(despues[0], /ps no se puede ejecutar/u);
  } finally {
    process.env.PATH = PATH;
  }
  assert.deepEqual(gruposVivos(pids), [], 'Ningún proceso ni grupo de los dobles sigue vivo');
  assert.equal(vivo(lanzado.hijo.pid), false, 'El hijo ya no existe');
  for (const puerto of puertos) {
    assert.equal(await escuchando(puerto), false, `El servidor del puerto ${puerto} ya no escucha`);
  }
});

const TERCO_MUDO = "process.on('SIGTERM', () => undefined); setInterval(() => undefined, 1000);";
const RETENEDOR_DE_LA_SALIDA = `
const { closeSync } = require('node:fs');
const padre = process.ppid;
let abierta = true;
process.on('SIGTERM', () => undefined);
setInterval(() => {
  if (abierta && process.ppid !== padre) {
    abierta = false;
    closeSync(1);
  }
}, 25);
`;
const LIDER_CON_NIETO_MUDO = `
const nieto = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(TERCO_MUDO)}], {
  stdio: 'ignore',
});
nieto.once('spawn', () => {
  process.stdout.write('\\nOCULTO ' + nieto.pid + '\\nPROCESO ' + process.pid + '\\n');
  setTimeout(() => process.exit(), 300);
});
`;
const HIJO_CON_MUDOS = `
const { spawn } = require('node:child_process');
const lider = spawn(process.execPath, ['-e', ${JSON.stringify(LIDER_CON_NIETO_MUDO)}], {
  detached: true,
  stdio: ['ignore', 'pipe', 'ignore'],
});
lider.stdout.on('data', (trozo) => process.stdout.write(trozo));
const suelto = spawn(process.execPath, ['-e', ${JSON.stringify(TERCO_MUDO)}], { detached: true, stdio: 'ignore' });
suelto.once('spawn', () => process.stdout.write('\\nOCULTO ' + suelto.pid + '\\n'));
const retenedor = spawn(process.execPath, ['-e', ${JSON.stringify(RETENEDOR_DE_LA_SALIDA)}], {
  detached: true,
  stdio: ['ignore', 'inherit', 'ignore'],
});
retenedor.once('spawn', () => process.stdout.write('\\nOCULTO ' + retenedor.pid + '\\n'));
setInterval(() => undefined, 1000);
`;

function anotarMudos(texto, mudos) {
  const tabla = listarConPs();
  for (const [, pid] of texto.matchAll(/^OCULTO (\d+)\n/gmu)) {
    const visto = tabla.get(Number(pid));
    if (visto && !visto.terminado && !mudos.some((mudo) => mudo.pid === visto.pid)) {
      mudos.push(visto);
    }
  }
}

async function esperarQueTerminen(vistos, ms) {
  const limite = ahora() + ms;
  while (siguenVivos(vistos).length && ahora() < limite) {
    await new Promise((ok) => setTimeout(ok, PAUSA_DE_COMPROBACION_MS));
  }
  return siguenVivos(vistos);
}

const MUDOS_DEL_HIJO = 3;

function terminarLosMudos(texto, mudos, tercos) {
  return limpiarEnOrden([
    () => terminarGrupos(pidsDe(texto(), 'OCULTO')),
    () => terminarSiSiguen([...mudos, ...(tercos()?.lista ?? [])]),
  ]);
}

function hijoLoHaDichoTodo(texto, { sinPs, mudos, anotados }) {
  if (sinPs) {
    return pidsDe(texto, 'OCULTO').length === MUDOS_DEL_HIJO;
  }
  return mudos.length === MUDOS_DEL_HIJO && anotados.lista.length === 1;
}

function esperarALosProcesosDelHijo(hijo, anotados, mudos, alLeer) {
  return new Promise((ok, mal) => {
    let texto = '';
    /** @type {unknown} */
    let sinPs;
    const tope = setTimeout(() => mal(new Error(`Sin los procesos del hijo: ${texto}`)), TOPE_DEL_HIJO_MS);
    hijo.once('exit', () => mal(new Error(`El hijo terminó antes de tiempo: ${texto}`)));
    hijo.stdout.on('data', (trozo) => {
      texto += trozo;
      alLeer(texto);
      try {
        anotados.leer(texto);
        anotarMudos(texto, mudos);
      } catch (error) {
        sinPs ??= error;
      }
      if (hijoLoHaDichoTodo(texto, { sinPs: sinPs !== undefined, mudos, anotados })) {
        clearTimeout(tope);
        return sinPs ? mal(sinPs) : ok(undefined);
      }
    });
  });
}

test('el after termina también lo que el hijo no llegó a anunciar: su árbol y el grupo de un terco anotado', async (prueba) => {
  /** @type {import('../../scripts/detener-arbol.ts').Proceso[]} */
  const mudos = [];
  /** @type {ReturnType<typeof procesosTercos> | undefined} */
  let tercos;
  let texto = '';
  prueba.after(() =>
    terminarLosMudos(
      () => texto,
      mudos,
      () => tercos,
    ),
  );
  await prueba.test('el caso que acaba antes que el hijo', async (caso) => {
    const { NODE_OPTIONS: _opciones, NODE_TEST_CONTEXT: _contexto, ...env } = process.env;
    const hijo = spawn(process.execPath, ['-e', HIJO_CON_MUDOS], { env, stdio: ['ignore', 'pipe', 'ignore'] });
    tercos = procesosTercos(hijo);
    limpiarAlAcabar(caso, { hijo, tercos, pids: () => pidsAnunciados(texto), carpetas: [] });
    const anotados = tercos;
    await esperarALosProcesosDelHijo(hijo, anotados, mudos, (leido) => {
      texto = leido;
    });
    assert.deepEqual(await esperarQueTerminen(anotados.lista, TOPE_DEL_HIJO_MS), [], 'El líder anotado ha terminado');
  });
  assert.ok(tercos);
  assert.equal(mudos.length, MUDOS_DEL_HIJO, 'Constan el nieto mudo del líder, el terco suelto y el retenedor');
  assert.deepEqual(await esperarQueTerminen(mudos, HOLGURA_MS), [], 'Ningún proceso mudo del hijo sigue vivo');
  assert.deepEqual(siguenVivos(tercos.lista), [], 'Ningún proceso anotado sigue vivo');
});

const lineasCon = (texto, marca) =>
  texto
    .split('\n')
    .filter((linea) => linea.startsWith(`${marca} `) || linea === marca)
    .map((linea) => linea.slice(marca.length + 1));

test('con dos construcciones, las dos se preparan antes de medir ninguna y cada documento lleva su fase', async (prueba) => {
  const { hijo, fin, salida } = lanzar('normal', prueba, { nombres: ['a', 'b'] });
  const terminado = await fin;
  assert.equal(terminado.matado, false, terminado.errores);
  assert.equal(terminado.codigo, 0, `Sale con 0: ${terminado.errores}`);
  const lineas = terminado.texto.split('\n');
  const ultimaPreparada = lineas.lastIndexOf('PREPARADA');
  const primerHito = lineas.findIndex((linea) => linea.startsWith('HITO '));
  assert.ok(ultimaPreparada >= 0 && primerHito >= 0, `Constan las preparaciones y las medidas: ${terminado.texto}`);
  assert.ok(ultimaPreparada < primerHito, 'Ninguna construcción se prepara mientras se mide otra');
  const fases = lineasCon(terminado.texto, 'PREPARANDO').map((linea) => JSON.parse(linea));
  assert.deepEqual(fases.at(-1), { a: 'preparación a', b: 'preparación b' }, 'Cada documento lleva solo su fase');
  for (const nombre of ['a', 'b']) {
    assert.equal(documentoDe(salida, nombre).medida?.estado, ESTADO.completa, `La medida de ${nombre} consta completa`);
  }
  assert.ok(existsSync(join(salida, 'presupuesto-comparacion.md')), 'Consta la comparación');
  assert.equal(vivo(hijo.pid), false);
});

test('los JSON y los resúmenes, también los parciales, se escriben en un temporal y se renombran', async (prueba) => {
  const { hijo, fin, salida } = lanzar('normal', prueba, { entorno: { PRESUPUESTO_DOBLE_ESCRITURAS: '1' } });
  const terminado = await fin;
  assert.equal(terminado.codigo, 0, `Sale con 0: ${terminado.errores}`);
  const finales = readdirSync(salida)
    .filter((archivo) => /^presupuesto-.+\.(?:json|md)$/u.test(archivo))
    .map((archivo) => join(salida, archivo));
  assert.ok(finales.length >= 2, 'Constan el JSON y el resumen');
  const escritos = lineasCon(terminado.texto, 'ESCRITO').map((linea) => JSON.parse(linea));
  const renombrados = lineasCon(terminado.texto, 'RENOMBRADO').map((linea) => JSON.parse(linea));
  assert.deepEqual(
    escritos.filter((ruta) => finales.includes(ruta)),
    [],
    'Nunca se escribe directamente sobre un archivo final',
  );
  for (const final of finales) {
    const hacia = renombrados.filter(([, a]) => a === final);
    assert.ok(hacia.length >= 2, `${final}: se escribe varias veces (los parciales), siempre renombrando`);
    for (const [de] of hacia) {
      assert.equal(dirname(de), salida, 'El temporal está en la misma carpeta que el archivo final');
      assert.ok(escritos.includes(de), 'Lo renombrado es el temporal escrito');
    }
  }
  assert.deepEqual(
    readdirSync(salida).filter((archivo) => !/^presupuesto-.+\.(?:json|md)$/u.test(archivo)),
    [],
    'No queda ningún temporal',
  );
  assert.equal(vivo(hijo.pid), false);
});
