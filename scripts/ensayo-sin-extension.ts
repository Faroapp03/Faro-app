import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ejecutar, orden } from '../herramientas/comun/opciones.ts';
import { EXTENSIONES } from '../src/plataforma/extensiones.ts';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const REGISTRO = 'src/plataforma/extensiones-instaladas.ts';
const ENLAZADAS = new Set(['node_modules', '.venv']);
const SIN_COPIAR = new Set([...ENLAZADAS, 'dist']);
const REVISION = /^[0-9a-f]{40}$/u;
const TASKPOLICY = '/usr/sbin/taskpolicy';
const PLAZO_GIT_MS = 10_000;
const PLAZO_PASO_MS = 3_600_000;
const MILISEGUNDOS = 1000;
const CONTEXTO = 48;
const USO =
  'npm run ensayo:sin-extension -- [--extension <id>] [--destino <carpeta>] [--revision <sha>] [--sin-navegadores] ' +
  '[--sin-banco]';

export const REFERENCIA_DEL_BANCO = Object.freeze({
  huella: '77cc344c907ede636c3ace82b0ce501af17473e2618d6d09371c37efdf721d7e',
  origen: 'original',
  comparable: true,
});

const CONTRATO_HEREDADO: readonly { archivo: RegExp; antes: string; despues: string }[] = [
  { archivo: /^web\/(?:administracion|idiomas)\/.+\.js$/u, antes: 'panel.recorrido', despues: '-retirada' },
];
const DE_TEXTO = /\.(?:[cm]?js|html|css|json|txt|svg|webmanifest|xml)$/u;

export interface ExtensionDelRegistro {
  readonly id: string;
  readonly entrada: string;
}

export interface ExtensionRetirable {
  readonly id: string;
  readonly carpeta: string;
}

interface Paso {
  readonly nombre: string;
  readonly orden: string;
  readonly salida: number | null;
  readonly segundos: number;
  readonly registro: string;
}

const dentro = (padre: string, hijo: string): boolean => {
  const ruta = relative(padre, hijo);
  return ruta === '' || !(ruta === '..' || ruta.startsWith(`..${sep}`) || isAbsolute(ruta));
};

function real(ruta: string): string {
  return realpathSync(resolve(ruta));
}

export function destinoDelEnsayo(origen: string, destino: string): string {
  const absoluto = resolve(destino);
  const final = join(real(dirname(absoluto)), basename(absoluto));
  const raiz = real(origen);
  if (dentro(raiz, final) || dentro(final, raiz)) {
    throw new Error(`El destino ${final} no puede estar dentro de la instalación ${raiz} ni contenerla`);
  }
  const estado = lstatSync(final, { throwIfNoEntry: false });
  if (estado && !(estado.isDirectory() && !estado.isSymbolicLink() && readdirSync(final).length === 0)) {
    throw new Error(`El destino ${final} ya existe y no es una carpeta vacía`);
  }
  return final;
}

export function prepararCopia(origen: string, destino: string): string {
  const final = destinoDelEnsayo(origen, destino);
  const raiz = real(origen);
  const copia = join(final, 'raiz');
  mkdirSync(copia, { recursive: true });
  for (const nombre of readdirSync(raiz)) {
    if (ENLAZADAS.has(nombre) && existsSync(join(raiz, nombre))) {
      symlinkSync(real(join(raiz, nombre)), join(copia, nombre));
    } else if (!SIN_COPIAR.has(nombre)) {
      const copiado = spawnSync('cp', ['-pRP', join(raiz, nombre), join(copia, nombre)], { encoding: 'utf8' });
      if (copiado.status !== 0) {
        throw new Error(`No se pudo copiar ${nombre}: ${copiado.stderr || String(copiado.error)}`);
      }
    }
  }
  return copia;
}

const escapar = (texto: string): string => texto.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');

export function retirable({ id, entrada }: ExtensionDelRegistro): ExtensionRetirable {
  const barra = entrada.indexOf('/');
  if (barra <= 0) {
    throw new Error(`La extensión «${id}» no tiene su entrada (${entrada}) dentro de una carpeta propia de la web`);
  }
  return { id, carpeta: `web/${entrada.slice(0, barra)}` };
}

