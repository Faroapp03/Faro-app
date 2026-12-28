import { leerArchivoDelPaquete, soltarArchivoDelPaquete } from '../../comun/archivo-del-paquete.ts';
import { conTextosCompartidos } from '../../comun/textos-compartidos.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';
import { ARCHIVO_DE_CADA_PARTE, type ArchivoDelPaquete, PARTES, prepararParte } from '../archivos-del-paquete.ts';

function leerParte<Parte extends keyof Datos>(parte: Parte, datos: Datos, importado: unknown): Datos[Parte] {
  const esco = parte === 'catalan' ? datos.esco : undefined;
  return prepararParte(parte, conTextosCompartidos(leerArchivoDelPaquete(importado)), esco);
}

export function datosQueSeLeenAlUsarlos(modulos: Readonly<Record<ArchivoDelPaquete, unknown>>): Datos {
  const datos = {};
  const sinCerrar = new Set<() => void>();
  for (const parte of PARTES) {
    const importado = modulos[ARCHIVO_DE_CADA_PARTE[parte]];
    let guardada: { readonly valor: Datos[typeof parte] } | undefined;
    const cerrar = (): void => {
      if (guardada === undefined) {
        return;
      }
      soltarArchivoDelPaquete(importado);
      Object.defineProperty(datos, parte, { value: guardada.valor, enumerable: true });
      sinCerrar.delete(cerrar);
    };
    Object.defineProperty(datos, parte, {
      enumerable: true,
      configurable: true,
      get() {
        sinCerrar.add(cerrar);
        for (const pendiente of sinCerrar) {
          pendiente();
        }
        guardada ??= { valor: leerParte(parte, datos as Datos, importado) };
        cerrar();
        return guardada.valor;
      },
    });
  }
  return datos as Datos;
}
