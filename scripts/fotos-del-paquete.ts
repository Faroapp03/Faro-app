import { readFileSync } from 'node:fs';

const MARCA_DE_FOTO = /\bfotoDelPaquete\(|^[ \t]*@foto_del_paquete\(/m;

export const FIXTURE_FECHADO = /fixtures\/[^'"`\s]*-20\d{6}\.\w+/;

export function esFotoDelPaquete(archivo: string): boolean {
  return MARCA_DE_FOTO.test(readFileSync(archivo, 'utf8'));
}
