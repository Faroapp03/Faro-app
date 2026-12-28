import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { PerfilEntorno } from '../../herramientas/cloudflare/preparar-despliegue.ts';
import type { EjecutorWrangler, OrdenWrangler } from '../../herramientas/cloudflare/versiones.ts';
import { versionDelPaquete } from '../../src/plataforma/paquete-publicado.ts';
import { fuentesConRaizDePrueba, PRECARGA } from '../ayudas/fuentes-con-raiz-de-prueba.ts';

const FIRMAS = await fuentesConRaizDePrueba();
const { ARCHIVOS_RUNTIME, crearActivosRuntime } = await import('../../herramientas/cloudflare/activos-de-runtime.ts');
const { perfilRuntimeDeInstalacion } = await import('../../herramientas/cloudflare/preparar-despliegue.ts');
const { crearEjecutorWrangler, ErrorVersionesCloudflare, ejecutarVersionesCloudflare, respuestaAcotada } = await import(
  '../../herramientas/cloudflare/versiones.ts'
);

const INTENCION = '11111111-1111-4111-8111-111111111111';
const VERSION = '22222222-2222-4222-8222-222222222222';
const ANTERIOR = '33333333-3333-4333-8333-333333333333';
const DEPLOYMENT = '44444444-4444-4444-8444-444444444444';
const REVISION = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const REVISION_AJENA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const ID_CUENTA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const ID_NAMESPACE = 'cccccccccccccccccccccccccccccccc';
const DIRECTORIO_PRIVADO = 0o700;
const PUBLICO = 0o644;
const LLAMADAS_DEPLOY = 3;
const PRIVADO = 0o600;
const PLAZO_MS = 5_000;
const MAX_SALIDA = 16_777_216;
const PLAZO_LECTURA_MS = 30_000;
const PLAZO_MUTACION_MS = 120_000;
const MAX_SALIDA_RESPUESTA = 16_384;
function sha(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function bytes(valor: unknown): Buffer {
  return Buffer.from(JSON.stringify(valor));
}
function contenidos(conCursos: boolean, version: 1 | 2, marca: number) {
  const nombres = version === 2 ? [...ARCHIVOS_RUNTIME, 'nombres.json'] : ['uno.json'];
  const datos = new Map(nombres.map((nombre) => [nombre, bytes(version === 2 ? { nombre, marca } : { uno: 1 })]));
  const manifiesto = bytes(Object.fromEntries([...datos].map(([nombre, dato]) => [nombre, { sha256: sha(dato) }])));
  const paquete = versionDelPaquete(sha(manifiesto));
  const nombre = version === 2 ? 'nombres.json' : 'uno.json';
  const dato = datos.get(nombre);
  assert.ok(dato);
  const archivos = new Map<string, Buffer>([
    [
      'worker/worker.mjs',
      Buffer.from(version === 2 ? 'export default {};' : "import datos from './datos/uno.json'; export default datos;"),
    ],
    [`worker/datos/${nombre}`, dato],
    ['web/index.html', Buffer.from('<!doctype html>')],
    ['web/motor/entrada.js', bytes({ motor: 1 })],
    [`web/paquete/${paquete}/manifiesto.json`, manifiesto],
  ]);
  for (const [ruta, contenido] of datos) {
    archivos.set(`web/paquete/${paquete}/${ruta}`, contenido);
  }
  if (conCursos) {
    archivos.set(
      'worker-cursos/worker.mjs',
      Buffer.from(version === 2 ? 'export default {};' : "import datos from './datos/uno.json'; export default datos;"),
    );
    if (version === 1) {
      archivos.set('worker-cursos/datos/uno.json', dato);
    }
  }
  const dispositivo = {
    formato: 1,
    paquete,
    archivos: Object.fromEntries(
      [...archivos]
        .filter(([p]) => p.startsWith('web/') && p !== 'web/service-worker.js' && !p.startsWith('web/firmas/'))
        .map(([p, b]) => [p.slice('web/'.length), sha(b)]),
    ),
  };
  archivos.set('web/firmas/manifiesto.json', bytes(dispositivo));
  archivos.set('web/firmas/manifiesto.firma.json', FIRMAS.firmar(bytes(dispositivo), paquete));
  return { archivos, paquete, manifiesto, dispositivo };
}
function escribirConfiguracionPrincipal(padre: string) {
  const configuracion = JSON.parse(
    readFileSync(new URL('../../config/cloudflare/wrangler.example.jsonc', import.meta.url), 'utf8'),
  );
  configuracion.account_id = ID_CUENTA;
  configuracion.vars = { ENTIDAD: 'privada-no-imprimir' };
  configuracion.kv_namespaces = [{ binding: 'OTRO', id: ID_NAMESPACE }];
  configuracion.secrets = { required: ['SECRETO_REMOTO'] };
  const config = join(padre, 'entidad.json');
  writeFileSync(config, bytes(configuracion), { mode: PRIVADO });
  return { configuracion, config };
}
function escribirConfiguracionCursos(padre: string) {
  const configuracionCursos = JSON.parse(
    readFileSync(new URL('../../config/cloudflare/wrangler.cursos.example.jsonc', import.meta.url), 'utf8'),
  );
  configuracionCursos.account_id = ID_CUENTA;
  const configCursos = join(padre, 'cursos.json');
  writeFileSync(configCursos, bytes(configuracionCursos), { mode: PRIVADO });
  return { configuracionCursos, configCursos };
}
function fixture(conCursos = true, version: 1 | 2 = 1, marca = 1) {
  const padre = mkdtempSync(join(realpathSync(tmpdir()), 'versiones Año 2026-'));
  const artefacto = join(padre, 'artefacto'),
    { archivos, paquete, manifiesto, dispositivo } = contenidos(conCursos, version, marca);
  for (const [ruta, contenido] of archivos) {
    mkdirSync(dirname(join(artefacto, ruta)), { recursive: true });
    writeFileSync(join(artefacto, ruta), contenido);
  }
  if (version === 2) {
    const { rutas } = crearActivosRuntime(join(artefacto, 'web/paquete', paquete), artefacto, paquete);
    for (const ruta of rutas) {
      archivos.set(ruta, readFileSync(join(artefacto, ruta)));
    }
  }
  const descriptor = bytes({
    version,
    revisionCodigo: REVISION,
    huellaPaquete: paquete,
    sha256ManifiestoPaquete: sha(manifiesto),
    sha256ManifiestoDispositivo: sha(bytes(dispositivo)),
    archivos: [...archivos]
      .sort(([a], [b]) => a.localeCompare(b, 'en'))
      .map(([ruta, b]) => ({ ruta, bytes: b.length, sha256: sha(b) })),
  });
  writeFileSync(join(artefacto, 'artefacto.json'), descriptor);
  const { configuracion, config } = escribirConfiguracionPrincipal(padre);
  const { configuracionCursos, configCursos } = escribirConfiguracionCursos(padre);
  const solicitud = {
    version: 1,
    operacion: 'subir',
    servicio: 'principal',
    intencionId: INTENCION,
    configuracion: config,
    configuracionCursos: configCursos,
    artefacto: { ruta: artefacto, revisionCodigo: REVISION, huellaPaquete: paquete, sha256Artefacto: sha(descriptor) },
  };
  return {
    padre,
    artefacto,
    configuracion,
    configuracionCursos,
    solicitud,
    archivos,
    limpiar: () => rmSync(padre, { recursive: true, force: true }),
  };
}
function salida(orden: OrdenWrangler, valor: unknown, registro?: unknown): { status: number } {
  writeFileSync(orden.stdout, JSON.stringify(valor), { mode: PRIVADO });
  writeFileSync(orden.stderr, 'log privado-no-imprimir', { mode: PRIVADO });
  if (registro !== undefined) {
    writeFileSync(orden.ndjson, `${JSON.stringify(registro)}\n`);
  }
  return { status: 0 };
}
function deployment(id = ANTERIOR, versionId = VERSION) {
  return { id, versions: [{ version_id: versionId, percentage: 100 }], author_email: 'privado@example.invalid' };
}
function evento(tipo: string, identificador = VERSION) {
  return {
    type: tipo,
    version: 1,
    worker_name: 'faro',
    version_id: identificador,
    deployment_id: identificador,
    version_traffic: {},
  };
}
function comprobarArgumentos(orden: OrdenWrangler, esperados: string[]): void {
  assert.deepEqual(orden.argumentos.slice(0, esperados.length), esperados);
}
function comprobarUpload(f: ReturnType<typeof fixture>, orden: OrdenWrangler): void {
  const temporal = orden.cwd;
  const copia = JSON.parse(readFileSync(join(temporal, 'wrangler.json'), 'utf8'));
  assert.deepEqual(copia, {
    ...f.configuracion,
    main: join(f.artefacto, 'worker/worker.mjs'),
    base_dir: join(f.artefacto, 'worker'),
    assets: { ...f.configuracion.assets, directory: join(f.artefacto, 'web') },
  });
  assert.equal(lstatSync(temporal).mode & 0o777, DIRECTORIO_PRIVADO);
  assert.equal(lstatSync(join(temporal, 'wrangler.json')).mode & 0o777, PRIVADO);
  comprobarArgumentos(orden, [
    'versions',
    'upload',
    '--no-bundle',
    '--keep-vars',
    '--tag',
    INTENCION,
    '--message',
    f.solicitud.artefacto.sha256Artefacto,
    '--config',
  ]);
  assert.equal(orden.entorno.HOME, temporal);
  assert.equal(orden.entorno.WRANGLER_CI_OVERRIDE_NAME, undefined);
  assert.equal(orden.entorno.CLOUDFLARE_ENV, undefined);
  assert.equal(orden.entorno.HTTPS_PROXY, undefined);
  assert.equal(orden.entorno.HTTP_PROXY, undefined);
  assert.equal(orden.entorno.NO_PROXY, undefined);
  assert.equal(orden.entorno.NODE_EXTRA_CA_CERTS, undefined);
  assert.equal(readFileSync(join(temporal, 'vacio.env'), 'utf8'), '');
}
test('upload oficial conserva configuración completa y bytes, identifica UUID+SHA y aísla logs/rutas', () => {
  const f = fixture();
  let temporal = '';
  try {
    const original = readFileSync(f.solicitud.configuracion);
    const ejecutar: EjecutorWrangler = (orden) => {
      temporal = orden.cwd;
      comprobarUpload(f, orden);
      return salida(orden, 'log secreto', evento('version-upload'));
    };
    const resultado = ejecutarVersionesCloudflare(f.solicitud, ejecutar);
    assert.deepEqual(resultado.resultado, { versionId: VERSION });
    assert.deepEqual(resultado.artefacto, {
      revisionCodigo: REVISION,
      huellaPaquete: f.solicitud.artefacto.huellaPaquete,
      sha256Artefacto: f.solicitud.artefacto.sha256Artefacto,
    });
    assert.equal(JSON.stringify(resultado).includes('privado'), false);
    assert.deepEqual(readFileSync(f.solicitud.configuracion), original);
    for (const [ruta, contenido] of f.archivos) {
      assert.deepEqual(readFileSync(join(f.artefacto, ruta)), contenido);
    }
    assert.equal(existsSync(temporal), false);
  } finally {
    f.limpiar();
  }
});
test('configuración del limitador retirado rechaza antes de Wrangler y conserva los archivos', () => {
  const f = fixture();
  try {
    for (const ratelimits of [
      [],
      null,
      [{ name: 'LIMITADOR_IA', namespace_id: '1001', simple: { limit: 1, period: 60 } }],
    ]) {
      const original = bytes({ ...f.configuracion, ratelimits });
      writeFileSync(f.solicitud.configuracion, original);
      assert.throws(
        () => ejecutarVersionesCloudflare(f.solicitud, () => assert.fail('No debe invocar Wrangler')),
        /configuracion-incompatible/,
      );
      assert.deepEqual(readFileSync(f.solicitud.configuracion), original);
      for (const [ruta, contenido] of f.archivos) {
        assert.deepEqual(readFileSync(join(f.artefacto, ruta)), contenido);
      }
    }
  } finally {
    f.limpiar();
  }
});
test('fetch público es obligatorio antes de invocar Wrangler; no se admite el bypass al origen privado', () => {
  const f = fixture();
  try {
    for (const compatibility_flags of [
      undefined,
      [],
      ['global_fetch_private_origin'],
      ['global_fetch_strictly_public', 'global_fetch_private_origin'],
      ['global_fetch_strictly_public', 'global_fetch_strictly_public'],
      ['global_fetch_strictly_public', null],
      ['global_fetch_strictly_public'],
    ]) {
      writeFileSync(f.solicitud.configuracion, bytes({ ...f.configuracion, compatibility_flags }));
      let llamadas = 0;
      assert.throws(
        () =>
          ejecutarVersionesCloudflare(f.solicitud, () => {
            llamadas++;
            return { status: 0 };
          }),
        /configuracion-incompatible/,
      );
      assert.equal(llamadas, 0);
    }
  } finally {
    f.limpiar();
  }
});
test('estado usa JSON oficial y versiones devuelve solo id/tag/message, nunca correo ni recursos', () => {
  const f = fixture();
  try {
    const resultado = ejecutarVersionesCloudflare({ ...f.solicitud, operacion: 'estado' }, (orden) => {
      comprobarArgumentos(orden, ['deployments', 'status', '--json']);
      return salida(orden, deployment());
    });
    assert.deepEqual(resultado.resultado, {
      deploymentId: ANTERIOR,
      versiones: [{ versionId: VERSION, porcentaje: 100 }],
    });
    const lista = ejecutarVersionesCloudflare({ ...f.solicitud, operacion: 'versiones' }, (orden) =>
      salida(orden, [
        {
          id: VERSION,
          annotations: { 'workers/tag': INTENCION, 'workers/message': f.solicitud.artefacto.sha256Artefacto },
          metadata: { author_email: 'privado' },
        },
        { id: ANTERIOR },
      ]),
    );
    assert.deepEqual(lista.resultado, {
      versiones: [
        { versionId: VERSION, tag: INTENCION, message: f.solicitud.artefacto.sha256Artefacto },
        { versionId: ANTERIOR, tag: null, message: null },
      ],
    });
  } finally {
    f.limpiar();
  }
});
const VERSION_PREVIA = '55555555-5555-4555-8555-555555555555';
const PREVIO = deployment(ANTERIOR, VERSION_PREVIA);
const OBJETIVO = deployment(DEPLOYMENT);
const PRIMERA_PAUSA_MS = 2_000;
const SEGUNDA_PAUSA_MS = 4_000;
const TERCERA_PAUSA_MS = 8_000;
const PAUSAS = [PRIMERA_PAUSA_MS, SEGUNDA_PAUSA_MS, TERCERA_PAUSA_MS];
const REPARTO = [
  { version_id: VERSION_PREVIA, percentage: 50 },
  { version_id: VERSION, percentage: 50 },
];

const BYTES_ORDEN = 32;
const HEX_ORDEN = 64;
const OPCIONES_PROMOCION = 6;
const OPCIONES_ESTADO = 3;

test('la marca aleatoria une una promoción con su lectura tras perder el acuse', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const marcaOrden = '72'.repeat(BYTES_ORDEN);
  const observado = { ...OBJETIVO, annotations: { 'workers/message': marcaOrden } };
  const peticion = {
    ...f.solicitud,
    marcaOrden,
    operacion: 'desplegar',
    versionId: VERSION,
    anteriorDeploymentId: ANTERIOR,
  };
  let consultas = 0;
  let emisiones = 0;
  const respuesta = ejecutarVersionesCloudflare(peticion, (orden) => {
    if (orden.argumentos[0] === 'versions') {
      emisiones++;
      assert.deepEqual(orden.argumentos.slice(0, OPCIONES_PROMOCION), [
        'versions',
        'deploy',
        `${VERSION}@100%`,
        '--yes',
        '--message',
        marcaOrden,
      ]);
      return salida(orden, null, evento('version-deploy', DEPLOYMENT));
    }
    return salida(orden, consultas++ ? observado : PREVIO);
  });
  assert.equal(emisiones, 1);
  assert.equal(consultas, 2);
  assert.equal(JSON.stringify(respuesta).includes(marcaOrden), false);
  const lectura = { ...f.solicitud, marcaOrden, operacion: 'estado' };
  const consultar = (actual: unknown) =>
    ejecutarVersionesCloudflare(lectura, (orden) => {
      assert.deepEqual(orden.argumentos.slice(0, OPCIONES_ESTADO), ['deployments', 'status', '--json']);
      return salida(orden, actual);
    });
  assert.deepEqual(consultar(observado).resultado, respuesta.resultado);
  for (const otro of [undefined, {}, { 'workers/message': 'a'.repeat(HEX_ORDEN) }, { 'workers/tag': marcaOrden }]) {
    assert.throws(() => consultar({ ...OBJETIVO, annotations: otro }), ErrorVersionesCloudflare);
  }
});

