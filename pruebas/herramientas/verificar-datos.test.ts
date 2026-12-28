import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ejecutarPaso } from '../../scripts/ejecucion-del-paso.ts';
import { esFotoDelPaquete, FIXTURE_FECHADO } from '../../scripts/fotos-del-paquete.ts';
import {
  archivoDelModulo,
  LISTA_MEDIDA,
  type ListaMedida,
  modulosDePruebasPython,
  presupuestoEnCalidad,
} from '../../scripts/medir-pruebas-de-datos.ts';
import { listarPruebas, listarPruebasNavegador } from '../../scripts/verificar.ts';
import {
  abreUnNavegador,
  cierreDeLaPrueba,
  exigirPythonSinOmisiones,
  HUMO_DE_DATOS,
  leeLosDatosDelPaquete,
  pasoDePython,
  pasoPruebasPythonDeDatos,
  pasosDeDatos,
  pruebasNodeDeDatos,
  pruebasPythonDeDatos,
} from '../../scripts/verificar-datos.ts';
import { REFERENCIA } from '../../web/scripts/catalogo-cursos/referencia.js';
import { exigirElPaqueteDeLaFoto } from '../ayudas/foto-del-paquete.ts';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const INTEGRIDAD = 'pruebas/paquetes/paquete-integridad.test.ts';

test('la comprobación de los datos ejecuta los controles que leen datos/ y web/datos/', () => {
  const programas = pasosDeDatos().map(({ argumentos }) => argumentos[0]);
  assert.deepEqual(programas, [
    'herramientas/vectores-movil/empaquetar.ts',
    'herramientas/clasificador-movil/empaquetar.ts',
    'herramientas/web/informe-ejemplo.ts',
    'herramientas/web/datos-globales.ts',
    'herramientas/web/lecturas.ts',
    'herramientas/cloudflare/comprobar-construccion.ts',
  ]);
});

test('la comprobación de los datos elige las pruebas que abren el paquete real, sin navegadores', () => {
  const node = pruebasNodeDeDatos(RAIZ).map((archivo) => relative(RAIZ, archivo).split(sep).join('/'));
  for (const protectora of [
    INTEGRIDAD,
    'pruebas/paquetes/paquete-del-worker.test.ts',
    'pruebas/cloudflare/cloudflare-cursos.test.ts',
    'pruebas/informe/informe-breve.test.ts',
    'pruebas/web-copia/version-catalogo.test.ts',
    'motores/cursos/pruebas/catalogo-de-cursos.test.ts',
    'motores/ocupaciones/pruebas/recorrido-preguntas.test.ts',
  ]) {
    assert.ok(node.includes(protectora), `Falta ${protectora}`);
  }
  const navegador = new Set(listarPruebasNavegador(RAIZ));
  assert.deepEqual(
    pruebasNodeDeDatos(RAIZ).filter((archivo) => navegador.has(archivo)),
    [],
  );
  assert.ok(!node.includes('pruebas/web-publicacion/barrera-descarga.test.ts'));
  const python = pruebasPythonDeDatos(RAIZ);
  for (const protectora of [
    'plataforma_datos.cursos.pruebas.test_contrato_clasificacion',
    'plataforma_datos.orquestacion.pruebas.test_catalogo_de_datos',
    'plataforma_datos.biblioteca.pruebas.test_lecturas',
  ]) {
    assert.ok(python.includes(protectora), `Falta ${protectora}`);
  }
});

test('Calidad conserva las seis pruebas de presupuesto y el ciclo diario comprueba el paquete sin ellas', () => {
  const calidad = new Set(listarPruebas(RAIZ));
  const ciclo = new Set(pruebasNodeDeDatos(RAIZ));
  const medida = JSON.parse(readFileSync(join(RAIZ, LISTA_MEDIDA), 'utf8')) as ListaMedida;
  for (const nombre of ['cifras', 'limpieza', 'plazo', 'proceso', 'servidor-cortes', 'worker-oficial']) {
    const ruta = `pruebas/navegadores/presupuesto-${nombre}.test.mjs`;
    const archivo = join(RAIZ, ruta);
    assert.ok(calidad.has(archivo), ruta);
    assert.ok(presupuestoEnCalidad(RAIZ, archivo), ruta);
    assert.ok(!leeLosDatosDelPaquete(RAIZ, archivo), ruta);
    assert.ok(!medida.node.includes(ruta), ruta);
    assert.ok(!ciclo.has(archivo), ruta);
  }
  assert.ok(!presupuestoEnCalidad(RAIZ, join(RAIZ, 'pruebas/navegadores/presupuesto-nuevo.test.mjs')));
});

