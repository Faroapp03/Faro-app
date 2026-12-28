import { fileURLToPath } from 'node:url';

function desdeAqui(relativa: string): string {
  return fileURLToPath(new URL(relativa, import.meta.url));
}

export const RUTAS = {
  raiz: desdeAqui('../../../'),
  codigo: desdeAqui('../../'),
  paquete: desdeAqui('../../../datos/'),
  registro: desdeAqui('../../../registro/'),
  web: desdeAqui('../../../web/'),
} as const;
