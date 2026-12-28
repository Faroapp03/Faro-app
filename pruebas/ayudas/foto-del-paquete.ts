import { readFileSync } from 'node:fs';
import { type TestContext, test } from 'node:test';
import { REFERENCIA } from '../../web/scripts/catalogo-cursos/referencia.js';

const MANIFIESTO = new URL('../../datos/manifiesto.json', import.meta.url);

export interface PaqueteDeLaFoto {
  readonly catalogo: string;
  readonly datos?: Readonly<Record<string, string>>;
  readonly regenerar: string;
}

function huellasDelArbol(foto: PaqueteDeLaFoto): { catalogo: string; datos: Record<string, string> } {
  const manifiesto = JSON.parse(readFileSync(MANIFIESTO, 'utf8')) as Record<string, { sha256?: string }>;
  const datos = Object.fromEntries(
    Object.keys(foto.datos ?? {}).map((archivo) => [archivo, manifiesto[archivo]?.sha256 ?? 'ausente']),
  );
  return { catalogo: REFERENCIA.sha256, datos };
}

export function exigirElPaqueteDeLaFoto(foto: PaqueteDeLaFoto): void {
  const arbol = huellasDelArbol(foto);
  const iguales =
    arbol.catalogo === foto.catalogo &&
    Object.entries(foto.datos ?? {}).every(([archivo, huella]) => arbol.datos[archivo] === huella);
  if (!iguales) {
    throw new Error(
      `Esta prueba es una foto del paquete con el catálogo ${foto.catalogo}${
        foto.datos ? ` y ${JSON.stringify(foto.datos)}` : ''
      }, y el paquete del árbol es otro (catálogo ${arbol.catalogo}${
        foto.datos ? ` y ${JSON.stringify(arbol.datos)}` : ''
      }). Sus cifras solo valen para aquel paquete. Si el cambio de datos es el esperado, regenera la foto: ${
        foto.regenerar
      }, y declara en ella las huellas del árbol.`,
    );
  }
}

export function fotoDelPaquete(
  foto: PaqueteDeLaFoto,
): (nombre: string, caso: (contexto: TestContext) => void | Promise<void>) => void {
  return (nombre, caso) => {
    test(nombre, (contexto) => {
      exigirElPaqueteDeLaFoto(foto);
      return caso(contexto);
    });
  };
}