test('la marca solo admite 32 bytes en hexadecimal y las operaciones de promoción o estado', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const marcaOrden = '72'.repeat(BYTES_ORDEN);
  const lectura = { ...f.solicitud, marcaOrden, operacion: 'estado' };
  for (const valor of [null, 1, '', 'F'.repeat(HEX_ORDEN), `${marcaOrden}\n`, '00', 'texto']) {
    assert.throws(
      () => ejecutarVersionesCloudflare({ ...lectura, marcaOrden: valor }, () => assert.fail()),
      ErrorVersionesCloudflare,
    );
  }
  for (const operacion of ['versiones', 'subir']) {
    assert.throws(
      () => ejecutarVersionesCloudflare({ ...lectura, operacion }, () => assert.fail()),
      ErrorVersionesCloudflare,
    );
  }
});

function ensayoDeDespliegue(f: ReturnType<typeof fixture>, lecturas: readonly unknown[]) {
  const solicitud = { ...f.solicitud, operacion: 'desplegar', versionId: VERSION, anteriorDeploymentId: ANTERIOR };
  let tiempo = 0;
  const pausas: number[] = [];
  const plazos: (number | undefined)[] = [];
  const ordenes: string[] = [];
  const reloj = {
    ahora() {
      const observado = tiempo;
      tiempo += escenario.demoraInicial;
      escenario.demoraInicial = 0;
      return observado;
    },
    esperar(ms: number) {
      pausas.push(ms);
      tiempo += ms + escenario.demoraAdicional;
    },
  };
  const escenario = {
    pausas,
    plazos,
    ordenes,
    duracion: 0,
    demoraAdicional: 0,
    demoraInicial: 0,
    ordenar: ((orden) => salida(orden, null, evento('version-deploy', DEPLOYMENT))) as EjecutorWrangler,
    ejecutar: () => ejecutarVersionesCloudflare(solicitud, ejecutar, reloj),
  };
  function ejecutar(orden: OrdenWrangler) {
    ordenes.push(orden.argumentos.slice(0, 2).join(' '));
    if (orden.argumentos[0] === 'versions') {
      return escenario.ordenar(orden);
    }
    const estado = lecturas[plazos.length];
    plazos.push(orden.plazoLecturaMs);
    if (plazos.length > 1) {
      tiempo += escenario.duracion;
    }
    return estado === undefined ? { status: null } : salida(orden, estado);
  }
  return escenario;
}