export function elegirExtension(
  extensiones: readonly ExtensionDelRegistro[],
  id?: string,
): { extension: ExtensionRetirable; aviso?: string } {
  const instaladas = extensiones.map(({ id: instalada }) => instalada).join(', ');
  if (!extensiones.length) {
    throw new Error(`No hay ninguna extensión instalada en ${REGISTRO}: no hay retirada que ensayar`);
  }
  if (id !== undefined) {
    const pedida = extensiones.find((extension) => extension.id === id);
    if (!pedida) {
      throw new Error(`La extensión «${id}» no está instalada; las instaladas son: ${instaladas}`);
    }
    return { extension: retirable(pedida) };
  }
  const [unica, ...otras] = extensiones;
  if (!unica || otras.length) {
    throw new Error(`Hay varias extensiones instaladas (${instaladas}): indica cuál con --extension <id>`);
  }
  return {
    extension: retirable(unica),
    aviso: `Se ensaya la retirada de la única extensión instalada, «${unica.id}».`,
  };
}

function lineaDelRegistro(carpeta: string): RegExp {
  return new RegExp(`^export \\{ \\w+ \\} from '\\.\\./\\.\\./${escapar(carpeta)}/servidor/extension\\.ts';$`, 'u');
}

export function retirarExtension(
  copia: string,
  origen: string,
  { carpeta: relativa }: ExtensionRetirable,
): { carpeta: string; registro: string; linea: string } {
  const raiz = real(copia);
  if (dentro(real(origen), raiz) || dentro(raiz, real(origen))) {
    throw new Error(`La retirada solo se ensaya en una copia aparte, no en ${raiz}`);
  }
  const carpeta = join(raiz, relativa);
  const estado = lstatSync(carpeta, { throwIfNoEntry: false });
  if (!(estado?.isDirectory() && !estado.isSymbolicLink() && dentro(raiz, carpeta) && carpeta !== raiz)) {
    throw new Error(`La copia no tiene la carpeta ${relativa}`);
  }
  const registro = join(raiz, REGISTRO);
  const lineas = readFileSync(registro, 'utf8').split('\n');
  const patron = lineaDelRegistro(relativa);
  const suyas = lineas.filter((linea) => patron.test(linea));
  if (suyas.length !== 1 || suyas[0] === undefined) {
    throw new Error(`${REGISTRO} debe tener exactamente una línea que exporte ${relativa}/servidor/extension.ts`);
  }
  rmSync(carpeta, { recursive: true });
  writeFileSync(registro, lineas.filter((linea) => !patron.test(linea)).join('\n'));
  return { carpeta: relativa, registro: REGISTRO, linea: suyas[0] };
}

function archivosDe(carpeta: string, base = carpeta): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name);
    return entrada.isDirectory() ? archivosDe(ruta, base) : [relative(base, ruta).split('\\').join('/')];
  });
}

function citaDe(texto: string, indice: number, largo: number): string {
  const desde = Math.max(0, indice - CONTEXTO);
  return texto.slice(desde, indice + largo + CONTEXTO).replace(/\s+/gu, ' ');
}

function patronesDe({ id, carpeta }: ExtensionRetirable): readonly RegExp[] {
  return [new RegExp(`\\b${escapar(basename(carpeta))}/`, 'gu'), new RegExp(`\\.${escapar(id)}\\b`, 'gu')];
}

function fugasDelTexto(archivo: string, texto: string, patrones: readonly RegExp[]): string[] {
  const heredada = (indice: number, largo: number) =>
    CONTRATO_HEREDADO.some(
      ({ archivo: suyo, antes, despues }) =>
        suyo.test(archivo) &&
        texto.slice(indice - antes.length, indice) === antes &&
        texto.slice(indice + largo, indice + largo + despues.length) === despues,
    );
  return patrones.flatMap((patron) =>
    [...texto.matchAll(patron)]
      .filter((encontrada) => !heredada(encontrada.index, encontrada[0].length))
      .map((encontrada) => `${archivo}: …${citaDe(texto, encontrada.index, encontrada[0].length)}…`),
  );
}

export function fugasDeLaExtension(salida: string, extension: ExtensionRetirable): string[] {
  const patrones = patronesDe(extension);
  const deSuCarpeta = new RegExp(`(?:^|/)${escapar(basename(extension.carpeta))}(?:/|$)`, 'u');
  return archivosDe(salida)
    .sort()
    .flatMap((archivo) => [
      ...(deSuCarpeta.test(archivo) ? [`${archivo}: archivo de la extensión`] : []),
      ...(DE_TEXTO.test(archivo) ? fugasDelTexto(archivo, readFileSync(join(salida, archivo), 'utf8'), patrones) : []),
    ]);
}

