import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { CARPETAS_PUBLICAS_CON_HUELLA } from '../../../src/plataforma/cabeceras-web.ts';
import type { Extension } from '../../../src/plataforma/extension.ts';
import { EXTENSIONES } from '../../../src/plataforma/extensiones.ts';
import { VARIANTES_RECORRIDO } from '../../../src/plataforma/variantes-recorrido.ts';
import { CARPETA_DEL_MOTOR } from '../carpeta-del-motor.ts';
import { atributo, BLOQUE_DE_GUION, modulosDeLaPagina } from '../grafo-de-paginas.ts';
import { esGuionConHuella } from '../guiones-con-huella.ts';
import { archivosPublicados, SERVICE_WORKER } from '../publicados.ts';

export const PANEL = 'administracion/';
function carpetaConHuella(delMotor: boolean): string {
  const carpetas = CARPETAS_PUBLICAS_CON_HUELLA.filter(
    (carpeta) => carpeta.startsWith(`${CARPETA_DEL_MOTOR}/`) === delMotor,
  );
  const [carpeta] = carpetas;
  if (carpetas.length !== 1 || !carpeta) {
    throw new Error(
      `Las carpetas públicas con huella deben ser una de las páginas y una del motor: ${carpetas.join(', ')}`,
    );
  }
  return carpeta.slice(0, -1);
}

export const TROZOS_DEL_MOTOR = posix.relative(CARPETA_DEL_MOTOR, carpetaConHuella(true));
const PUBLICA = Object.freeze({ id: 'publica', carpeta: carpetaConHuella(false) });
export const ZONA_DEL_PANEL = Object.freeze({ id: 'administracion', carpeta: `${PANEL}js` });

export interface Pagina {
  readonly ruta: string;
  readonly modulos: readonly string[];
}
export interface Zona {
  readonly id: string;
  readonly carpeta: string;
  readonly paginas: readonly Pagina[];
}

function esClasico(archivo: string): boolean {
  return esGuionConHuella(archivo) || archivo === SERVICE_WORKER;
}

export function carpetaDelPaqueteDe(extension: Pick<Extension, 'entrada'>): string {
  return `${extension.entrada.split('/')[0]}/js`;
}

export function zonaDe(ruta: string): { id: string; carpeta: string } {
  if (ruta.startsWith(PANEL)) {
    return ZONA_DEL_PANEL;
  }
  const extension = EXTENSIONES.find(({ entrada }) => ruta.startsWith(`${entrada.split('/')[0]}/`));
  if (!extension) {
    return PUBLICA;
  }
  const variante = VARIANTES_RECORRIDO.find(({ id }) => id === extension.id);
  if (!ruta.endsWith('.html') || variante?.coincide(`/${ruta}`)) {
    return { id: extension.id, carpeta: carpetaDelPaqueteDe(extension) };
  }
  const carpeta = posix.dirname(ruta);
  return { id: carpeta, carpeta: `${carpeta}-js` };
}

export function seEmpaqueta(archivo: string): boolean {
  return archivo.endsWith('.js') && !esClasico(archivo);
}

export function carpetasDelPaquete(paginas: readonly string[]): string[] {
  const carpetas = paginas.filter((ruta) => ruta.endsWith('.html')).map((ruta) => `${zonaDe(ruta).carpeta}/`);
  return [...new Set([`${PUBLICA.carpeta}/`, `${ZONA_DEL_PANEL.carpeta}/`, ...carpetas])].sort();
}

export function zonas(web: string): Zona[] {
  const porZona = new Map<string, { id: string; carpeta: string; paginas: Pagina[] }>();
  for (const ruta of archivosPublicados(web).filter((archivo) => archivo.endsWith('.html'))) {
    const modulos = modulosDeLaPagina(ruta, readFileSync(join(web, ruta), 'utf8'));
    if (modulos.length === 0) {
      continue;
    }
    const zona = zonaDe(ruta);
    const actual = porZona.get(zona.id) ?? { ...zona, paginas: [] };
    actual.paginas.push({ ruta, modulos });
    porZona.set(zona.id, actual);
  }
  return [...porZona.values()];
}

export function nombrePlano(ruta: string): string {
  return ruta.replace(/\.(?:html|js)$/, '').replaceAll('/', '-');
}

export function paginaConEntrada(ruta: string, html: string, entrada: string, precargas: readonly string[]): string {
  const absoluta =
    /<script\b[^>]*\ssrc="\//.test(html) && !/<script\b[^>]*\stype="module"[^>]*\ssrc="(?!\/)/.test(html);
  const direccion = (archivo: string) => (absoluta ? `/${archivo}` : posix.relative(posix.dirname(ruta), archivo));
  let colocada = false;
  return html.replaceAll(BLOQUE_DE_GUION, (bloque, etiqueta: string) => {
    const esModulo = etiqueta.startsWith('<script') && atributo(etiqueta, 'type') === 'module';
    const esPrecarga = etiqueta.startsWith('<link') && atributo(etiqueta, 'rel') === 'modulepreload';
    if (!esModulo && !esPrecarga) {
      return bloque;
    }
    if (!esModulo || colocada) {
      return '';
    }
    colocada = true;
    const nueva = [
      `<script type="module" src="${direccion(entrada)}"></script>`,
      ...precargas.map((archivo) => `<link rel="modulepreload" href="${direccion(archivo)}" />`),
    ].join('\n    ');
    return bloque.replace(etiqueta, nueva);
  });
}