function secuencia(posteriores: number) {
  return ['deployments status', 'versions deploy', ...Array<string>(posteriores).fill('deployments status')];
}

test('solo relee el despliegue previo íntegro y confirma el UUID del acuse con el 100 % del destino', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  for (let retraso = 0; retraso <= PAUSAS.length; retraso++) {
    const caso = ensayoDeDespliegue(f, [PREVIO, ...Array(retraso).fill(PREVIO), OBJETIVO]);
    assert.deepEqual(caso.ejecutar().resultado, {
      deploymentId: DEPLOYMENT,
      versiones: [{ versionId: VERSION, porcentaje: 100 }],
    });
    assert.deepEqual(caso.pausas, PAUSAS.slice(0, retraso));
    assert.deepEqual(caso.ordenes, secuencia(retraso + 1));
  }
});

test('la versión ya activa, un reparto inicial o un despliegue ajeno impiden lanzar la orden', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  for (const lectura of [deployment(), { ...PREVIO, versions: REPARTO }, OBJETIVO]) {
    const caso = ensayoDeDespliegue(f, [lectura]);
    assert.equal(efectoDe(caso.ejecutar), 'deployment-distinto:ninguno');
    assert.deepEqual(caso.ordenes, ['deployments status']);
    assert.deepEqual(caso.pausas, []);
  }
});

test('sin acuse único del Worker y despliegue nuevos se detiene inmediatamente tras la escritura', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const acuse = evento('version-deploy', DEPLOYMENT);
  const duplicado: EjecutorWrangler = (orden) => {
    writeFileSync(orden.ndjson, [acuse, acuse].map((r) => JSON.stringify(r)).join('\n'));
    return { status: 0 };
  };
  const defectos: EjecutorWrangler[] = [
    duplicado,
    (orden) => salida(orden, null),
    (orden) => salida(orden, null, { ...acuse, worker_name: 'ajeno' }),
    (orden) => salida(orden, null, { ...acuse, version: 2 }),
    (orden) => salida(orden, null, { ...acuse, deployment_id: 'roto' }),
    (orden) => salida(orden, null, { ...acuse, deployment_id: ANTERIOR }),
  ];
  for (const ordenar of defectos) {
    const caso = ensayoDeDespliegue(f, [PREVIO, OBJETIVO]);
    caso.ordenar = ordenar;
    assert.equal(efectoDe(caso.ejecutar), 'acuse-invalido:incierto');
    assert.deepEqual(caso.ordenes, secuencia(0));
    assert.deepEqual(caso.pausas, []);
  }
  const sinRespuesta = ensayoDeDespliegue(f, [PREVIO, OBJETIVO]);
  sinRespuesta.ordenar = () => ({ status: null });
  assert.equal(efectoDe(sinRespuesta.ejecutar), 'wrangler-incierto:incierto');
  assert.deepEqual(sinRespuesta.ordenes, secuencia(0));
});

test('una contradicción o lectura fallida interrumpe la espera aunque la siguiente fuera correcta', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const casos = [
    [deployment(ANTERIOR, VERSION), 'estado-distinto'],
    [deployment(DEPLOYMENT, VERSION_PREVIA), 'estado-distinto'],
    [deployment(INTENCION), 'estado-distinto'],
    [{ ...PREVIO, versions: REPARTO }, 'estado-distinto'],
    [{ ...OBJETIVO, versions: REPARTO }, 'estado-distinto'],
    [{ ...PREVIO, versions: [] }, 'resultado-invalido'],
    [undefined, 'wrangler-incierto'],
  ] as const;
  for (const [estado, codigo] of casos) {
    for (const prefijo of [[], [PREVIO]]) {
      const caso = ensayoDeDespliegue(f, [PREVIO, ...prefijo, estado, OBJETIVO]);
      assert.equal(efectoDe(caso.ejecutar), `${codigo}:incierto`);
      assert.deepEqual(caso.ordenes, secuencia(prefijo.length + 1));
      assert.deepEqual(caso.pausas, PAUSAS.slice(0, prefijo.length));
    }
  }
});

test('las cuatro consultas posteriores y sus pausas comparten el plazo de una lectura', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const duracion = 1_000;
  const caso = ensayoDeDespliegue(f, [PREVIO, PREVIO, PREVIO, PREVIO, PREVIO, OBJETIVO]);
  caso.duracion = duracion;
  assert.equal(efectoDe(caso.ejecutar), 'estado-atrasado:incierto');
  assert.deepEqual(caso.ordenes, secuencia(PAUSAS.length + 1));
  assert.deepEqual(caso.pausas, PAUSAS);
  const restantes = [PLAZO_LECTURA_MS, PLAZO_LECTURA_MS];
  let saldo = PLAZO_LECTURA_MS;
  for (const pausa of PAUSAS) {
    saldo -= duracion + pausa;
    restantes.push(saldo);
  }
  assert.deepEqual(caso.plazos, restantes);
});

test('la falta de una lectura a tiempo no se clasifica como estado anterior acreditado', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const sinLectura = ensayoDeDespliegue(f, [PREVIO, OBJETIVO]);
  sinLectura.demoraInicial = PLAZO_LECTURA_MS;
  assert.equal(efectoDe(sinLectura.ejecutar), 'resultado-invalido:incierto');
  assert.deepEqual(sinLectura.ordenes, secuencia(0));
  assert.deepEqual(sinLectura.pausas, []);
  for (const visto of [PREVIO, OBJETIVO]) {
    const tarde = ensayoDeDespliegue(f, [PREVIO, visto, OBJETIVO]);
    tarde.duracion = PLAZO_LECTURA_MS;
    assert.equal(efectoDe(tarde.ejecutar), 'resultado-invalido:incierto');
    assert.deepEqual(tarde.pausas, []);
    assert.deepEqual(tarde.ordenes, secuencia(1));
    const dosLecturas = 2;
    const segundaTardia = ensayoDeDespliegue(f, [PREVIO, PREVIO, visto]);
    segundaTardia.duracion = (PLAZO_LECTURA_MS - PRIMERA_PAUSA_MS) / dosLecturas;
    assert.equal(efectoDe(segundaTardia.ejecutar), 'resultado-invalido:incierto');
    assert.deepEqual(segundaTardia.ordenes, secuencia(dosLecturas));
    assert.deepEqual(segundaTardia.pausas, [PRIMERA_PAUSA_MS]);
  }
});

test('no lanza otra consulta si la pausa no cabe o si el proceso despierta sin tiempo restante', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const sinMargen = ensayoDeDespliegue(f, [PREVIO, PREVIO, OBJETIVO]);
  sinMargen.duracion = PLAZO_LECTURA_MS - PRIMERA_PAUSA_MS;
  assert.equal(efectoDe(sinMargen.ejecutar), 'estado-atrasado:incierto');
  assert.deepEqual(sinMargen.ordenes, secuencia(1));
  assert.deepEqual(sinMargen.pausas, []);
  const suspendido = ensayoDeDespliegue(f, [PREVIO, PREVIO, OBJETIVO]);
  suspendido.demoraAdicional = PLAZO_LECTURA_MS;
  assert.equal(efectoDe(suspendido.ejecutar), 'estado-atrasado:incierto');
  assert.deepEqual(suspendido.ordenes, secuencia(1));
  assert.deepEqual(suspendido.pausas, [PRIMERA_PAUSA_MS]);
});

