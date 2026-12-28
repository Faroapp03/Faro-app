export const CARPETA_DEL_PAQUETE = 'paquete';

const LETRAS_DE_LA_HUELLA = 16;

export const CACHE_DEL_PAQUETE = 'public, max-age=31536000, immutable';

const RUTA_DEL_PAQUETE = new RegExp(`^/${CARPETA_DEL_PAQUETE}/([0-9a-f]{${LETRAS_DE_LA_HUELLA}})/([a-z0-9-]+\\.json)$`);

export function versionDelPaquete(sha256DelManifiesto: string): string {
  return sha256DelManifiesto.slice(0, LETRAS_DE_LA_HUELLA);
}

export function archivoDelPaquetePublicado(ruta: string): { huella: string; archivo: string } | null {
  const partes = RUTA_DEL_PAQUETE.exec(ruta);
  return partes ? { huella: partes[1] as string, archivo: partes[2] as string } : null;
}
