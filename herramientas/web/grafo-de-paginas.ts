import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ContextoWeb } from './contexto.ts';

export const BLOQUE_DE_GUION =
  /(?:<template data-faro-carga\s*>\s*)?(<script\b[^>]*>\s*<\/script\s*>|<link\b[^>]*>)(?:\s*<\/template\s*>)?/g;

export function atributo(etiqueta: string, nombre: string): string | undefined {
  return new RegExp(`\\s${nombre}="([^"]*)"`).exec(etiqueta)?.[1];
}

function desdeLaWeb(pagina: string, direccion: string): string {
  return decodeURIComponent(new URL(direccion, new URL(pagina, 'https://faro.invalid/')).pathname.slice(1));
}

export function modulosDeLaPagina(ruta: string, html: string): string[] {
  return [...html.matchAll(BLOQUE_DE_GUION)].flatMap(([, etiqueta = '']) => {
    const src = etiqueta.startsWith('<script') ? atributo(etiqueta, 'src') : undefined;
    return src !== undefined && atributo(etiqueta, 'type') === 'module' ? [desdeLaWeb(ruta, src)] : [];
  });
}

export function bytesDeLaWeb(archivo: string, contexto: ContextoWeb): Uint8Array | null {
  const delPaquete = contexto.paqueteNavegador?.get(archivo);
  if (delPaquete) {
    return delPaquete;
  }
  const ruta = join(contexto.web, archivo.replace(/^\.\//, ''));
  return existsSync(ruta) ? readFileSync(ruta) : null;
}

export function modulosQueCarga(pagina: string, contexto: ContextoWeb): string[] {
  if (!contexto.grafoEmitido) {
    throw new Error('Falta el grafo emitido de la construcción: los módulos de una página salen del empaquetado');
  }
  const grafo = contexto.grafoEmitido.paginas[pagina];
  return grafo ? [grafo.entrada, ...grafo.estaticos, ...grafo.dinamicos] : [];
}
