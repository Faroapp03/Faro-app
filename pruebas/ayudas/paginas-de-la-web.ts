import { readdirSync } from 'node:fs';
import { EXTENSIONES } from '../../src/plataforma/extensiones.ts';

export function paginasDeLaRaiz(web: string | URL): string[] {
  return readdirSync(web, { encoding: 'utf8' }).filter((nombre) => nombre.endsWith('.html'));
}

export function cuantasPaginasPublicas(web: URL): number {
  const deLasExtensiones = EXTENSIONES.flatMap(({ entrada }) =>
    readdirSync(new URL(`${entrada.split('/')[0] ?? ''}/`, web), { recursive: true, encoding: 'utf8' }),
  ).filter((ruta) => ruta.endsWith('.html'));
  return paginasDeLaRaiz(web).length + deLasExtensiones.length;
}
