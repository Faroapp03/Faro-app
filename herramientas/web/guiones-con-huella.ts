import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { BARRERA } from './barrera-publicacion.ts';
import { listar } from './publicados.ts';

export interface GuionConHuella {
  readonly fuente: string;
  readonly prefijo: string;
  readonly paginas: ReadonlySet<string> | null;
}

export const CLASICOS_DE_LA_CABECERA: readonly GuionConHuella[] = [
  { fuente: 'scripts/tema-inicial.js', prefijo: 'tema-inicial', paginas: null },
  { fuente: 'scripts/idioma-inicial.js', prefijo: 'idioma-inicial', paginas: null },
  {
    fuente: 'scripts/inicio-animacion-inicial.js',
    prefijo: 'inicio-animacion-inicial',
    paginas: new Set(['inicio.html']),
  },
];
export const GUIONES_CON_HUELLA: readonly GuionConHuella[] = [BARRERA, ...CLASICOS_DE_LA_CABECERA];

const ATRIBUTO_SRC = /(\ssrc=")([^"]*)(")/gu;
const ORIGEN = 'https://faro.invalid';

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const carpetaDe = ({ fuente }: GuionConHuella): string => posix.dirname(fuente);
const generada = ({ prefijo }: GuionConHuella): RegExp => new RegExp(`^${prefijo}-([a-f0-9]{64})\\.js$`, 'u');

function esCopia(guion: GuionConHuella, ruta: string): boolean {
  return posix.dirname(ruta) === carpetaDe(guion) && generada(guion).test(posix.basename(ruta));
}

export function guionDe(ruta: string): GuionConHuella | undefined {
  return GUIONES_CON_HUELLA.find((guion) => ruta === guion.fuente || esCopia(guion, ruta));
}

export function esGuionConHuella(ruta: string): boolean {
  return guionDe(ruta) !== undefined;
}

export function esClasicoDeLaCabecera(ruta: string): boolean {
  const guion = guionDe(ruta);
  return guion !== undefined && CLASICOS_DE_LA_CABECERA.includes(guion);
}

function rutaDesde(pagina: string, src: string): string | null {
  const url = new URL(src, new URL(pagina, `${ORIGEN}/`));
  return url.origin === ORIGEN ? decodeURIComponent(url.pathname.slice(1)) : null;
}

function referencias(guion: GuionConHuella, pagina: string, html: string): string[] {
  return [...html.matchAll(ATRIBUTO_SRC)]
    .map(([, , src = '']) => rutaDesde(pagina, src))
    .filter((ruta): ruta is string => ruta !== null && (ruta === guion.fuente || esCopia(guion, ruta)));
}

function copias(web: string, guion: GuionConHuella): string[] {
  const carpeta = join(web, carpetaDe(guion));
  return existsSync(carpeta) ? readdirSync(carpeta).filter((archivo) => generada(guion).test(archivo)) : [];
}

function paginasDe(web: string): Map<string, string> {
  return new Map(
    listar('', web)
      .filter((archivo) => archivo.endsWith('.html'))
      .sort()
      .map((pagina) => [pagina, readFileSync(join(web, pagina), 'utf8')]),
  );
}

function estaEnLaWeb(web: string, guion: GuionConHuella, paginas: ReadonlyMap<string, string>): boolean {
  return (
    existsSync(join(web, guion.fuente)) ||
    copias(web, guion).length > 0 ||
    [...paginas.keys()].some((pagina) => guion.paginas?.has(pagina)) ||
    [...paginas].some(([pagina, html]) => referencias(guion, pagina, html).length > 0)
  );
}

function origenDe(web: string, guion: GuionConHuella): string | null {
  if (existsSync(join(web, guion.fuente))) {
    return join(web, guion.fuente);
  }
  const [unica, ...otras] = copias(web, guion);
  return unica !== undefined && otras.length === 0 ? join(web, carpetaDe(guion), unica) : null;
}

export function nombrePublicado(web: string, guion: GuionConHuella): string {
  const origen = origenDe(web, guion);
  if (origen === null) {
    throw new Error(`Falta la fuente de ${guion.fuente}`);
  }
  return `${guion.prefijo}-${sha256(readFileSync(origen))}.js`;
}

function esCopiaValida(web: string, guion: GuionConHuella, nombre: string, bytes: Buffer): boolean {
  const fuente = join(web, guion.fuente);
  return (
    generada(guion).exec(nombre)?.[1] === sha256(bytes) && (!existsSync(fuente) || bytes.equals(readFileSync(fuente)))
  );
}

export function copiaConHuellaAdmitida(pagina: string, ruta: string, web: string): boolean {
  const guion = guionDe(ruta);
  const archivo = join(web, ruta);
  return (
    guion !== undefined &&
    esCopia(guion, ruta) &&
    (guion.paginas === null || guion.paginas.has(pagina)) &&
    existsSync(archivo) &&
    esCopiaValida(web, guion, posix.basename(ruta), readFileSync(archivo))
  );
}

function problemaDeCuantas(guion: GuionConHuella, pagina: string, cuantas: number): string | null {
  const debe = guion.paginas?.has(pagina) === true;
  if ((debe && cuantas !== 1) || cuantas > 1) {
    return `${pagina}: debe cargar ${guion.fuente} una sola vez`;
  }
  return null;
}

export function prepararGuion(web: string, guion: GuionConHuella): void {
  const paginas = paginasDe(web);
  if (!estaEnLaWeb(web, guion, paginas)) {
    return;
  }
  const nombre = nombrePublicado(web, guion);
  const problemas = [...paginas].flatMap(([pagina, html]) => {
    const problema = problemaDeCuantas(guion, pagina, referencias(guion, pagina, html).length);
    return problema === null ? [] : [problema];
  });
  if (problemas.length) {
    throw new Error(problemas.join('\n'));
  }
  const carpeta = join(web, carpetaDe(guion));
  const origen = origenDe(web, guion);
  if (origen !== null && posix.basename(origen) !== nombre) {
    renameSync(origen, join(carpeta, nombre));
  }
  for (const anterior of copias(web, guion).filter((archivo) => archivo !== nombre)) {
    unlinkSync(join(carpeta, anterior));
  }
  for (const [pagina, html] of paginas) {
    const reescrita = html.replace(ATRIBUTO_SRC, (atributo, abre: string, src: string, cierra: string) => {
      const ruta = rutaDesde(pagina, src);
      const delGuion = ruta !== null && (ruta === guion.fuente || esCopia(guion, ruta));
      return delGuion ? `${abre}${src.slice(0, src.lastIndexOf('/') + 1)}${nombre}${cierra}` : atributo;
    });
    if (reescrita !== html) {
      writeFileSync(join(web, pagina), reescrita);
    }
  }
}

export function comprobarGuion(web: string, guion: GuionConHuella): string[] {
  const paginas = paginasDe(web);
  if (!estaEnLaWeb(web, guion, paginas)) {
    return [];
  }
  const problemas: string[] = [];
  if (existsSync(join(web, guion.fuente))) {
    problemas.push(`${guion.fuente}: se publica con su nombre fijo; en la web construida va con su huella`);
  }
  const [nombre, ...otras] = copias(web, guion);
  if (nombre === undefined || otras.length > 0) {
    return [...problemas, `${guion.fuente}: falta su copia con huella o hay más de una`];
  }
  const publicado = `${carpetaDe(guion)}/${nombre}`;
  if (!esCopiaValida(web, guion, nombre, readFileSync(join(web, publicado)))) {
    problemas.push(`${publicado}: no corresponde a su fuente`);
  }
  for (const [pagina, html] of paginas) {
    const cargadas = referencias(guion, pagina, html);
    const problema = problemaDeCuantas(guion, pagina, cargadas.length);
    if (problema !== null) {
      problemas.push(problema);
    }
    if (cargadas.some((ruta) => ruta !== publicado)) {
      problemas.push(`${pagina}: carga ${guion.fuente} por otro nombre que su copia con huella (${publicado})`);
    }
  }
  return problemas;
}

function generadoEnLasFuentes(web: string, guion: GuionConHuella): string[] {
  const paginas = [...paginasDe(web)].filter(([pagina, html]) =>
    referencias(guion, pagina, html).some((ruta) => ruta !== guion.fuente),
  );
  return [
    ...copias(web, guion).map(
      (archivo) => `${carpetaDe(guion)}/${archivo}: la copia con su huella solo existe en la web construida`,
    ),
    ...paginas.map(([pagina]) => `${pagina}: en las fuentes, el guion se carga por su fuente (${guion.fuente})`),
  ];
}

export function prepararGuionesConHuella(web: string): void {
  for (const guion of GUIONES_CON_HUELLA) {
    prepararGuion(web, guion);
  }
}

export function comprobarGuionesConHuella(web: string): string[] {
  return GUIONES_CON_HUELLA.flatMap((guion) => comprobarGuion(web, guion));
}

export function guionesConHuellaEnLasFuentes(web: string): string[] {
  return GUIONES_CON_HUELLA.flatMap((guion) => generadoEnLasFuentes(web, guion));
}
