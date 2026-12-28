import { esObjeto } from '../../comun/json.ts';
import { inicioDelTramo, MEDIDAS, medirTramo } from '../../comun/marcas-de-tiempo.ts';
import { MS_POR_SEGUNDO } from '../../comun/tiempo.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';
import {
  ARCHIVO_DE_CADA_PARTE,
  esDeCursos,
  esObligatoria,
  MANIFIESTO,
  PARTES,
  prepararParte,
} from '../archivos-del-paquete.ts';
import { anotarDatosDeCursosAveriados } from '../motor-de-cursos.ts';

type Manifiesto = Record<string, unknown>;

const BASE_HEXADECIMAL = 16;
const CIFRAS_POR_BYTE = 2;

const UTF8_ESTRICTO = new TextDecoder('utf-8', { fatal: true });

const PLAZO_DE_UN_ARCHIVO_MS = 60 * MS_POR_SEGUNDO;

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const resumen = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(resumen, (byte) => byte.toString(BASE_HEXADECIMAL).padStart(CIFRAS_POR_BYTE, '0')).join('');
}

async function huellaDe(bytes: ArrayBuffer, archivo: string): Promise<string> {
  const inicio = inicioDelTramo();
  const huella = await sha256(bytes);
  medirTramo(MEDIDAS.huella, inicio, { archivo });
  return huella;
}

function leerJson(bytes: ArrayBuffer, archivo: string): unknown {
  try {
    return JSON.parse(UTF8_ESTRICTO.decode(bytes));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      const ErrorDeLectura = error instanceof SyntaxError ? SyntaxError : TypeError;
      throw new ErrorDeLectura(`${archivo} no es JSON UTF-8 válido: vuelve a descargar el paquete`, { cause: error });
    }
    throw error;
  }
}

async function pedir(base: URL, archivo: string, plazo = PLAZO_DE_UN_ARCHIVO_MS): Promise<ArrayBuffer> {
  try {
    const inicio = inicioDelTramo();
    const respuesta = await fetch(new URL(archivo, base), { signal: AbortSignal.timeout(plazo) });
    if (!respuesta.ok) {
      throw new Error(`No se ha podido cargar ${archivo} del paquete (${respuesta.status})`);
    }
    const bytes = await respuesta.arrayBuffer();
    medirTramo(MEDIDAS.lectura, inicio, { archivo, bytes: bytes.byteLength });
    return bytes;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new Error(`No se ha podido cargar ${archivo} del paquete (sin respuesta en el plazo)`, { cause: error });
    }
    throw error;
  }
}

async function leerComprobado(
  base: URL,
  manifiesto: Manifiesto,
  archivo: string,
  plazo = PLAZO_DE_UN_ARCHIVO_MS,
): Promise<unknown> {
  const bytes = await pedir(base, archivo, plazo);
  const entrada = manifiesto[archivo];
  const esperada = esObjeto(entrada) ? entrada.sha256 : undefined;
  if (typeof esperada !== 'string' || (await huellaDe(bytes, archivo)) !== esperada) {
    throw new Error(`${archivo} no coincide con su huella en ${MANIFIESTO}: vuelve a descargar el paquete`);
  }
  const inicioDelJson = inicioDelTramo();
  const leido = leerJson(bytes, archivo);
  medirTramo(MEDIDAS.json, inicioDelJson, { archivo });
  return leido;
}

function mensajeDe(error: unknown, archivo: string): string {
  const mensaje = error instanceof Error ? error.message : String(error);
  return mensaje.includes(archivo) ? mensaje : `${archivo}: ${mensaje}`;
}

export interface CargaDelPaquete {
  readonly partes?: readonly (keyof Datos)[];
  readonly en?: Partial<Datos>;
}

export async function cargarPaquete(
  base: URL,
  { partes: pedidas = PARTES, en = {} }: CargaDelPaquete = {},
): Promise<{ datos: Datos; version: string }> {
  const inicio = inicioDelTramo();
  const bytesManifiesto = await pedir(base, MANIFIESTO);
  const manifiesto = leerJson(bytesManifiesto, MANIFIESTO);
  if (!esObjeto(manifiesto)) {
    throw new Error(`${MANIFIESTO} no es un objeto: vuelve a descargar el paquete`);
  }
  const partes = PARTES.filter(
    (parte) =>
      pedidas.includes(parte) && (esObligatoria(parte) || Object.hasOwn(manifiesto, ARCHIVO_DE_CADA_PARTE[parte])),
  );
  const fallosDeCursos: string[] = [];
  const leidas = await Promise.all(
    partes.map(async (parte) => {
      const leer = leerComprobado(base, manifiesto, ARCHIVO_DE_CADA_PARTE[parte]);
      if (!esDeCursos(parte)) {
        return [parte, await leer] as const;
      }
      try {
        return [parte, await leer] as const;
      } catch (error) {
        fallosDeCursos.push(mensajeDe(error, ARCHIVO_DE_CADA_PARTE[parte]));
        return null;
      }
    }),
  );
  const datos: Partial<Record<keyof Datos, unknown>> = en;
  for (const [parte, contenido] of leidas.filter((leida) => leida !== null)) {
    try {
      const inicioDeLaParte = inicioDelTramo();
      datos[parte] = prepararParte(parte, contenido, datos.esco as Datos['esco'] | undefined);
      medirTramo(MEDIDAS.preparacion, inicioDeLaParte, { archivo: ARCHIVO_DE_CADA_PARTE[parte] });
    } catch (error) {
      if (!esDeCursos(parte)) {
        throw error;
      }
      const causa = error instanceof Error ? error.message : String(error);
      fallosDeCursos.push(`${ARCHIVO_DE_CADA_PARTE[parte]} no tiene la forma esperada: ${causa}`);
    }
  }
  if (fallosDeCursos.length > 0) {
    const detalle = `no se han podido cargar los datos de cursos: ${fallosDeCursos.join('; ')}`;
    console.warn(`Faro: ${detalle}. El motor de ocupaciones funciona; el de cursos queda averiado.`);
    anotarDatosDeCursosAveriados(datos, detalle);
  }
  const version = await sha256(bytesManifiesto);
  medirTramo(MEDIDAS.paquete, inicio, { partes: partes.length });
  return { datos: datos as Datos, version };
}

const MINUTOS_PARA_UN_ARCHIVO_EXTRA = 5;
export const PLAZO_DE_UN_ARCHIVO_EXTRA_MS = MINUTOS_PARA_UN_ARCHIVO_EXTRA * PLAZO_DE_UN_ARCHIVO_MS;

export async function leerExtraDelPaquete(base: URL, archivo: string): Promise<unknown> {
  const manifiesto = leerJson(await pedir(base, MANIFIESTO), MANIFIESTO);
  if (!(esObjeto(manifiesto) && Object.hasOwn(manifiesto, archivo))) {
    return null;
  }
  return leerComprobado(base, manifiesto, archivo, PLAZO_DE_UN_ARCHIVO_EXTRA_MS);
}
