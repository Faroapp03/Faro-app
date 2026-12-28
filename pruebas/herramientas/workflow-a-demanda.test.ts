import assert from 'node:assert/strict';
import { type SpawnSyncReturns, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { parseDocument } from 'yaml';

const ARCHIVO = new URL('../../.github/workflows/actualizar.yml', import.meta.url);
const PYTHON = fileURLToPath(new URL('../../.venv/bin/python', import.meta.url));
const RESERVA = 'Pedir la reserva a demanda';
const ORDEN_RESERVA = '/usr/bin/python3 -I plataforma_datos/orquestacion/reserva_a_demanda.py';
const GRUPO_MANUAL = 'faro-actualizar-manual';
const SOLICITUD_SERVIDOR = '12345678-1234-4234-8234-123456789abc';
const SOLICITUD_DEMANDA = '22222222-2222-4222-8222-222222222222';
const PLAZO_MS = 10_000;
const SIN_OIDC = { ACTIONS_ID_TOKEN_REQUEST_URL: '', ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' };

function objeto(entrada: unknown): Record<string, unknown> {
  assert.ok(entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada));
  return entrada as Record<string, unknown>;
}
function texto(entrada: unknown): string {
  assert.equal(typeof entrada, 'string');
  return entrada as string;
}
function workflow() {
  const documento = parseDocument(readFileSync(ARCHIVO, 'utf8'), { uniqueKeys: true });
  assert.deepEqual(documento.errors, []);
  const raiz = objeto(documento.toJS());
  const jobs = objeto(raiz.jobs);
  const candidato = objeto(jobs.candidato);
  const activacion = objeto(jobs.activacion);
  assert.ok(Array.isArray(candidato.steps) && Array.isArray(activacion.steps));
  const construccion = candidato.steps.map(objeto);
  const publicacion = activacion.steps.map(objeto);
  return { raiz, candidato, activacion, construccion, publicacion, pasos: [...construccion, ...publicacion] };
}
function porNombre(pasos: Array<Record<string, unknown>>, nombre: string): Record<string, unknown> {
  const encontrado = pasos.find((p) => p.name === nombre);
  assert.ok(encontrado, nombre);
  return encontrado;
}
function envDelPaso(p: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(Object.entries(objeto(p.env ?? {})).map(([k, v]) => [k, texto(v)]));
}
function evaluar(valor: unknown, contexto: Record<string, unknown>): unknown {
  const expresion = /^\$\{\{\s*([\s\S]+?)\s*\}\}$/.exec(texto(valor))?.[1];
  assert.ok(expresion, String(valor));
  const format = (plantilla: string, ...valores: unknown[]) =>
    plantilla.replace(/\{(\d+)\}/g, (_, i: string) => String(valores[Number(i)]));
  return runInNewContext(expresion, { ...contexto, format });
}
function bash(guion: string, env: NodeJS.ProcessEnv) {
  return spawnSync('/bin/bash', ['--noprofile', '--norc', '-euo', 'pipefail', '-c', guion], {
    env,
    encoding: 'utf8',
    timeout: PLAZO_MS,
  });
}
function carpeta(t: { after: (f: () => void) => void }, nombre: string): string {
  const ruta = mkdtempSync(join(realpathSync(tmpdir()), `${nombre} `));
  t.after(() => rmSync(ruta, { recursive: true, force: true }));
  return ruta;
}

const SERVIDOR = { a_demanda: false, ensayo: 'ninguno', solicitud_id: SOLICITUD_SERVIDOR, revision_reserva: '7' };
const DEMANDA = { a_demanda: true, ensayo: 'ninguno', solicitud_id: '', revision_reserva: '' };

test('un run a demanda se pide con una entrada booleana, apagada por defecto, y con las acciones ligeras', () => {
  const inputs = objeto(objeto(objeto(workflow().raiz.on).workflow_dispatch).inputs);
  assert.deepEqual(objeto(inputs.a_demanda), {
    description: texto(objeto(inputs.a_demanda).description),
    type: 'boolean',
    default: false,
  });
  const acciones = objeto(inputs.accion).options;
  assert.ok(Array.isArray(acciones));
  for (const accion of ['actualizar-datos', 'actualizar-cursos', 'comprobar-vencidas']) {
    assert.ok(acciones.includes(accion), accion);
  }
});

test('los dos jobs validan el mismo conjunto de entradas públicas sin token OIDC', () => {
  const { construccion, publicacion } = workflow();
  const inicio = construccion[0];
  assert.ok(inicio);
  assert.deepEqual(publicacion[0], inicio);
  assert.deepEqual(envDelPaso(inicio), {
    ENTRADA_A_DEMANDA: `\${{ inputs.a_demanda }}`,
    ENTRADA_ACCION: `\${{ inputs.accion }}`,
    ENTRADA_ENSAYO: `\${{ inputs.ensayo }}`,
    ENTRADA_REANUDAR: `\${{ inputs.reanudar_entradas }}`,
    ...SIN_OIDC,
  });
});

test('la entrada a demanda incompatible se rechaza sin publicar la reserva', (t) => {
  const inicio = workflow().construccion[0];
  assert.ok(inicio);
  const runner = carpeta(t, 'primer paso');
  const marcador = join(runner, 'inyectado');
  const hostil = `$(touch '${marcador}')`;
  const casos = [
    [{ ...SERVIDOR }, 0],
    [{ ...SERVIDOR, ensayo: 'simular', solicitud_id: hostil }, 0],
    [{ ...DEMANDA }, 0],
    [{ ...DEMANDA, ensayo: '' }, 0],
    [{ ...DEMANDA, ensayo: 'preparar' }, 1],
    [{ ...DEMANDA, ensayo: 'simular' }, 1],
    [{ ...DEMANDA, solicitud_id: hostil }, 1],
    [{ ...DEMANDA, revision_reserva: '7' }, 1],
  ] as const;
  for (const [entradas, salida] of casos) {
    rmSync(join(runner, 'inicio-del-job'), { force: true });
    const evento = join(runner, 'evento.json');
    writeFileSync(evento, JSON.stringify({ inputs: entradas }));
    const r = bash(texto(inicio.run), {
      PATH: '/usr/bin:/bin',
      RUNNER_TEMP: runner,
      GITHUB_EVENT_PATH: evento,
      ENTRADA_A_DEMANDA: String(entradas.a_demanda),
      ENTRADA_REANUDAR: 'false',
      ENTRADA_ENSAYO: entradas.ensayo,
    });
    assert.equal(r.status, salida, JSON.stringify(entradas));
    assert.equal(r.stdout.startsWith('::error title=Faro · entradas::'), salida === 1);
    assert.doesNotMatch(r.stdout + r.stderr, /12345678|inyectado/);
    assert.ok(existsSync(join(runner, 'inicio-del-job')));
  }
  assert.equal(existsSync(marcador), false);
});

test('una entrada ilegible falla de forma cerrada y se respeta la prioridad de la reanudación', (t) => {
  const inicio = workflow().construccion[0];
  assert.ok(inicio);
  const runner = carpeta(t, 'evento privado');
  for (const contenido of ['no es JSON', '{}', '{"inputs": []}']) {
    const evento = join(runner, 'evento-invalido.json');
    writeFileSync(evento, contenido);
    const r = bash(texto(inicio.run), {
      PATH: '/usr/bin:/bin',
      RUNNER_TEMP: runner,
      GITHUB_EVENT_PATH: evento,
      ENTRADA_A_DEMANDA: 'true',
      ENTRADA_REANUDAR: 'false',
      ENTRADA_ENSAYO: 'ninguno',
    });
    assert.equal(r.status, 1);
    assert.doesNotMatch(r.stdout + r.stderr, /Traceback|no es JSON/);
  }
  const prioridad = bash(texto(inicio.run), {
    PATH: '/usr/bin:/bin',
    RUNNER_TEMP: runner,
    GITHUB_JOB: 'candidato',
    ENTRADA_A_DEMANDA: 'true',
    ENTRADA_ACCION: 'actualizar-cursos',
    ENTRADA_REANUDAR: 'true',
    ENTRADA_ENSAYO: 'simular',
  });
  assert.equal(prioridad.status, 1);
  assert.match(prioridad.stdout, /Para reanudar las entradas/);
});

test('la reserva se pide antes de preparar las herramientas, solo a demanda y con Python aislado', () => {
  const { candidato, construccion, publicacion } = workflow();
  const indice = construccion.findIndex((p) => p.name === RESERVA);
  assert.equal(construccion[indice - 1]?.name, 'Recuperar el commit del evento');
  assert.equal(construccion[indice + 1]?.id, 'herramientas');
  assert.ok(publicacion.every((p) => p.name !== RESERVA));
  const reserva = porNombre(construccion, RESERVA);
  assert.equal(reserva.id, 'reserva');
  assert.equal(reserva.run, ORDEN_RESERVA);
  assert.equal(reserva['timeout-minutes'], 1);
  assert.deepEqual(envDelPaso(reserva), {
    FARO_ACCION: `\${{ inputs.accion }}`,
    FARO_ACTUALIZACION_ORIGEN: `\${{ vars.FARO_ACTUALIZACION_ORIGEN }}`,
  });
  for (const [inputs, corre] of [
    [SERVIDOR, false],
    [DEMANDA, true],
  ] as const) {
    assert.equal(evaluar(reserva.if, { inputs }), corre);
  }
  assert.deepEqual(candidato.outputs, {
    causa_disco: `\${{ steps.cierre.outputs.disco }}`,
    resultado_ciclo: `\${{ steps.ciclo.outputs.resultado_ciclo }}`,
    estado_diagnostico: `\${{ steps.ciclo.outputs.diagnostico_local == 'omitido-sin-generacion-verificable' && 'omitido-sin-generacion-verificable' || (steps.ciclo.outputs.diagnostico_local == 'disponible' && (steps.diagnostico.outcome == 'success' && 'terminado' || 'interrumpido') || '') }}`,
  });
});

test('el rechazo sin generación verificable avisa sin ejecutar ni archivar el diagnóstico', (t) => {
  const { candidato, construccion } = workflow();
  const diagnostico = porNombre(construccion, 'Diagnosticar el rechazo con las entradas locales');
  const archivo = porNombre(construccion, 'Archivar el diagnóstico privado');
  assert.match(texto(archivo.if), /diagnostico_local == 'disponible'/);
  const trabajo = carpeta(t, 'integridad');
  const resumen = join(trabajo, 'resumen');
  const r = bash(texto(diagnostico.run), {
    ...process.env,
    RUNNER_TEMP: trabajo,
    GITHUB_STEP_SUMMARY: resumen,
    DIAGNOSTICO_LOCAL: 'omitido-sin-generacion-verificable',
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Diagnóstico omitido/);
  const totales = JSON.parse(readFileSync(resumen, 'utf8'));
  assert.equal(totales.sinGeneracionVerificable, 1);
  assert.equal(totales.integridad, 0);
  assert.equal(totales.omitidos, 1);
  assert.equal(totales.diagnosticos, 0);
  assert.equal(totales.terminados, 0);
  const salida = objeto(candidato.outputs).estado_diagnostico;
  for (const [estado, resultado, esperado] of [
    ['omitido-sin-generacion-verificable', 'success', 'omitido-sin-generacion-verificable'],
    ['disponible', 'success', 'terminado'],
    ['disponible', 'cancelled', 'interrumpido'],
    ['', 'skipped', ''],
  ]) {
    assert.equal(
      evaluar(salida, {
        steps: { ciclo: { outputs: { diagnostico_local: estado } }, diagnostico: { outcome: resultado } },
      }),
      esperado,
    );
  }
});

test('la construcción y la activación reciben solo la bandera de demanda', () => {
  const { construccion, publicacion } = workflow();
  const construir = envDelPaso(porNombre(construccion, 'Construir y conservar el candidato'));
  const activar = envDelPaso(porNombre(publicacion, 'Activar o recuperar el candidato conservado'));
  for (const env of [construir, activar]) {
    assert.equal(env.FARO_A_DEMANDA, `\${{ inputs.a_demanda && 'true' || 'false' }}`);
    assert.equal(env.FARO_ACCION, `\${{ inputs.accion }}`);
    assert.ok(!('FARO_SOLICITUD_ID' in env));
    assert.ok(!('FARO_REVISION_RESERVA' in env));
  }
  const orden = texto(porNombre(publicacion, 'Activar o recuperar el candidato conservado').run);
  assert.equal(orden.split('reserva_privada_del_run(os.environ)').length - 1, 1);
  assert.ok(orden.indexOf('reserva_privada_del_run(os.environ)') < orden.indexOf('resultado_del_run(os.environ)'));
  assert.ok(!orden.includes(`\${{`));
});

const SONDA_CONSULTA = `import json, os, subprocess, sys, types
falso = types.ModuleType('plataforma_datos.orquestacion.reserva_a_demanda')
class ReservaNoConcedida(Exception):
    pass
consultas = []
def reserva_privada_del_run(entorno):
    consultas.append(entorno['FARO_ACTUALIZACION_ORIGEN'])
    if os.environ['CONSULTA'] == 'rechazada':
        raise ReservaNoConcedida('valor-privado-de-prueba')
    if entorno['FARO_A_DEMANDA'] == 'true':
        return ('${SOLICITUD_DEMANDA}', '9')
    return ('${SOLICITUD_SERVIDOR}', '7')
falso.ReservaNoConcedida = ReservaNoConcedida
falso.reserva_privada_del_run = reserva_privada_del_run
sys.modules[falso.__name__] = falso
def resultado_del_run(entorno):
    assert len(consultas) == 1
    assert (entorno['FARO_SOLICITUD_ID'], entorno['FARO_REVISION_RESERVA']) == ('${SOLICITUD_DEMANDA}', '9')
    estado = entorno['RECIBO_FICTICIO']
    if estado == 'ausente':
        raise ValueError('valor-privado-de-prueba')
    return estado
recuperacion = types.ModuleType('plataforma_datos.orquestacion.resultado_del_candidato')
recuperacion.resultado_del_run = resultado_del_run
sys.modules[recuperacion.__name__] = recuperacion
def ejecutar(args, **opciones):
    print(json.dumps([os.environ['FARO_SOLICITUD_ID'], os.environ['FARO_REVISION_RESERVA'], len(consultas)], separators=(',', ':')))
    return types.SimpleNamespace(returncode=0)
subprocess.run = ejecutar
`;

test('la activación recupera una sola vez la reserva privada y oculta los errores', (t) => {
  const activar = porNombre(workflow().publicacion, 'Activar o recuperar el candidato conservado');
  const codigo = texto(activar.run).split("<<'PY'\n")[1]?.split('\nPY')[0];
  assert.ok(codigo);
  const raiz = carpeta(t, 'consulta de la activacion');
  const casos = [
    ['true', 'concedida', 0, `${JSON.stringify([SOLICITUD_DEMANDA, '9', 1])}\n`],
    ['false', 'concedida', 0, `${JSON.stringify([SOLICITUD_SERVIDOR, '7', 1])}\n`],
    ['true', 'rechazada', 1, ''],
  ] as const;
  for (const [demanda, consulta, salida, esperado] of casos) {
    const r: SpawnSyncReturns<string> = spawnSync(PYTHON, ['-c', SONDA_CONSULTA + codigo], {
      env: {
        PATH: '/usr/bin:/bin',
        HOME: raiz,
        RUNNER_TEMP: raiz,
        GITHUB_WORKSPACE: raiz,
        GITHUB_RUN_ATTEMPT: '2',
        FARO_ORIGEN_PUBLICO: 'https://web.example',
        FARO_ACTUALIZACION_ORIGEN: 'https://servidor.example',
        FARO_CLOUDFLARE_CONFIGURACION_JSON: '{}',
        FARO_CLOUDFLARE_CURSOS_CONFIGURACION_JSON: '{}',
        FARO_A_DEMANDA: demanda,
        CONSULTA: consulta,
        FARO_RESULTADO_DEL_CANDIDATO: 'validado',
      },
      encoding: 'utf8',
      timeout: PLAZO_MS,
    });
    assert.equal(r.status, salida, r.stderr);
    assert.equal(r.stdout, esperado);
    assert.doesNotMatch(r.stderr, /valor-privado-de-prueba/);
  }
});

test('una salida de estado suprimida se recupera del recibo antes de usar las credenciales de despliegue', (t) => {
  const activar = porNombre(workflow().publicacion, 'Activar o recuperar el candidato conservado');
  const codigo = texto(activar.run).split("<<'PY'\n")[1]?.split('\nPY')[0];
  assert.ok(codigo);
  const casos = [
    ['validado', 0, true, '✓'],
    ['sin-pendientes', 0, true, '✓'],
    ['rechazado', 0, false, '✗'],
    ['ausente', 1, false, ''],
  ] as const;
  for (const [resultado, estado, despliegue, marca] of casos) {
    const raiz = carpeta(t, `salida omitida ${resultado}`);
    const archivo = join(raiz, 'salidas');
    const r: SpawnSyncReturns<string> = spawnSync(PYTHON, ['-c', SONDA_CONSULTA + codigo], {
      env: {
        PATH: '/usr/bin:/bin',
        HOME: raiz,
        RUNNER_TEMP: raiz,
        GITHUB_WORKSPACE: raiz,
        GITHUB_OUTPUT: archivo,
        GITHUB_RUN_ATTEMPT: '1',
        FARO_ORIGEN_PUBLICO: 'https://web.example',
        FARO_ACTUALIZACION_ORIGEN: 'https://servidor.example',
        FARO_CLOUDFLARE_CONFIGURACION_JSON: '{}',
        FARO_CLOUDFLARE_CURSOS_CONFIGURACION_JSON: '{}',
        FARO_A_DEMANDA: 'true',
        FARO_RESULTADO_DEL_CANDIDATO: '',
        CONSULTA: 'concedida',
        RECIBO_FICTICIO: resultado,
      },
      encoding: 'utf8',
      timeout: PLAZO_MS,
    });
    assert.equal(r.status, estado, r.stderr);
    assert.equal(existsSync(join(raiz, 'trabajos')), despliegue);
    assert.equal(existsSync(archivo) ? readFileSync(archivo, 'utf8') : '', marca ? `recibo_confirmado=${marca}\n` : '');
    if (despliegue) {
      assert.equal(r.stdout, `${JSON.stringify([SOLICITUD_DEMANDA, '9', 1])}\n`);
    } else {
      assert.doesNotMatch(r.stdout + r.stderr, /valor-privado|444|22222222/);
    }
  }
});

test('los runs a demanda y los ensayos comparten un grupo; los del servidor van cada uno en el suyo', () => {
  const concurrencia = objeto(workflow().raiz.concurrency);
  assert.equal(concurrencia['cancel-in-progress'], false);
  const grupo = (inputs: Record<string, unknown>, runId: string) =>
    evaluar(concurrencia.group, { inputs, github: { run_id: runId }, vars: {} });
  assert.equal(grupo(DEMANDA, '1'), GRUPO_MANUAL);
  assert.equal(grupo({ ...SERVIDOR, ensayo: 'preparar' }, '2'), GRUPO_MANUAL);
  assert.equal(grupo({ ...SERVIDOR, ensayo: 'simular' }, '3'), GRUPO_MANUAL);
  assert.equal(grupo(SERVIDOR, '4'), 'faro-actualizar-4');
  assert.notEqual(grupo(SERVIDOR, '5'), grupo(SERVIDOR, '6'));
  assert.equal(grupo({ ...SERVIDOR, ensayo: '' }, '7'), 'faro-actualizar-7');
});

test('el almacén acotado serializa todas las escrituras y las lecturas de un ciclo', () => {
  const exclusividad = objeto(workflow().raiz.concurrency);
  assert.equal(exclusividad['cancel-in-progress'], false);
  for (const [run_id, inputs] of [
    SERVIDOR,
    DEMANDA,
    { ...SERVIDOR, ensayo: 'simular' },
    { ...SERVIDOR, ensayo: 'preparar' },
  ].entries()) {
    const vars = { FARO_ALMACEN_ACOTADO: 'si' };
    assert.equal(
      evaluar(exclusividad.group, { inputs, github: { run_id: String(run_id + 1) }, vars }),
      'faro-almacen-acotado',
    );
  }
});

test('el workflow no usa acciones ni pide permisos nuevos y ninguna orden contiene una expresión', () => {
  const { raiz, candidato, activacion, pasos } = workflow();
  assert.doesNotMatch(readFileSync(ARCHIVO, 'utf8'), /^\s*(?:-\s*)?uses\s*:/m);
  assert.deepEqual(raiz.permissions, {});
  for (const job of [candidato, activacion]) {
    assert.deepEqual(job.permissions, { contents: 'read', 'id-token': 'write' });
  }
  for (const job of [candidato, activacion]) {
    assert.ok(!('solicitud_id' in objeto(job.outputs ?? {})));
    assert.ok(!('revision_reserva' in objeto(job.outputs ?? {})));
  }
  for (const p of pasos) {
    assert.doesNotMatch(texto(p.run), /\$\{\{/, texto(p.name));
    for (const [clave, valor] of Object.entries(envDelPaso(p))) {
      assert.doesNotMatch(clave + valor, /solicitud_id|revision_reserva/i);
    }
  }
});

test('la identidad OIDC solo llega a la reserva, el ensayo, la construcción y la activación', () => {
  const { construccion, publicacion } = workflow();
  const conIdentidad = (lista: Array<Record<string, unknown>>) =>
    lista
      .filter((p) => {
        const env = envDelPaso(p);
        return env.ACTIONS_ID_TOKEN_REQUEST_URL !== '' || env.ACTIONS_ID_TOKEN_REQUEST_TOKEN !== '';
      })
      .map((p) => p.name);
  assert.deepEqual(conIdentidad(construccion), [
    RESERVA,
    'Ensayar con la base de producción en una copia aislada',
    'Construir y conservar el candidato',
  ]);
  assert.deepEqual(conIdentidad(publicacion), ['Activar o recuperar el candidato conservado']);
  const reserva = envDelPaso(porNombre(construccion, RESERVA));
  assert.ok(!Object.values(reserva).some((v) => v.includes('secrets.')));
});