const CONTRATO_PYTHON = 'plataforma_datos.cursos.pruebas.test_contrato_clasificacion';
const COPIAR = Symbol('copiar');
type Cambio = string | null | typeof COPIAR;

function materializar(copia: string, carpeta: string): void {
  if (carpeta === '.') {
    return;
  }
  materializar(copia, dirname(carpeta));
  const destino = join(copia, carpeta);
  const actual = lstatSync(destino, { throwIfNoEntry: false });
  if (actual?.isDirectory() && !actual.isSymbolicLink()) {
    return;
  }
  if (actual) {
    unlinkSync(destino);
  }
  mkdirSync(destino);
  for (const nombre of readdirSync(join(RAIZ, carpeta))) {
    symlinkSync(join(RAIZ, carpeta, nombre), join(destino, nombre));
  }
}

function conUnaCopia(cambios: Readonly<Record<string, Cambio>>, uso: (copia: string) => number | null): number | null {
  const copia = mkdtempSync(join(tmpdir(), 'faro-datos-corrompidos-'));
  try {
    for (const nombre of readdirSync(RAIZ)) {
      symlinkSync(join(RAIZ, nombre), join(copia, nombre));
    }
    for (const [ruta, cambio] of Object.entries(cambios)) {
      materializar(copia, dirname(ruta));
      assert.ok(realpathSync(join(copia, dirname(ruta))).startsWith(realpathSync(copia)), `${ruta} no es de la copia`);
      rmSync(join(copia, ruta), { force: true });
      if (cambio === COPIAR) {
        copyFileSync(join(RAIZ, ruta), join(copia, ruta));
      } else if (cambio !== null) {
        writeFileSync(join(copia, ruta), cambio);
      }
    }
    return uso(copia);
  } finally {
    rmSync(copia, { recursive: true, force: true });
  }
}

function integridad(cambios: Readonly<Record<string, Cambio>>): number | null {
  const { NODE_TEST_CONTEXT: _contexto, ...entorno } = process.env;
  return conUnaCopia({ [INTEGRIDAD]: COPIAR, ...cambios }, (copia) => {
    return spawnSync(process.execPath, ['--test', join(copia, INTEGRIDAD)], { cwd: copia, env: entorno }).status;
  });
}

function contratoDelCatalogo(cambios: Readonly<Record<string, Cambio>>): number | null {
  const prueba = `${CONTRATO_PYTHON.split('.').join('/')}.py`;
  const entorno = { ...process.env, PYTHONPATH: join(RAIZ, 'scripts/sin_red'), FARO_PRUEBAS_SIN_RED: '1' };
  return conUnaCopia({ [prueba]: COPIAR, ...cambios }, (copia) => {
    const python = join(RAIZ, '.venv/bin/python');
    return spawnSync(python, ['-B', '-m', 'unittest', CONTRATO_PYTHON], { cwd: copia, env: entorno }).status;
  });
}

function catalogoDeCursos(): { ruta: string; entrega: { ofertas: Record<string, unknown>[] } } {
  const carpeta = 'web/datos/catalogo-cursos';
  const [nombre] = readdirSync(join(RAIZ, carpeta)).filter((archivo) => archivo.endsWith('.json'));
  assert.ok(nombre, 'Hay un catálogo de Cursos publicado');
  const ruta = `${carpeta}/${nombre}`;
  return { ruta, entrega: JSON.parse(readFileSync(join(RAIZ, ruta), 'utf8')) };
}

