import { cabecerasIdentidadWeb } from '../comun/identidad-web.ts';

import { type DatosGlobales, DatosGlobalesNoValidos, leerDatosGlobales } from '../datos-globales/datos.ts';

export type ObtenerDatosGlobales = () => Promise<DatosGlobales | null>;

export const RUTA_DATOS_GLOBALES = 'datos/datos-globales.json';
const MAX_CARACTERES = 2_000_000;
const PLAZO_ASSET_MS = 60_000;

export function datosGlobalesDelTexto(texto: string): DatosGlobales | null {
  if (texto.length > MAX_CARACTERES) {
    return null;
  }
  let valor: unknown;
  try {
    valor = JSON.parse(texto);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }
    throw error;
  }
  try {
    return leerDatosGlobales(valor);
  } catch (error) {
    if (error instanceof DatosGlobalesNoValidos) {
      return null;
    }
    throw error;
  }
}

export async function cargarDatosGlobales(
  pedir: (peticion: Request) => Promise<Response>,
  raiz: URL,
): Promise<DatosGlobales | null> {
  const controlador = new AbortController();
  const peticion = new Request(new URL(RUTA_DATOS_GLOBALES, raiz), {
    headers: { ...cabecerasIdentidadWeb() },
    signal: controlador.signal,
  });
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const plazo = new Promise<never>((_resolver, rechazar) => {
    temporizador = setTimeout(() => {
      const error = new DOMException('Plazo de lectura del asset global vencido', 'TimeoutError');
      rechazar(error);
      controlador.abort(error);
    }, PLAZO_ASSET_MS);
  });
  try {
    const leer = async (): Promise<DatosGlobales | null> => {
      const respuesta = await pedir(peticion);
      return respuesta.ok ? datosGlobalesDelTexto(await respuesta.text()) : null;
    };
    return await Promise.race([leer(), plazo]);
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return null;
    }
    throw error;
  } finally {
    clearTimeout(temporizador);
  }
}

export function datosGlobalesAlConsultar(
  pedir: (peticion: Request) => Promise<Response>,
  raiz: URL,
): ObtenerDatosGlobales {
  let admitidos: DatosGlobales | null = null;
  return async () => {
    if (admitidos) {
      return admitidos;
    }
    const leidos = await cargarDatosGlobales(pedir, raiz);
    admitidos ??= leidos;
    return admitidos;
  };
}
