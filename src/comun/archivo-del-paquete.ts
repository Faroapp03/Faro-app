export class ArchivoDelPaqueteYaLeido extends Error {
  override name = 'ArchivoDelPaqueteYaLeido';
}

const textosPendientes = new WeakMap<ArrayBuffer, string>();

export function leerArchivoDelPaquete(importado: unknown): unknown {
  if (!(importado instanceof ArrayBuffer)) {
    return importado;
  }
  let texto = textosPendientes.get(importado);
  if (texto === undefined) {
    if (importado.detached) {
      throw new ArchivoDelPaqueteYaLeido('Este archivo del paquete ya se ha leído: se lee una vez y se guarda');
    }
    texto = new TextDecoder('utf-8', { fatal: true }).decode(importado);
    textosPendientes.set(importado, texto);
    importado.transfer(0);
  }
  try {
    return JSON.parse(texto);
  } catch (error) {
    textosPendientes.delete(importado);
    throw error;
  }
}

export function soltarArchivoDelPaquete(importado: unknown): void {
  if (importado instanceof ArrayBuffer) {
    textosPendientes.delete(importado);
  }
}