test('un archivo de datos/ con un campo de más o que falta detiene la comprobación de integridad del paquete', () => {
  assert.ok(pruebasNodeDeDatos(RAIZ).includes(join(RAIZ, INTEGRIDAD)));
  assert.equal(integridad({}), 0, 'Sin cambios, la copia pasa: lo que falle después lo causa el dato alterado');
  const nombres = JSON.parse(readFileSync(join(RAIZ, 'datos/nombres.json'), 'utf8')) as Record<string, unknown>;
  assert.notEqual(
    integridad({ 'datos/nombres.json': JSON.stringify({ ...nombres, campoDeMas: true }) }),
    0,
    `Una huella que no coincide la detiene ${INTEGRIDAD}`,
  );
  assert.notEqual(
    integridad({ 'datos/oit.json': null }),
    0,
    `Un archivo del paquete que falta lo detiene ${INTEGRIDAD}`,
  );
});

test('un curso sin identificador o con un valor fuera de vocabulario detiene el contrato del catálogo de Cursos', () => {
  assert.ok(pruebasPythonDeDatos(RAIZ).includes(CONTRATO_PYTHON));
  const { ruta, entrega } = catalogoDeCursos();
  assert.equal(
    contratoDelCatalogo({}),
    0,
    'Sin cambios, la copia pasa: lo que falle después lo causa el dato alterado',
  );
  const [primera, ...resto] = entrega.ofertas;
  assert.ok(primera);
  const { id: _id, ...unidadSinId } = primera.unidad as Record<string, unknown>;
  const sinIdentificador = { ...entrega, ofertas: [{ ...primera, unidad: unidadSinId }, ...resto] };
  assert.notEqual(
    contratoDelCatalogo({ [ruta]: JSON.stringify(sinIdentificador) }),
    0,
    `Un curso sin identificador lo detiene ${CONTRATO_PYTHON} (contrato_entrega_catalogo.validar_publico)`,
  );
  const fueraDeVocabulario = { ...entrega, ofertas: [{ ...primera, tipo_unidad: 'inventado' }, ...resto] };
  assert.notEqual(
    contratoDelCatalogo({ [ruta]: JSON.stringify(fueraDeVocabulario) }),
    0,
    `Un tipo de unidad fuera de su vocabulario lo detiene ${CONTRATO_PYTHON} (contrato_entrega_catalogo.validar_publico)`,
  );
});

test('las pruebas Python de los datos corren sin el reloj del ensayo, como en producción', () => {
  const paso = pasoPruebasPythonDeDatos('/raiz', ['plataforma_datos.orquestacion.pruebas.test_actualizar']);
  assert.deepEqual([...(paso.excluir ?? [])].sort(), ['FARO_HOY', 'FARO_INSTANTE', 'FARO_TRAMOS_DE_COMPOSICION']);
  assert.deepEqual(paso.entorno, { PYTHONPATH: '/raiz/scripts/sin_red', FARO_PRUEBAS_SIN_RED: '1' });
  assert.deepEqual(paso.argumentos, ['-m', 'unittest', 'plataforma_datos.orquestacion.pruebas.test_actualizar']);
});

const PLAZO_DEL_HIJO_MS = 30_000;

test('las pruebas Python de los datos no reciben la carpeta de los tramos de la composición', async () => {
  const variable = 'FARO_TRAMOS_DE_COMPOSICION';
  const anterior = process.env[variable];
  process.env[variable] = '/carpeta-real-del-supervisor';
  try {
    const imprimir = `process.stdout.write(JSON.stringify(process.env.${variable} ?? null))`;
    for (const paso of [
      pasoPruebasPythonDeDatos(RAIZ, []),
      pasoDePython(RAIZ, { modulos: [], segundos: 1 }, 1, tmpdir()),
    ]) {
      assert.ok(paso.excluir?.includes(variable), paso.nombre);
      const salida = await ejecutarPaso(
        { ...paso, comando: process.execPath, argumentos: ['-e', imprimir] },
        RAIZ,
        PLAZO_DEL_HIJO_MS,
      );
      assert.equal(salida, 'null', paso.nombre);
    }
  } finally {
    if (anterior === undefined) {
      delete process.env[variable];
    } else {
      process.env[variable] = anterior;
    }
  }
});