test('deploy solo 100 %, coteja deployment anterior y acredita después reparto JSON real', () => {
  const f = fixture();
  let llamadas = 0;
  try {
    const resultado = ejecutarVersionesCloudflare(
      { ...f.solicitud, operacion: 'desplegar', versionId: VERSION, anteriorDeploymentId: ANTERIOR },
      (orden) => {
        llamadas++;
        if (orden.argumentos[0] === 'deployments') {
          return salida(orden, llamadas === 1 ? PREVIO : OBJETIVO);
        }
        comprobarArgumentos(orden, ['versions', 'deploy', `${VERSION}@100%`, '--yes']);
        return salida(orden, null, evento('version-deploy', DEPLOYMENT));
      },
    );
    assert.equal(llamadas, LLAMADAS_DEPLOY);
    assert.deepEqual(resultado.resultado, {
      deploymentId: DEPLOYMENT,
      versiones: [{ versionId: VERSION, porcentaje: 100 }],
    });
    llamadas = 0;
    assert.throws(
      () =>
        ejecutarVersionesCloudflare(
          { ...f.solicitud, operacion: 'desplegar', versionId: VERSION, anteriorDeploymentId: DEPLOYMENT },
          (orden) => {
            llamadas++;
            return salida(orden, deployment());
          },
        ),
      /deployment-distinto/,
    );
    assert.equal(llamadas, 1);
  } finally {
    f.limpiar();
  }
});
function activarConTriggers(f: ReturnType<typeof fixture>, crons: string[], operacion: 'subir' | 'desplegar') {
  let llamadas = 0;
  const subir = operacion === 'subir';
  const solicitud = subir
    ? f.solicitud
    : {
        ...f.solicitud,
        operacion,
        versionId: VERSION,
        anteriorDeploymentId: ANTERIOR,
      };
  ejecutarVersionesCloudflare(solicitud, (orden) => {
    llamadas++;
    const temporal = JSON.parse(readFileSync(join(orden.cwd, 'wrangler.json'), 'utf8'));
    assert.deepEqual(temporal.triggers, { crons });
    assert.ok(orden.argumentos[0] !== 'triggers');
    if (orden.argumentos[0] === 'deployments') {
      return salida(orden, llamadas === 1 ? PREVIO : OBJETIVO);
    }
    return salida(orden, null, evento(subir ? 'version-upload' : 'version-deploy', subir ? VERSION : DEPLOYMENT));
  });
  assert.equal(llamadas, subir ? 1 : LLAMADAS_DEPLOY);
}
test('upload y activación de versión conservan triggers explícitos, incluido apagado, sin invocar triggers deploy', () => {
  const f = fixture();
  try {
    for (const crons of [[], ['17 4 * * *'], ['15 3,4,5 * * *']]) {
      const configuracion = { ...f.configuracion, triggers: { crons } };
      writeFileSync(f.solicitud.configuracion, bytes(configuracion));
      activarConTriggers(f, crons, 'subir');
      activarConTriggers(f, crons, 'desplegar');
      assert.deepEqual(JSON.parse(readFileSync(f.solicitud.configuracion, 'utf8')), configuracion);
    }
  } finally {
    f.limpiar();
  }
});
test('triggers rechaza forma abierta, varios crons y expresiones no canónicas antes de Wrangler', () => {
  const f = fixture();
  try {
    for (const triggers of [
      null,
      [],
      {},
      { crons: ['0 0 * * *', '1 1 * * *'] },
      { crons: ['00 0 * * *'] },
      { crons: ['0 0 * * 1'] },
      { crons: ['0 0 * * *'], extra: true },
    ]) {
      writeFileSync(f.solicitud.configuracion, bytes({ ...f.configuracion, triggers }));
      assert.throws(
        () => ejecutarVersionesCloudflare(f.solicitud, () => assert.fail('No invocar Wrangler')),
        /configuracion-incompatible/,
      );
    }
  } finally {
    f.limpiar();
  }
});
function defecto(orden: OrdenWrangler, modo: string): { status: number | null } {
  switch (modo) {
    case 'timeout':
      return { status: null };
    case 'error':
      throw new Error('SECRETO');
    case 'ausente':
      return salida(orden, null);
    case 'nombre':
      return salida(orden, null, { ...evento('version-upload'), worker_name: 'ajeno' });
    case 'version':
      return salida(orden, null, { ...evento('version-upload'), version: 2 });
    default: {
      const resultado = salida(orden, null);
      const registro = JSON.stringify(evento('version-upload'));
      writeFileSync(orden.ndjson, `${registro}\n${registro}\n`);
      return resultado;
    }
  }
}
test('timeout, error remoto y NDJSON faltante o duplicado no se reintentan ni afirman éxito', () => {
  const f = fixture();
  try {
    for (const modo of ['timeout', 'error', 'ausente', 'duplicado', 'nombre', 'version']) {
      let llamadas = 0,
        temporal = '';
      assert.throws(
        () =>
          ejecutarVersionesCloudflare(f.solicitud, (orden) => {
            llamadas++;
            temporal = orden.cwd;
            return defecto(orden, modo);
          }),
        /wrangler-incierto|resultado-invalido/,
      );
      assert.equal(llamadas, 1);
      assert.equal(existsSync(temporal), false);
    }
  } finally {
    f.limpiar();
  }
});
test('configuración incompatible y artefacto distinto o corrupto rechazan antes de Wrangler', () => {
  const f = fixture();
  const noInvocar: EjecutorWrangler = () => {
    assert.fail('No debe invocar Wrangler');
  };
  try {
    for (const campo of ['env', 'build', 'containers', 'text_blobs', 'find_additional_modules', 'desconocido']) {
      writeFileSync(f.solicitud.configuracion, bytes({ ...f.configuracion, [campo]: {} }));
      assert.throws(() => ejecutarVersionesCloudflare(f.solicitud, noInvocar), /configuracion-incompatible/);
    }
    writeFileSync(f.solicitud.configuracion, bytes(f.configuracion));
    assert.throws(
      () =>
        ejecutarVersionesCloudflare(
          { ...f.solicitud, artefacto: { ...f.solicitud.artefacto, revisionCodigo: REVISION_AJENA } },
          noInvocar,
        ),
      /artefacto-invalido/,
    );
    writeFileSync(join(f.artefacto, 'worker/worker.mjs'), 'corrupto');
    assert.throws(() => ejecutarVersionesCloudflare(f.solicitud, noInvocar), /artefacto-invalido/);
  } finally {
    f.limpiar();
  }
});
test('migración pendiente reconocida por Wrangler rechaza sin alternativa ni reintento', () => {
  const f = fixture();
  let llamadas = 0;
  try {
    assert.throws(
      () =>
        ejecutarVersionesCloudflare(f.solicitud, (orden) => {
          llamadas++;
          salida(orden, null);
          writeFileSync(`${orden.ndjson}.fallo`, 'lectura sin-fallo-http', { mode: PRIVADO });
          writeFileSync(
            orden.stderr,
            'This Worker has a pending Durable Object migration, which cannot be applied by `wrangler versions upload`.',
          );
          return { status: 1 };
        }),
      /configuracion-incompatible/,
    );
    assert.equal(llamadas, 1);
  } finally {
    f.limpiar();
  }
});
test('un NDJSON deploy exitoso no acredita reparto ni sustituye status oficial posterior', () => {
  const f = fixture();
  let llamadas = 0;
  try {
    assert.throws(
      () =>
        ejecutarVersionesCloudflare(
          { ...f.solicitud, operacion: 'desplegar', versionId: VERSION, anteriorDeploymentId: ANTERIOR },
          (orden) => {
            llamadas++;
            if (orden.argumentos[0] === 'versions') {
              return salida(orden, null, evento('version-deploy', DEPLOYMENT));
            }
            return salida(orden, llamadas === 1 ? PREVIO : deployment(DEPLOYMENT, ANTERIOR));
          },
        ),
      /estado-distinto/,
    );
    assert.equal(llamadas, LLAMADAS_DEPLOY);
  } finally {
    f.limpiar();
  }
});
test('status/list rechazan identidad, porcentajes, duplicados y JSON ajenos sin filtrar proveedor', () => {
  const f = fixture();
  const invalidos = [
    { id: 'no-uuid', versions: [] },
    { id: DEPLOYMENT, versions: [{ version_id: VERSION, percentage: '100' }] },
    { id: DEPLOYMENT, versions: [{ version_id: VERSION, percentage: 99 }] },
    {
      id: DEPLOYMENT,
      versions: [
        { version_id: VERSION, percentage: 50 },
        { version_id: VERSION, percentage: 50 },
      ],
    },
  ];
  try {
    for (const valor of invalidos) {
      assert.throws(
        () => ejecutarVersionesCloudflare({ ...f.solicitud, operacion: 'estado' }, (orden) => salida(orden, valor)),
        /resultado-invalido/,
      );
    }
    assert.throws(
      () =>
        ejecutarVersionesCloudflare({ ...f.solicitud, operacion: 'versiones' }, (orden) =>
          salida(orden, [{ id: VERSION }, { id: VERSION }]),
        ),
      /resultado-invalido/,
    );
    assert.throws(
      () =>
        ejecutarVersionesCloudflare({ ...f.solicitud, operacion: 'estado' }, (orden) => {
          salida(orden, null);
          writeFileSync(orden.stdout, 'SECRETO: no JSON');
          return { status: 0 };
        }),
      /resultado-invalido/,
    );
  } finally {
    f.limpiar();
  }
});
function cliDeDespliegue(f: ReturnType<typeof fixture>, fallo: boolean, permiso = 'si') {
  const archivo = join(f.padre, 'desplegar.json');
  const cli = fileURLToPath(new URL('../../herramientas/cloudflare/versiones.ts', import.meta.url));
  const precarga = new URL('../ayudas/wrangler-de-prueba.ts', import.meta.url).href;
  const sinRed = new URL('../ayudas/sin-red.ts', import.meta.url).href;
  const solicitud = { ...f.solicitud, operacion: 'desplegar', versionId: VERSION, anteriorDeploymentId: ANTERIOR };
  writeFileSync(archivo, bytes(solicitud), { mode: PRIVADO, flag: 'wx' });
  const ensayo = { previo: PREVIO, acuse: evento('version-deploy', DEPLOYMENT), fallo };
  const resultado = spawnSync(process.execPath, ['--import', sinRed, PRECARGA, '--import', precarga, cli, archivo], {
    encoding: 'utf8',
    timeout: PLAZO_MS,
    env: {
      ...FIRMAS.entornoDelHijo,
      TMPDIR: f.padre,
      HOME: f.padre,
      FARO_ENSAYO_WRANGLER: JSON.stringify(ensayo),
      FARO_ACUSE_PRIVADO: permiso,
    },
  });
  assert.equal(resultado.stderr, '');
  assert.equal(resultado.status, 1);
  return { archivo, destino: join(f.padre, 'desplegar.json.acuse'), salida: JSON.parse(resultado.stdout) };
}

test('la CLI conserva el acuse solo en archivo privado vinculado a la petición, nunca en consola', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const caso = cliDeDespliegue(f, false);
  assert.deepEqual(caso.salida, { version: 1, efecto: 'incierto', error: 'estado-atrasado' });
  const estado = lstatSync(caso.destino);
  assert.ok(estado.isFile() && estado.nlink === 1);
  assert.equal(estado.mode & 0o777, PRIVADO);
  const peticion = Buffer.concat([Buffer.from(caso.archivo), Buffer.alloc(1), readFileSync(caso.archivo)]);
  assert.deepEqual(JSON.parse(readFileSync(caso.destino, 'utf8')), {
    version: 1,
    sha256Solicitud: sha(peticion),
    versionId: VERSION,
    deploymentId: DEPLOYMENT,
    anteriorDeploymentId: ANTERIOR,
  });
});

