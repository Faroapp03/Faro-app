import assert from 'node:assert/strict';
import { join } from 'node:path';
import { comprobarEntrega, leerPerfil } from '../../herramientas/cloudflare/preparar-despliegue.ts';

export function comprobarEnsayoProduccion(raiz: string, huella: string) {
  leerPerfil(raiz);
  const { destino, ...resumen } = comprobarEntrega(join(raiz, 'dist'), huella, 'ensayo');
  assert.equal(destino, 'oficial', 'Se requiere artefacto oficial');
  return resumen;
}