test('cada proceso de las pruebas Python corre sin el reloj del ensayo y con su temporal propio', () => {
  const modulos = ['plataforma_datos.orquestacion.pruebas.test_actualizar'];
  const paso = pasoDePython('/raiz', { modulos, segundos: 1 }, 2, '/tmp/proceso-2');
  assert.deepEqual([...(paso.excluir ?? [])].sort(), ['FARO_HOY', 'FARO_INSTANTE', 'FARO_TRAMOS_DE_COMPOSICION']);
  assert.deepEqual(paso.entorno, {
    PYTHONPATH: '/raiz/scripts/sin_red',
    FARO_PRUEBAS_SIN_RED: '1',
    TMPDIR: '/tmp/proceso-2',
    TEMP: '/tmp/proceso-2',
    TMP: '/tmp/proceso-2',
  });
  assert.deepEqual(paso.argumentos, ['-m', 'unittest', ...modulos]);
  assert.equal(paso.nombre, 'Pruebas Python de los datos, proceso 2');
});

test('las pruebas Python de los datos no pasan por buenas si omiten casos o no ejecutan ninguno', () => {
  exigirPythonSinOmisiones(
    '...\n----------------------------------------------------------------------\nRan 74 tests in 8.498s\n\nOK\n',
  );
  for (const salida of [
    'Ran 74 tests in 8.498s\n\nOK (skipped=3)\n',
    'Ran 0 tests in 0.000s\n\nOK\n',
    'Ran 74 tests in 8.498s\n\nFAILED (failures=1)\n',
  ]) {
    assert.throws(() => exigirPythonSinOmisiones(salida), /no se ejecutaron todas/);
  }
});

test('toda prueba que la medición vio leer el paquete está en lo que ejecuta el ciclo', () => {
  assert.ok(
    existsSync(join(RAIZ, LISTA_MEDIDA)),
    `Falta la lista medida ${LISTA_MEDIDA}: con la web local construida (npm run web:preparar), ejecuta ` +
      'npm run verificar:datos -- --medir. Sin ella no se puede afirmar que la selección del ciclo no deja ninguna fuera.',
  );
  const medida = JSON.parse(readFileSync(join(RAIZ, LISTA_MEDIDA), 'utf8')) as ListaMedida;
  const node = new Set(pruebasNodeDeDatos(RAIZ).map((archivo) => relative(RAIZ, archivo).split(sep).join('/')));
  const fueraNode = medida.node.filter((prueba) => !node.has(prueba) && !abreUnNavegador(RAIZ, join(RAIZ, prueba)));
  assert.deepEqual(fueraNode, [], `La selección del ciclo deja fuera pruebas Node que leen el paquete`);
  const python = new Set(pruebasPythonDeDatos(RAIZ));
  const fueraPython = medida.python.filter((modulo) => !python.has(modulo));
  assert.deepEqual(fueraPython, [], `La selección del ciclo deja fuera módulos Python que leen el paquete`);
  const fotos = [
    ...medida.node.filter((prueba) => esFotoDelPaquete(join(RAIZ, prueba))),
    ...medida.python.filter((modulo) => esFotoDelPaquete(archivoDelModulo(RAIZ, modulo))),
  ];
  assert.deepEqual(fotos, [], 'La medición no puede meter una foto del paquete en el ciclo');
});

const FOTOS = [
  'pruebas/formacion/seleccion-formacion-idioma-foto.test.ts',
  'pruebas/formacion/seleccion-formacion-por-confirmar-foto.test.ts',
  'pruebas/herramientas/foto-clasificacion.test.ts',
];

test('una foto del paquete no entra en lo que ejecuta el ciclo, y la batería completa sí la ejecuta', () => {
  const ciclo = new Set(pruebasNodeDeDatos(RAIZ));
  const bateria = new Set(listarPruebas(RAIZ));
  for (const foto of FOTOS) {
    assert.ok(esFotoDelPaquete(join(RAIZ, foto)), `${foto} declara su paquete con su marca`);
    assert.ok(bateria.has(join(RAIZ, foto)), `${foto} sigue en la batería completa`);
    assert.ok(!ciclo.has(join(RAIZ, foto)), `${foto} no entra en el ciclo`);
  }
  assert.deepEqual(
    [...ciclo].filter((archivo) => esFotoDelPaquete(archivo)),
    [],
  );
  for (const invariante of [
    'pruebas/formacion/seleccion-formacion-idioma.test.ts',
    'pruebas/formacion/seleccion-formacion-por-confirmar.test.ts',
    'pruebas/herramientas/foto-clasificacion-invariantes.test.ts',
  ]) {
    assert.ok(ciclo.has(join(RAIZ, invariante)), `Falta ${invariante}`);
  }
});