test('la CLI no crea acuse ante un fallo de lectura ni sin permiso del supervisor', (t) => {
  for (const fallo of [false, true]) {
    const f = fixture();
    t.after(f.limpiar);
    const caso = cliDeDespliegue(f, fallo, fallo ? 'si' : '');
    const error = fallo ? 'wrangler-incierto' : 'estado-atrasado';
    assert.deepEqual(caso.salida, { version: 1, efecto: 'incierto', error });
    assert.equal(existsSync(caso.destino), false);
  }
});

test('un enlace en el destino privado corta antes de desplegar sin modificar el objetivo', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const original = readFileSync(f.solicitud.configuracion);
  symlinkSync(f.solicitud.configuracion, join(f.padre, 'desplegar.json.acuse'));
  const caso = cliDeDespliegue(f, false);
  assert.deepEqual(caso.salida, { version: 1, efecto: 'ninguno', error: 'entrada-invalida' });
  assert.deepEqual(readFileSync(f.solicitud.configuracion), original);
});

test('la alteración del artefacto durante el despliegue impide reutilizar incluso un acuse válido', (t) => {
  const f = fixture();
  t.after(f.limpiar);
  const caso = ensayoDeDespliegue(f, [PREVIO, PREVIO, PREVIO, PREVIO, PREVIO]);
  caso.ordenar = (orden) => {
    writeFileSync(join(f.artefacto, 'worker/worker.mjs'), 'corrupto');
    return salida(orden, null, evento('version-deploy', DEPLOYMENT));
  };
  assert.equal(efectoDe(caso.ejecutar), 'artefacto-invalido:incierto');
  assert.deepEqual(caso.ordenes, secuencia(PAUSAS.length + 1));
});

test('CLI exige solicitud privada cerrada y devuelve solo error JSON corto sin secretos', () => {
  const f = fixture();
  try {
    const archivo = join(f.padre, 'solicitud.json');
    const cli = () =>
      spawnSync(
        process.execPath,
        [fileURLToPath(new URL('../../herramientas/cloudflare/versiones.ts', import.meta.url)), archivo],
        { encoding: 'utf8', timeout: PLAZO_MS, env: {} },
      );
    for (const valor of [
      { ...f.solicitud, token: 'SECRETO' },
      { ...f.solicitud, operacion: 'arbitrario' },
    ]) {
      writeFileSync(archivo, bytes(valor), { mode: PRIVADO });
      const resultado = cli();
      assert.equal(resultado.status, 1);
      assert.equal(resultado.stderr, '');
      assert.equal(resultado.stdout, '{"version":1,"error":"entrada-invalida","efecto":"ninguno"}\n');
    }
    writeFileSync(archivo, bytes(f.solicitud));
    chmodSync(archivo, PUBLICO);
    assert.equal(cli().stdout, '{"version":1,"error":"entrada-invalida","efecto":"ninguno"}\n');
    rmSync(archivo);
    symlinkSync(f.solicitud.configuracion, archivo);
    assert.equal(cli().stdout, '{"version":1,"error":"entrada-invalida","efecto":"ninguno"}\n');
  } finally {
    f.limpiar();
  }
});
test('el lanzador oficial acota stdout/stderr durante ejecución y aplica plazos distintos sin huérfanos', () => {
  const f = fixture();
  try {
    for (const stream of ['stdout', 'stderr']) {
      let llamadas = 0;
      const operacion = stream === 'stdout' ? 'subir' : 'estado';
      const ejecutar = crearEjecutorWrangler((_argumentos, opciones) => {
        llamadas++;
        assert.equal(opciones.maxBuffer, MAX_SALIDA);
        assert.equal(opciones.timeout, operacion === 'subir' ? PLAZO_MUTACION_MS : PLAZO_LECTURA_MS);
        const resultado = spawnSync(
          process.execPath,
          [
            '-e',
            'process[process.argv[1]].write(Buffer.alloc(Number(process.argv[2])))',
            stream,
            String(MAX_SALIDA * 2),
          ],
          opciones,
        );
        assert.equal((resultado.error as NodeJS.ErrnoException)?.code, 'ENOBUFS');
        assert.throws(() => process.kill(resultado.pid, 0), { code: 'ESRCH' });
        return resultado;
      });
      assert.throws(
        () =>
          ejecutarVersionesCloudflare({ ...f.solicitud, operacion }, (orden) => {
            const resultado = ejecutar(orden);
            assert.ok(lstatSync(orden.stdout).size <= MAX_SALIDA && lstatSync(orden.stderr).size <= MAX_SALIDA);
            return resultado;
          }),
        /wrangler-incierto/,
      );
      assert.equal(llamadas, 1);
    }
  } finally {
    f.limpiar();
  }
});

function fixtureCursos(conCursos = true) {
  const f = fixture(conCursos);
  return { ...f, cursos: { ...f.solicitud, servicio: 'cursos' } };
}
test('Worker de Cursos: sube solo su carpeta del artefacto, sin la web, y dice a qué servicio responde', () => {
  const f = fixtureCursos();
  try {
    const ejecutar: EjecutorWrangler = (orden) => {
      const copia = JSON.parse(readFileSync(join(orden.cwd, 'wrangler.json'), 'utf8'));
      assert.deepEqual(copia, {
        ...f.configuracionCursos,
        main: join(f.artefacto, 'worker-cursos/worker.mjs'),
        base_dir: join(f.artefacto, 'worker-cursos'),
      });
      comprobarArgumentos(orden, ['versions', 'upload', '--no-bundle', '--keep-vars', '--tag', INTENCION]);
      return salida(orden, 'log', { ...evento('version-upload'), worker_name: 'faro-cursos' });
    };
    const resultado = ejecutarVersionesCloudflare(f.cursos, ejecutar);
    assert.equal(resultado.servicio, 'cursos');
    assert.deepEqual(resultado.resultado, { versionId: VERSION });
    assert.equal(
      ejecutarVersionesCloudflare(f.solicitud, (orden) => salida(orden, 'log', evento('version-upload'))).servicio,
      'principal',
    );
  } finally {
    f.limpiar();
  }
});
test('Worker de Cursos: un perfil ajeno, un servicio desconocido o un artefacto sin Cursos se rechazan sin Wrangler', () => {
  const f = fixtureCursos();
  const noInvocar: EjecutorWrangler = () => assert.fail('No debe invocar Wrangler');
  try {
    const ajenos = [
      { assets: f.configuracion.assets },
      { durable_objects: f.configuracion.durable_objects },
      { version_metadata: { binding: 'CF_VERSION_METADATA' } },
      { vars: { ENTIDAD: 'x' } },
      { routes: [{ pattern: 'faro.example/*' }] },
      { triggers: { crons: [] } },
      { workers_dev: true },
      { compatibility_flags: [] },
      { compatibility_flags: f.configuracion.compatibility_flags },
      { limits: { cpu_ms: 50 } },
    ];
    for (const ajeno of ajenos) {
      writeFileSync(f.cursos.configuracionCursos, bytes({ ...f.configuracionCursos, ...ajeno }));
      for (const solicitud of [f.cursos, f.solicitud]) {
        assert.throws(() => ejecutarVersionesCloudflare(solicitud, noInvocar), /configuracion-incompatible/);
      }
    }
    writeFileSync(f.cursos.configuracionCursos, bytes(f.configuracion));
    assert.throws(() => ejecutarVersionesCloudflare(f.cursos, noInvocar), /configuracion-incompatible/);
    writeFileSync(f.cursos.configuracionCursos, bytes(f.configuracionCursos));
    writeFileSync(f.solicitud.configuracion, bytes(f.configuracionCursos));
    assert.throws(() => ejecutarVersionesCloudflare(f.solicitud, noInvocar), /configuracion-incompatible/);
    writeFileSync(f.solicitud.configuracion, bytes(f.configuracion));
    assert.throws(
      () => ejecutarVersionesCloudflare({ ...f.cursos, configuracionCursos: f.solicitud.configuracion }, noInvocar),
      /entrada-invalida/,
    );
    for (const servicio of [undefined, 'unificado']) {
      assert.throws(() => ejecutarVersionesCloudflare({ ...f.cursos, servicio }, noInvocar), /entrada-invalida/);
    }
  } finally {
    f.limpiar();
  }
  const sin = fixtureCursos(false);
  try {
    assert.throws(
      () => ejecutarVersionesCloudflare(sin.cursos, () => assert.fail('No debe invocar Wrangler')),
      /artefacto-invalido/,
    );
  } finally {
    sin.limpiar();
  }
});