function revisionDeOrigen(): string {
  const git = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], {
    cwd: RAIZ,
    encoding: 'utf8',
    timeout: PLAZO_GIT_MS,
  });
  const revision = git.stdout?.trim() ?? '';
  if (git.status !== 0 || !REVISION.test(revision)) {
    throw new Error('Indica --revision con la revisión de código que se declara (40 caracteres hexadecimales)');
  }
  return revision;
}

function paso(copia: string, informe: string, nombre: string, argumentos: readonly string[]): Paso {
  const registro = join(informe, `${nombre}.log`);
  const descriptor = openSync(registro, 'w');
  const inicio = performance.now();
  const [programa, ...resto] = existsSync(TASKPOLICY) ? [TASKPOLICY, '-b', ...argumentos] : argumentos;
  try {
    const resultado = spawnSync(programa ?? '', resto, {
      cwd: copia,
      stdio: ['ignore', descriptor, descriptor],
      timeout: PLAZO_PASO_MS,
    });
    const segundos = Math.round((performance.now() - inicio) / MILISEGUNDOS);
    console.log(`${nombre}: salida ${resultado.status} en ${segundos} s`);
    return { nombre, orden: argumentos.join(' '), salida: resultado.status, segundos, registro };
  } finally {
    closeSync(descriptor);
  }
}

function comparacionDelBanco(medicion: string) {
  const { base, resultados } = JSON.parse(readFileSync(medicion, 'utf8')) as {
    base: { origen_bancos: string; comparable_con_la_referencia: boolean };
    resultados: { personas: { recorrido: { final: string } }[] }[];
  };
  const huella = createHash('sha256').update(JSON.stringify(resultados)).digest('hex');
  const personas = resultados.flatMap((resultado) => resultado.personas);
  const actual = { huella, origen: base.origen_bancos, comparable: base.comparable_con_la_referencia };
  return {
    ...actual,
    casos: resultados.length,
    personas: personas.length,
    aciertos: personas.filter((persona) => persona.recorrido.final === 'bien').length,
    coincide: JSON.stringify(actual) === JSON.stringify(REFERENCIA_DEL_BANCO),
  };
}

export interface Resultado {
  readonly construida: boolean;
  readonly pasos: readonly Pick<Paso, 'salida'>[];
  readonly fugas: readonly string[];
  readonly bancoPedido: boolean;
  readonly banco?: { readonly coincide: boolean } | undefined;
}

export function ensayoCorrecto({ construida, pasos, fugas, bancoPedido, banco }: Resultado): boolean {
  const bancoCorrecto = !bancoPedido || banco?.coincide === true;
  return construida && pasos.every(({ salida }) => salida === 0) && fugas.length === 0 && bancoCorrecto;
}

interface Opciones {
  readonly extension: ExtensionRetirable;
  readonly destino: string;
  readonly revision: string;
  readonly navegadores: boolean;
  readonly banco: boolean;
}

export const PASOS_DE_COMPROBACION = Object.freeze({
  verificar: '4-verificar',
  fugas: '5-fugas',
  navegadores: '6-navegadores',
  sello: '7-sello',
  banco: '8-banco',
});

export function pasosDeConstruccion(copia: string, revision: string): readonly [string, readonly string[]][] {
  return [
    ['1-comunes', ['npm', 'run', 'comunes:generar']],
    ['2-web-preparar', ['npm', 'run', 'web:preparar']],
    ['3-construir', ['npm', 'run', 'construir', '--', '--revision-codigo', revision, '--destino', join(copia, 'dist')]],
  ];
}

export function regenerarYConstruir(copia: string, informe: string, revision: string): Paso[] {
  const pasos: Paso[] = [];
  for (const [nombre, argumentos] of pasosDeConstruccion(copia, revision)) {
    pasos.push(paso(copia, informe, nombre, argumentos));
    if (pasos.at(-1)?.salida !== 0) {
      break;
    }
  }
  return pasos;
}

