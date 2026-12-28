import { comprobarEntrega, leerPerfil } from '../../herramientas/cloudflare/preparar-despliegue.ts';

export function comprobarEntregaOficial(raiz: string, directorio: string, huella: string) {
  leerPerfil(raiz);
  const { destino: _destino, ...resumen } = comprobarEntrega(directorio, huella, 'produccion');
  return resumen;
}