test('pareja de Workers: el binding CURSOS del principal nombra al de Cursos, con otro nombre, o nada se sube', () => {
  const f = fixtureCursos();
  const noInvocar: EjecutorWrangler = () => assert.fail('No debe invocar Wrangler');
  try {
    const parejas: [Record<string, unknown>, Record<string, unknown>][] = [
      [
        { ...f.configuracion, services: [{ binding: 'CURSOS', service: 'faro' }] },
        { ...f.configuracionCursos, name: 'faro' },
      ],
      [{ ...f.configuracion, services: undefined }, f.configuracionCursos],
      [{ ...f.configuracion, services: [] }, f.configuracionCursos],
      [{ ...f.configuracion, services: [{ binding: 'CURSOS', service: 'otro-cursos' }] }, f.configuracionCursos],
      [{ ...f.configuracion, services: [{ binding: 'OTRO', service: 'faro-cursos' }] }, f.configuracionCursos],
    ];
    for (const [principal, cursos] of parejas) {
      writeFileSync(f.solicitud.configuracion, bytes(principal));
      writeFileSync(f.cursos.configuracionCursos, bytes(cursos));
      for (const solicitud of [f.cursos, { ...f.solicitud, operacion: 'estado' }]) {
        assert.throws(() => ejecutarVersionesCloudflare(solicitud, noInvocar), /configuracion-incompatible/);
      }
    }
    writeFileSync(f.solicitud.configuracion, bytes(f.configuracion));
    writeFileSync(f.cursos.configuracionCursos, bytes(f.configuracionCursos));
    const subida = ejecutarVersionesCloudflare(f.cursos, (orden) =>
      salida(orden, 'log', { ...evento('version-upload'), worker_name: 'faro-cursos' }),
    );
    assert.equal(subida.servicio, 'cursos');
  } finally {
    f.limpiar();
  }
});
function efectoDe(accion: () => unknown): string {
  try {
    accion();
  } catch (error) {
    assert.ok(error instanceof ErrorVersionesCloudflare);
    return `${error.codigo}:${error.efecto}`;
  }
  return assert.fail('Se esperaba un fallo');
}
test('un fallo antes de lanzar la orden que cambia Cloudflare declara que no hubo efecto', () => {
  const f = fixture();
  const desplegar = { ...f.solicitud, operacion: 'desplegar', versionId: VERSION, anteriorDeploymentId: ANTERIOR };
  try {
    writeFileSync(f.solicitud.configuracionCursos, bytes({ ...f.configuracionCursos, name: 'faro' }));
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare(f.solicitud, () => assert.fail('No debe invocar Wrangler'))),
      'configuracion-incompatible:ninguno',
    );
    writeFileSync(f.solicitud.configuracionCursos, bytes(f.configuracionCursos));
    const otro = (orden: OrdenWrangler) => salida(orden, deployment(DEPLOYMENT));
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare(desplegar, otro)),
      'deployment-distinto:ninguno',
    );
  } finally {
    f.limpiar();
  }
});
test('sin una escritura, la migración pendiente es un rechazo explícito', () => {
  const f = fixture();
  const desplegar = { ...f.solicitud, operacion: 'desplegar', versionId: VERSION, anteriorDeploymentId: ANTERIOR };
  try {
    const migracion = (orden: OrdenWrangler) => {
      salida(orden, null);
      writeFileSync(`${orden.ndjson}.fallo`, 'lectura sin-fallo-http', { mode: PRIVADO });
      writeFileSync(orden.stderr, 'This Worker has a pending Durable Object migration, which cannot be applied by');
      return { status: 1 };
    };
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare(f.solicitud, migracion)),
      'configuracion-incompatible:rechazado',
    );
    const fallo = (orden: OrdenWrangler) => {
      salida(orden, null);
      return { status: 1 };
    };
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare(f.solicitud, fallo)),
      'wrangler-incierto:incierto',
    );
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare(f.solicitud, () => ({ status: null }))),
      'wrangler-incierto:incierto',
    );
    const sinRegistro = (orden: OrdenWrangler) => salida(orden, 'ok');
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare(f.solicitud, sinRegistro)),
      'resultado-invalido:incierto',
    );
    let llamada = 0;
    const despliegaSinEstado = (orden: OrdenWrangler) => (llamada++ === 0 ? salida(orden, PREVIO) : { status: null });
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare(desplegar, despliegaSinEstado)),
      'wrangler-incierto:incierto',
    );
  } finally {
    f.limpiar();
  }
});

test('el rechazo de lectura requiere evidencia privada previa a toda escritura', () => {
  const f = fixture();
  const panel = 'Unable to fetch bindings, routes, or services metadata from the dashboard';
  const migracion = 'This Worker has a pending Durable Object migration, which cannot be applied by';
  const rechazo = 'configuracion-incompatible:rechazado';
  const incierto = 'wrangler-incierto:incierto';
  try {
    const comprobar = (marca: string, mensaje = panel, status = 1) =>
      efectoDe(() =>
        ejecutarVersionesCloudflare(f.solicitud, (orden) => {
          salida(orden, null);
          writeFileSync(orden.stderr, mensaje);
          if (marca) {
            writeFileSync(`${orden.ndjson}.fallo`, marca, { mode: PRIVADO });
          }
          return { status };
        }),
      );
    const denegada = 'lectura dominios GET 403 http';
    assert.equal(comprobar(denegada), rechazo);
    assert.equal(comprobar('lectura rutas GET 401 http'), rechazo);
    assert.equal(comprobar(denegada, 'otro fallo'), incierto);
    assert.equal(comprobar(denegada, panel, 2), incierto);
    assert.equal(comprobar(''), incierto);
    assert.equal(comprobar('', migracion), incierto);
    assert.equal(comprobar('dominios GET 403 http'), incierto);
    assert.equal(comprobar('lectura dominios GET 503 http'), incierto);
    assert.equal(comprobar('lectura dominios GET 0 plazo'), incierto);
    assert.equal(comprobar('versiones POST 403 http', migracion), incierto);
    assert.equal(comprobar('lectura versiones POST 403 http'), incierto);
    assert.equal(comprobar('lectura sin-fallo-http'), incierto);
  } finally {
    f.limpiar();
  }
});

test('una respuesta que no cabe es incierta si la orden ya se lanzó', () => {
  const grande = { version: 1, resultado: { relleno: 'x'.repeat(MAX_SALIDA_RESPUESTA) } } as unknown as Parameters<
    typeof respuestaAcotada
  >[0];
  assert.equal(
    efectoDe(() => respuestaAcotada(grande, true)),
    'resultado-invalido:incierto',
  );
  assert.equal(
    efectoDe(() => respuestaAcotada(grande, false)),
    'resultado-invalido:ninguno',
  );
  const pequena = { version: 1 } as unknown as Parameters<typeof respuestaAcotada>[0];
  assert.equal(respuestaAcotada(pequena, true), pequena);
});
test('el estado de un Worker se lee sin el artefacto, con la pareja comprobada; las demás operaciones lo exigen', () => {
  const f = fixture();
  const sin = { ...f.solicitud, operacion: 'estado', artefacto: null };
  try {
    rmSync(f.artefacto, { recursive: true, force: true });
    for (const servicio of ['principal', 'cursos'] as const) {
      const resultado = ejecutarVersionesCloudflare({ ...sin, servicio }, (orden) => {
        const copia = JSON.parse(readFileSync(join(orden.cwd, 'wrangler.json'), 'utf8'));
        assert.ok(String(copia.main).startsWith(join(orden.cwd, 'sin-artefacto')));
        comprobarArgumentos(orden, ['deployments', 'status', '--json']);
        return salida(orden, deployment());
      });
      assert.equal(resultado.artefacto, null);
      assert.deepEqual(resultado.resultado, {
        deploymentId: ANTERIOR,
        versiones: [{ versionId: VERSION, porcentaje: 100 }],
      });
    }
    writeFileSync(f.solicitud.configuracionCursos, bytes({ ...f.configuracionCursos, name: 'faro' }));
    assert.throws(
      () => ejecutarVersionesCloudflare(sin, () => assert.fail('No debe invocar Wrangler')),
      /configuracion-incompatible/,
    );
    for (const operacion of ['subir', 'versiones']) {
      assert.throws(
        () => ejecutarVersionesCloudflare({ ...sin, operacion }, () => assert.fail('No debe invocar Wrangler')),
        /entrada-invalida/,
      );
    }
  } finally {
    f.limpiar();
  }
});

function perfilesHistoricos(f: ReturnType<typeof fixture>): PerfilEntorno {
  const { vars: _variables, secrets: _secretos, ...principal } = f.configuracion;
  return { principal, cursos: f.configuracionCursos };
}
function guardarPerfiles(f: ReturnType<typeof fixture>, perfiles: PerfilEntorno): void {
  writeFileSync(f.solicitud.configuracion, bytes(perfiles.principal), { mode: PRIVADO });
  writeFileSync(f.solicitud.configuracionCursos, bytes(perfiles.cursos), { mode: PRIVADO });
}
function perfilEnviado(orden: OrdenWrangler): Record<string, unknown> {
  return JSON.parse(readFileSync(join(orden.cwd, 'wrangler.json'), 'utf8'));
}