function comprobaciones(copia: string, informe: string, opciones: Opciones) {
  const pasos = [paso(copia, informe, PASOS_DE_COMPROBACION.verificar, ['npm', 'run', 'verificar'])];
  const fugas = fugasDeLaExtension(join(copia, 'dist'), opciones.extension);
  writeFileSync(join(informe, `${PASOS_DE_COMPROBACION.fugas}.txt`), fugas.length ? `${fugas.join('\n')}\n` : '');
  if (opciones.navegadores) {
    const salida = join(informe, 'navegadores');
    const artefacto = ['--artefacto', join(copia, 'dist'), '--salida', salida];
    pasos.push(
      paso(copia, informe, PASOS_DE_COMPROBACION.navegadores, ['npm', 'run', 'probar:navegadores', '--', ...artefacto]),
    );
  }
  let banco: ReturnType<typeof comparacionDelBanco> | undefined;
  if (opciones.banco) {
    pasos.push(paso(copia, informe, PASOS_DE_COMPROBACION.sello, ['npm', 'run', 'ocupaciones:comprobar-sello']));
    const medicion = join(informe, 'medicion.json');
    const medir = ['npm', 'run', 'ocupaciones:medir', '--', '--traza', '--salida', medicion];
    pasos.push(paso(copia, informe, PASOS_DE_COMPROBACION.banco, medir));
    banco = existsSync(medicion) ? comparacionDelBanco(medicion) : undefined;
  }
  return { pasos, fugas, banco };
}

function textoDelBanco(pedido: boolean, banco: unknown): string {
  if (!pedido) {
    return 'no pedido';
  }
  return banco ? JSON.stringify(banco) : 'pedido y sin medicion.json';
}

function textoDelInforme(informe: Record<string, unknown>, pasos: readonly Paso[], fugas: readonly string[]): string {
  return [
    `Ensayo sin la extensión «${String(informe.extension)}»: ${informe.correcto ? 'correcto' : 'con fallos'}`,
    `Copia: ${String(informe.copia)} · revisión ${String(informe.revision)}`,
    ...pasos.map((p) => `${p.nombre}: salida ${p.salida} en ${p.segundos} s · ${p.orden}`),
    `Lo servido que nombra la extensión: ${fugas.length}`,
    ...fugas,
    `Banco: ${textoDelBanco(informe.bancoPedido === true, informe.banco)}`,
    '',
  ].join('\n');
}

export function ensayarSinExtension(opciones: Opciones): boolean {
  const final = destinoDelEnsayo(RAIZ, opciones.destino);
  const copia = prepararCopia(RAIZ, final);
  const informe = join(final, 'informe');
  mkdirSync(informe);
  const retirada = retirarExtension(copia, RAIZ, opciones.extension);
  const construccion = regenerarYConstruir(copia, informe, opciones.revision);
  const construida =
    construccion.length === pasosDeConstruccion(copia, opciones.revision).length &&
    construccion.every(({ salida }) => salida === 0);
  const resto = construida ? comprobaciones(copia, informe, opciones) : { pasos: [], fugas: [], banco: undefined };
  const pasos = [...construccion, ...resto.pasos];
  const correcto = ensayoCorrecto({
    construida,
    pasos,
    fugas: resto.fugas,
    bancoPedido: opciones.banco,
    banco: resto.banco,
  });
  const resumen = {
    correcto,
    extension: opciones.extension.id,
    copia,
    revision: opciones.revision,
    retirada,
    pasos,
    fugas: resto.fugas,
    bancoPedido: opciones.banco,
    banco: resto.banco ?? null,
    opciones,
  };
  writeFileSync(join(informe, 'informe.json'), `${JSON.stringify(resumen, null, 2)}\n`);
  writeFileSync(join(informe, 'informe.txt'), textoDelInforme(resumen, pasos, resto.fugas));
  console.log(`Informe: ${join(informe, 'informe.txt')}`);
  return correcto;
}

if (import.meta.main) {
  await ejecutar(() => {
    const { values } = orden(USO).leer({
      options: {
        extension: { type: 'string' },
        destino: { type: 'string' },
        revision: { type: 'string' },
        'sin-navegadores': { type: 'boolean' },
        'sin-banco': { type: 'boolean' },
      },
    });
    const { extension, aviso } = elegirExtension(EXTENSIONES, values.extension);
    if (aviso) {
      console.log(aviso);
    }
    const revision = values.revision ?? revisionDeOrigen();
    if (!REVISION.test(revision)) {
      throw new Error('La revisión debe tener 40 caracteres hexadecimales en minúscula');
    }
    const destino = values.destino ?? mkdtempSync(join(realpathSync(tmpdir()), 'ensayo-sin-extension-'));
    const correcto = ensayarSinExtension({
      extension,
      destino,
      revision,
      navegadores: !values['sin-navegadores'],
      banco: !values['sin-banco'],
    });
    if (!correcto) {
      throw new Error(`La aplicación sin la extensión «${extension.id}» no pasa el ensayo; consulta el informe`);
    }
  }, 'Ensayo sin la extensión');
}