const FOTOS_PYTHON = ['plataforma_datos.cursos.pruebas.test_clasificacion_paridad_foto'];

test('una foto de Python no entra en lo que ejecuta el ciclo, y la batería completa sí la ejecuta', () => {
  const ciclo = new Set(pruebasPythonDeDatos(RAIZ));
  const bateria = new Set(modulosDePruebasPython(RAIZ));
  for (const foto of FOTOS_PYTHON) {
    assert.ok(esFotoDelPaquete(archivoDelModulo(RAIZ, foto)), `${foto} declara su paquete con su marca`);
    assert.ok(bateria.has(foto), `${foto} sigue en la batería completa`);
    assert.ok(!ciclo.has(foto), `${foto} no entra en el ciclo`);
  }
  assert.deepEqual(
    [...ciclo].filter((modulo) => esFotoDelPaquete(archivoDelModulo(RAIZ, modulo))),
    [],
  );
  assert.ok(ciclo.has('plataforma_datos.cursos.pruebas.test_clasificacion_emision'));
});

test('una foto de Python tampoco entra en el ciclo aunque figure en la lista medida', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'faro-foto-python-'));
  try {
    mkdirSync(join(raiz, 'plataforma_datos/modulo'), { recursive: true });
    mkdirSync(join(raiz, 'scripts'));
    const foto = ['@foto_del_paquete(catalogo="0" * 64, regenerar="la orden")', 'class Casos: ...', ''].join('\n');
    writeFileSync(join(raiz, 'plataforma_datos/modulo/test_foto.py'), foto);
    writeFileSync(join(raiz, 'plataforma_datos/modulo/test_invariante.py'), 'class Casos: ...\n');
    const medidos = ['plataforma_datos.modulo.test_foto', 'plataforma_datos.modulo.test_invariante'];
    writeFileSync(join(raiz, LISTA_MEDIDA), JSON.stringify({ node: [], python: medidos }));
    assert.deepEqual(pruebasPythonDeDatos(raiz), ['plataforma_datos.modulo.test_invariante']);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('ninguna prueba que ejecuta el ciclo compara el paquete con un fixture fechado', () => {
  const conFixtureFechado = pruebasNodeDeDatos(RAIZ).filter(
    (archivo) =>
      leeLosDatosDelPaquete(RAIZ, archivo) &&
      [...cierreDeLaPrueba(RAIZ, archivo).values()].some((codigo) => FIXTURE_FECHADO.test(codigo)),
  );
  assert.deepEqual(
    conFixtureFechado.map((archivo) => relative(RAIZ, archivo).split(sep).join('/')),
    [],
    'Una prueba del ciclo que lee un fixture fechado es una foto: márcala con su paquete o escribe el invariante',
  );
});

const HUELLA_AJENA = '0000000000000000000000000000000000000000000000000000000000000000';

test('una foto contra un paquete que no es el suyo falla diciendo cuál es el suyo y cómo regenerarla', () => {
  const otra = { catalogo: HUELLA_AJENA, regenerar: 'la orden de la foto' };
  assert.throws(
    () => exigirElPaqueteDeLaFoto(otra),
    (error: Error) =>
      error.message.includes(`foto del paquete con el catálogo ${HUELLA_AJENA}`) &&
      error.message.includes(`catálogo ${REFERENCIA.sha256}`) &&
      error.message.includes('regenera la foto: la orden de la foto'),
  );
  const conDatos = { ...otra, catalogo: REFERENCIA.sha256, datos: { 'formacion.json': HUELLA_AJENA } };
  assert.throws(() => exigirElPaqueteDeLaFoto(conDatos), /foto del paquete/);
  exigirElPaqueteDeLaFoto({ catalogo: REFERENCIA.sha256, regenerar: 'la orden de la foto' });
});

test('el ciclo ejecuta el humo de datos en Chromium, que sí abre un navegador', () => {
  assert.ok(abreUnNavegador(RAIZ, join(RAIZ, HUMO_DE_DATOS)));
  assert.ok(!pruebasNodeDeDatos(RAIZ).includes(join(RAIZ, HUMO_DE_DATOS)), 'Va aparte, detrás de FARO_HUMO_CHROMIUM');
});