test('la entrega compacta sube con ambos perfiles derivados o previamente instalados y aísla los activos por rol', (t) => {
  const f = fixture(true, 2);
  t.after(f.limpiar);
  const originales = perfilesHistoricos(f);
  const instalados = perfilRuntimeDeInstalacion(originales);
  for (const perfiles of [originales, instalados]) {
    guardarPerfiles(f, perfiles);
    const antes = [f.solicitud.configuracion, f.solicitud.configuracionCursos].map((ruta) => readFileSync(ruta));
    for (const servicio of ['principal', 'cursos'] as const) {
      const resultado = ejecutarVersionesCloudflare({ ...f.solicitud, servicio }, (orden) => {
        const copia = perfilEnviado(orden);
        const { assets, main, base_dir, ...resto } = copia;
        const { assets: declarados, main: _main, base_dir: _base, ...esperado } = instalados[servicio];
        assert.deepEqual(resto, esperado);
        const carpeta = servicio === 'principal' ? 'worker' : 'worker-cursos';
        assert.equal(main, join(f.artefacto, carpeta, 'worker.mjs'));
        assert.equal(base_dir, join(f.artefacto, carpeta));
        const montados = join(orden.cwd, 'assets');
        assert.deepEqual(assets, { ...(declarados as object), directory: montados });
        const paquete = f.solicitud.artefacto.huellaPaquete;
        const bloque = `_faro-paquete-interno/${paquete}/paquete-0.bin`;
        assert.deepEqual(readFileSync(join(montados, bloque)), f.archivos.get(`runtime/${servicio}/${bloque}`));
        assert.equal(existsSync(join(montados, 'index.html')), servicio === 'principal');
        comprobarArgumentos(orden, ['versions', 'upload', '--no-bundle', '--keep-vars']);
        return salida(orden, null, { ...evento('version-upload'), worker_name: copia.name });
      });
      assert.deepEqual(resultado.resultado, { versionId: VERSION });
    }
    assert.deepEqual(
      [f.solicitud.configuracion, f.solicitud.configuracionCursos].map((ruta) => readFileSync(ruta)),
      antes,
    );
  }
});

test('la derivación corta perfiles mixtos, cuentas ajenas, autoridad incrustada e historial no reproducible', (t) => {
  const f = fixture(true, 2);
  t.after(f.limpiar);
  const originales = perfilesHistoricos(f);
  const instalados = perfilRuntimeDeInstalacion(originales);
  const inesperado = () => assert.fail('Ya rechazado: Wrangler no se debe invocar');
  for (const alternativa of [
    { ...originales, cursos: instalados.cursos },
    { ...originales, cursos: { ...originales.cursos, account_id: ID_NAMESPACE } },
    { ...originales, cursos: { ...originales.cursos, name: 'cursos-ajeno' } },
    { ...originales, principal: { ...originales.principal, vars: { SECRETO: 'incrustado' } } },
    { ...originales, principal: { ...originales.principal, vars: { FARO_PORTAL_PUBLICO: 'quizá' } } },
    { ...originales, principal: { ...originales.principal, secrets: { required: ['INCRUSTADO'] } } },
    { ...originales, principal: { ...originales.principal, migrations: [] } },
    {
      ...originales,
      principal: {
        ...originales.principal,
        migrations: [{ tag: 'faro-calculo-sqlite-v1', new_sqlite_classes: ['AccesoPublicoDurable'] }],
      },
    },
  ]) {
    guardarPerfiles(f, alternativa);
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare(f.solicitud, inesperado)),
      'configuracion-incompatible:ninguno',
    );
  }
  const sinArtefacto = { ...f.solicitud, operacion: 'estado', artefacto: null };
  guardarPerfiles(f, { ...instalados, principal: { ...instalados.principal, vars: null } });
  assert.equal(
    efectoDe(() => ejecutarVersionesCloudflare(sinArtefacto, inesperado)),
    'configuracion-incompatible:ninguno',
  );
  guardarPerfiles(f, originales);
  const archivo = join(f.padre, 'cuenta-ajena.json');
  writeFileSync(archivo, bytes(sinArtefacto), { mode: PRIVADO });
  const ruta = fileURLToPath(new URL('../../herramientas/cloudflare/versiones.ts', import.meta.url));
  const r = spawnSync(process.execPath, [ruta, archivo], {
    env: { CLOUDFLARE_ACCOUNT_ID: ID_NAMESPACE },
    timeout: PLAZO_MS,
    encoding: 'utf8',
  });
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, '{"version":1,"error":"configuracion-incompatible","efecto":"ninguno"}\n');
  assert.equal(r.stderr, '');
});

test('dos observaciones tras perder la subida usan la misma pareja y el rollback promueve el paquete compacto anterior', (t) => {
  const anterior = fixture(true, 2);
  const nuevo = fixture(true, 2, 2);
  t.after(anterior.limpiar);
  t.after(nuevo.limpiar);
  guardarPerfiles(anterior, perfilesHistoricos(anterior));
  guardarPerfiles(nuevo, perfilesHistoricos(nuevo));
  assert.notEqual(anterior.solicitud.artefacto.huellaPaquete, nuevo.solicitud.artefacto.huellaPaquete);
  for (const servicio of ['cursos', 'principal'] as const) {
    const nueva = { ...nuevo.solicitud, servicio };
    const ordenes: string[] = [];
    let nombre: unknown;
    assert.equal(
      efectoDe(() =>
        ejecutarVersionesCloudflare(nueva, (orden) => {
          comprobarArgumentos(orden, ['versions', 'upload', '--no-bundle', '--keep-vars']);
          ordenes.push('subir');
          const copia = perfilEnviado(orden);
          assert.ok(copia.durable_objects && copia.assets);
          nombre = copia.name;
          return { status: null };
        }),
      ),
      'wrangler-incierto:incierto',
    );
    for (const intento of ['2', '3']) {
      const comprobada = ejecutarVersionesCloudflare({ ...nueva, operacion: 'versiones' }, (orden) => {
        ordenes.push(intento);
        comprobarArgumentos(orden, ['versions', 'list', '--json']);
        assert.equal(perfilEnviado(orden).name, nombre);
        return salida(orden, [
          {
            id: VERSION,
            annotations: { 'workers/tag': INTENCION, 'workers/message': nueva.artefacto.sha256Artefacto },
          },
        ]);
      });
      assert.deepEqual(comprobada.resultado, {
        versiones: [{ versionId: VERSION, tag: INTENCION, message: nueva.artefacto.sha256Artefacto }],
      });
    }
    assert.deepEqual(ordenes, ['subir', '2', '3']);
    comprobarRollbackCompacto(anterior, servicio, nombre);
  }
});

function comprobarRollbackCompacto(
  anterior: ReturnType<typeof fixture>,
  servicio: 'principal' | 'cursos',
  nombre: unknown,
): void {
  const rollback = {
    ...anterior.solicitud,
    servicio,
    operacion: 'desplegar',
    versionId: ANTERIOR,
    anteriorDeploymentId: VERSION,
  };
  let desplegado = false;
  const vuelve = ejecutarVersionesCloudflare(rollback, (orden) => {
    assert.equal(perfilEnviado(orden).name, nombre);
    if (orden.argumentos[0] === 'deployments') {
      return salida(orden, desplegado ? deployment(DEPLOYMENT, ANTERIOR) : deployment(VERSION, VERSION));
    }
    comprobarArgumentos(orden, ['versions', 'deploy', `${ANTERIOR}@100%`, '--yes']);
    desplegado = true;
    return salida(orden, null, { ...evento('version-deploy', DEPLOYMENT), worker_name: nombre });
  });
  assert.deepEqual(vuelve.resultado, {
    deploymentId: DEPLOYMENT,
    versiones: [{ versionId: ANTERIOR, porcentaje: 100 }],
  });
  assert.equal(desplegado, true);
}

test('la pareja v1 derivada rechaza la migración pendiente de cada Worker sin intentar aplicarla', (t) => {
  const f = fixture(true, 2);
  t.after(f.limpiar);
  guardarPerfiles(f, perfilesHistoricos(f));
  for (const servicio of ['principal', 'cursos'] as const) {
    let llamadas = 0;
    const ejecutar: EjecutorWrangler = (orden) => {
      llamadas++;
      comprobarArgumentos(orden, ['versions', 'upload', '--no-bundle', '--keep-vars']);
      writeFileSync(`${orden.ndjson}.fallo`, 'lectura sin-fallo-http', { mode: PRIVADO });
      writeFileSync(
        orden.stderr,
        'This Worker has a pending Durable Object migration, which cannot be applied by versions upload.',
      );
      return { status: 1 };
    };
    assert.equal(
      efectoDe(() => ejecutarVersionesCloudflare({ ...f.solicitud, servicio }, ejecutar)),
      'configuracion-incompatible:rechazado',
    );
    assert.equal(llamadas, 1);
  }
});

function entregaOficialDeRanura(f: ReturnType<typeof fixture>, revisionCodigo = REVISION) {
  const ruta = join(f.artefacto, 'artefacto.json');
  const original = JSON.parse(readFileSync(ruta, 'utf8'));
  const contenido = bytes({ ...original, revisionCodigo, destino: 'oficial' });
  writeFileSync(ruta, contenido);
  return { artefacto: f.artefacto, sha256: sha(contenido) };
}

function probarCotejoPerfiles(
  destino: string,
  perfiles: PerfilEntorno,
  comprobar: (destino: string, perfiles: PerfilEntorno) => void,
): void {
  comprobar(destino, perfiles);
  const otraCuenta = 'a'.repeat(ID_CUENTA.length);
  const ajenos = {
    principal: { ...perfiles.principal, account_id: otraCuenta },
    cursos: { ...perfiles.cursos, account_id: otraCuenta },
  };
  assert.throws(() => comprobar(destino, ajenos), /perfiles/);
}

function comprobarVariablesMontadas(destino: string, conCorreo: boolean, varsPortal?: { FARO_PORTAL_PUBLICO: string }) {
  for (const recurso of ['principal/A', 'principal/B', 'cursos']) {
    const config = JSON.parse(readFileSync(join(destino, recurso, 'wrangler.json'), 'utf8'));
    const activo = conCorreo && recurso !== 'cursos';
    assert.deepEqual(config.send_email, activo ? [{ name: 'AVISOS_CORREO' }] : undefined);
    assert.deepEqual(
      config.vars,
      activo ? { ...varsPortal, FARO_AVISO_REMITENTE: 'alertas@avisos.faroapp.org' } : undefined,
    );
  }
}

