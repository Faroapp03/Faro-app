import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sinComentariosHtml } from './etiquetas.ts';

const MAPA = /<script type="importmap">([\s\S]*?)<\/script>/;
const MAPAS = new RegExp(MAPA.source, 'g');
export const HUELLA_MAPA = /^'sha256-[A-Za-z0-9+/]{43}='(?: 'sha256-[A-Za-z0-9+/]{43}=')*(?![\s\S])/;

export function huellaCsp(texto: string): string {
  return `'sha256-${createHash('sha256').update(texto).digest('base64')}'`;
}

export function textoDelMapa(html: string): string | null {
  return MAPA.exec(html)?.[1] ?? null;
}

export function huellasDeLosMapas(web: string): string[] {
  const huellas = readdirSync(web, { recursive: true, encoding: 'utf8' })
    .filter((archivo) => archivo.endsWith('.html'))
    .flatMap((archivo) =>
      [...sinComentariosHtml(readFileSync(join(web, archivo), 'utf8')).matchAll(MAPAS)].map(([, mapa]) =>
        huellaCsp(mapa ?? ''),
      ),
    );
  return [...new Set(huellas)].sort();
}
