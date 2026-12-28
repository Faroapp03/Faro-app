export const ARCHIVO_EXCLUSIONES_WEB = '.assetsignore';

export class PatronDeExclusionNoAdmitido extends Error {
  override name = 'PatronDeExclusionNoAdmitido';
}

function patronDeExclusion(linea: string): RegExp {
  const dobleAsteriscoFueraDeTramo = linea.split('/').some((tramo) => tramo.includes('**') && tramo !== '**');
  if (/[![\]\\]/.test(linea) || linea.includes('\u0000') || linea.includes('\u0001') || dobleAsteriscoFueraDeTramo) {
    throw new PatronDeExclusionNoAdmitido(`Patrón de ${ARCHIVO_EXCLUSIONES_WEB} no admitido: ${linea}`);
  }
  const anclado = linea.startsWith('/') || linea.slice(0, -1).includes('/');
  const cuerpo = linea
    .replace(/^\//, '')
    .replace(/\/$/, '/**')
    .replace(/[.+^${}()|]/g, '\\$&')
    .replace(/\*\*\//g, '\u0001')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replaceAll('\u0001', '(?:.*/)?')
    .replaceAll('\u0000', '.*');
  return new RegExp(`${anclado ? '^' : '(?:^|/)'}${cuerpo}(?:/.*)?$`);
}

export function exclusionesDeArchivos(contenido: string): RegExp[] {
  return contenido
    .split('\n')
    .map((linea) => linea.trim())
    .filter((linea) => linea !== '' && !linea.startsWith('#'))
    .map(patronDeExclusion);
}