test('el montaje conserva el acceso elegido y el correo de producción en ambos principales', async (t) => {
  const { prepararDosRanuras, comprobarPerfilesDosRanuras } = await import(
    '../../herramientas/cloudflare/dos-ranuras.ts'
  );
  const f = fixture(true, 2);
  t.after(f.limpiar);
  const A = entregaOficialDeRanura(f);
  const base = perfilesHistoricos(f);
  for (const [nombre, dominio, configurado, portal] of [
    ['produccion', 'faroapp.org', true, 'si'],
    ['produccion-cerrada', 'faroapp.org', true, 'no'],
    ['sin-interruptor', 'faroapp.org', true, undefined],
    ['ensayo', 'ejemplo.invalid', false, undefined],
  ] as const) {
    const varsPortal = portal ? { FARO_PORTAL_PUBLICO: portal } : undefined;
    const principal = {
      ...base.principal,
      routes: [{ pattern: dominio, custom_domain: true }],
      ...(varsPortal && { vars: varsPortal }),
    };
    const perfiles = { ...base, principal };
    const destino = join(f.padre, nombre);
    prepararDosRanuras({ A, B: A, perfiles, destino });
    comprobarPerfilesDosRanuras(destino, perfiles);
    comprobarVariablesMontadas(destino, configurado, varsPortal);
    if (configurado) {
      const distinto = {
        ...principal,
        send_email: [{ name: 'AVISOS_CORREO', destination_address: 'a@ejemplo.invalid' }],
      };
      assert.throws(() => comprobarPerfilesDosRanuras(destino, { ...perfiles, principal: distinto }));
    }
  }
});

test('la pareja oficial conserva código, datos y dos selectores reproducibles para una sola instalación', async (t) => {
  const { prepararDosRanuras, verificarDosRanuras, comprobarPerfilesDosRanuras } = await import(
    '../../herramientas/cloudflare/dos-ranuras.ts'
  );
  const a = fixture(true, 2);
  const b = fixture(true, 2, 2);
  t.after(() => {
    a.limpiar();
    b.limpiar();
  });
  const historicos = perfilesHistoricos(a);
  const perfiles = perfilRuntimeDeInstalacion(historicos);
  const A = entregaOficialDeRanura(a);
  const B = entregaOficialDeRanura(b);
  const destino = join(a.padre, 'pareja');
  const pareja = prepararDosRanuras({ A, B, perfiles: historicos, destino });
  assert.deepEqual(verificarDosRanuras(destino, pareja.sha256Pareja), pareja);
  probarCotejoPerfiles(destino, historicos, comprobarPerfilesDosRanuras);
  comprobarPerfilesDosRanuras(destino, perfiles);
  assert.notEqual(pareja.ranuras.A.huellaPaquete, pareja.ranuras.B.huellaPaquete);
  const principal = JSON.parse(readFileSync(join(destino, 'principal/A/wrangler.json'), 'utf8'));
  assert.deepEqual(principal.rules.at(-1), { type: 'ESModule', globs: ['**/*.mjs'], fallthrough: true });
  assert.deepEqual(principal.durable_objects, perfiles.principal.durable_objects);
  assert.deepEqual(principal.migrations, perfiles.principal.migrations);
  assert.deepEqual(
    principal.services.map(({ entrypoint }: { entrypoint: string }) => entrypoint),
    ['ServicioA', 'ServicioB'],
  );
  assert.equal(principal.assets.run_worker_first, true);
  assert.equal(principal.routes, undefined);
  assert.equal(existsSync(join(destino, 'cursos/assets/A/assets/index.html')), false);
  assert.deepEqual(
    readFileSync(join(destino, 'principal/A/assets/B/assets/index.html')),
    b.archivos.get('web/index.html'),
  );
  const bIntentado = entregaOficialDeRanura(b, REVISION_AJENA);
  assert.throws(
    () => prepararDosRanuras({ A, B: bIntentado, perfiles, destino: join(a.padre, 'revisiones-distintas') }),
    /compartir revisión/,
  );
  writeFileSync(join(destino, 'principal/A/worker/selector.mjs'), "export const ranuraActiva = 'B';\n");
  assert.throws(() => verificarDosRanuras(destino, pareja.sha256Pareja));
});

function probarErroresSubida(
  subirRecursoRanuras: typeof import('../../herramientas/cloudflare/subir-ranuras.ts').subirRecursoRanuras,
  solicitud: Record<string, unknown>,
): void {
  let invocaciones = 0;
  assert.throws(() =>
    subirRecursoRanuras({ ...solicitud, sha256Pareja: '0'.repeat(REVISION.length + 24) }, () => {
      invocaciones++;
      return { status: 0 };
    }),
  );
  assert.equal(invocaciones, 0);
  assert.throws(
    () =>
      subirRecursoRanuras(solicitud, () => {
        invocaciones++;
        return { status: 1 };
      }),
    (error: unknown) => error instanceof ErrorVersionesCloudflare && error.efecto === 'incierto',
  );
  assert.equal(invocaciones, 1);
}

test('la subida por recurso fija pareja, perfiles y una identidad de inventario por fase', async (t) => {
  const { prepararDosRanuras } = await import('../../herramientas/cloudflare/dos-ranuras.ts');
  const { subirRecursoRanuras } = await import('../../herramientas/cloudflare/subir-ranuras.ts');
  const a = fixture(true, 2);
  const b = fixture(true, 2, 2);
  t.after(() => {
    a.limpiar();
    b.limpiar();
  });
  const perfiles = perfilesHistoricos(a);
  const destino = join(a.padre, 'pareja-subida');
  const pareja = prepararDosRanuras({ A: entregaOficialDeRanura(a), B: entregaOficialDeRanura(b), perfiles, destino });
  const configuracion = join(a.padre, 'perfil-principal-original.json');
  const configuracionCursos = join(a.padre, 'perfil-cursos-original.json');
  writeFileSync(configuracion, bytes(perfiles.principal), { mode: PRIVADO });
  writeFileSync(configuracionCursos, bytes(perfiles.cursos), { mode: PRIVADO });
  const solicitud = {
    version: 1,
    montaje: destino,
    sha256Pareja: pareja.sha256Pareja,
    intencionId: INTENCION,
    configuracion,
    configuracionCursos,
    recurso: 'principal/A',
  };
  const subidas: string[] = [];
  for (const recurso of ['principal/A', 'principal/B', 'cursos'] as const) {
    const resultado = subirRecursoRanuras({ ...solicitud, recurso }, (orden) => {
      comprobarArgumentos(orden, ['versions', 'upload', '--no-bundle', '--keep-vars', '--tag', INTENCION, '--message']);
      assert.equal(orden.argumentos[7], pareja.recursos[recurso].sha256Inventario);
      assert.equal(orden.entorno.CLOUDFLARE_ENV, undefined);
      subidas.push(recurso);
      const nombre = recurso === 'cursos' ? perfiles.cursos.name : perfiles.principal.name;
      return salida(orden, null, { ...evento('version-upload'), worker_name: nombre });
    });
    assert.equal(resultado.versionId, VERSION);
    assert.equal(resultado.sha256Inventario, pareja.recursos[recurso].sha256Inventario);
  }
  assert.deepEqual(subidas, ['principal/A', 'principal/B', 'cursos']);
  assert.notEqual(pareja.recursos['principal/A'].sha256Inventario, pareja.recursos['principal/B'].sha256Inventario);
  probarErroresSubida(subirRecursoRanuras, solicitud);
});

test('la lectura del selector consulta el Worker y UUID exactos sin aceptar módulos ambiguos', async (t) => {
  const { leerSelectorVersion } = await import('../../herramientas/cloudflare/leer-selector-version.ts');
  const f = fixture(true, 2);
  t.after(f.limpiar);
  const tokenAnterior = process.env.CLOUDFLARE_API_TOKEN;
  process.env.CLOUDFLARE_API_TOKEN = 'token-sintetico';
  t.after(() => {
    if (tokenAnterior === undefined) {
      delete process.env.CLOUDFLARE_API_TOKEN;
    } else {
      process.env.CLOUDFLARE_API_TOKEN = tokenAnterior;
    }
  });
  const solicitud = {
    configuracion: f.solicitud.configuracion,
    configuracionCursos: f.solicitud.configuracionCursos,
    versionId: VERSION,
  };
  const selector = "export const ranuraActiva = 'B';\n";
  const modulo = { name: 'selector.mjs', content_base64: Buffer.from(selector).toString('base64') };
  const urls: string[] = [];
  let duplicado = false;
  const pedir: typeof fetch = async (url, opciones) => {
    const ruta = String(url);
    urls.push(ruta);
    assert.equal(opciones?.redirect, 'manual');
    assert.equal(new Headers(opciones?.headers).get('authorization'), 'Bearer token-sintetico');
    if (!ruta.includes('/versions/')) {
      return Response.json({
        success: true,
        result: [{ name: f.configuracion.name, id: ID_NAMESPACE }],
        result_info: { page: 1, total_pages: 1 },
      });
    }
    assert.ok(ruta.includes(`/versions/${VERSION}?include=modules`));
    return Response.json({ success: true, result: { id: VERSION, modules: duplicado ? [modulo, modulo] : [modulo] } });
  };
  const resultado = await leerSelectorVersion(solicitud, pedir);
  assert.equal(resultado.versionId, VERSION);
  assert.equal(resultado.selector, selector);
  assert.equal(resultado.sha256Selector, sha(Buffer.from(selector)));
  assert.equal(urls.length, 2);
  duplicado = true;
  await assert.rejects(() => leerSelectorVersion(solicitud, pedir));
});
