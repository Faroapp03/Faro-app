import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cumple, type EsquemaDe } from '../../comun/esquema.ts';
import { esObjeto } from '../../comun/json.ts';
import { catalanConErratas, escoConErratas } from '../../dominio/erratas-esco.ts';
import { comprobarTich } from '../../dominio/forma-del-dato-tich.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';
import { ARCHIVO_DE_CADA_PARTE, esDeCursos, esObligatoria, MANIFIESTO, PARTES } from '../archivos-del-paquete.ts';
import { anotarDatosDeCursosAveriados } from '../motor-de-cursos.ts';

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const ENTRADA_DEL_MANIFIESTO: EsquemaDe<{ sha256: string }> = {
  type: 'object',
  required: ['sha256'],
  properties: { sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' } },
};
const COMO_ARREGLARLO = 'vuelve a exportar el paquete (npm run datos:exportar)';

function huellaEsperada(manifiesto: unknown, archivo: string): string {
  const entrada = esObjeto(manifiesto) && Object.hasOwn(manifiesto, archivo) ? manifiesto[archivo] : undefined;
  if (!cumple(entrada, ENTRADA_DEL_MANIFIESTO)) {
    throw new Error(`El manifiesto del paquete no trae la huella de ${archivo}: ${COMO_ARREGLARLO}`);
  }
  return entrada.sha256;
}

function leerComprobado(carpeta: string, manifiesto: unknown, archivo: string): unknown {
  const contenido = readFileSync(join(carpeta, archivo));
  const calculada = createHash('sha256').update(contenido).digest('hex');
  if (calculada !== huellaEsperada(manifiesto, archivo)) {
    throw new Error(`${archivo} no coincide con su huella en ${MANIFIESTO}: ${COMO_ARREGLARLO}`);
  }
  return JSON.parse(UTF8.decode(contenido));
}

function leerDeCursos(carpeta: string, manifiesto: unknown, archivo: string, fallos: string[]): unknown {
  if (!existsSync(join(carpeta, archivo))) {
    if (esObjeto(manifiesto) && Object.hasOwn(manifiesto, archivo)) {
      fallos.push(`falta ${archivo}, que nombra ${MANIFIESTO}`);
    }
    return undefined;
  }
  try {
    return leerComprobado(carpeta, manifiesto, archivo);
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    fallos.push(mensaje.includes(archivo) ? mensaje : `${archivo}: ${mensaje}`);
    return undefined;
  }
}

export function cargarDatos(carpeta: string): Datos {
  const manifiesto: unknown = JSON.parse(UTF8.decode(readFileSync(join(carpeta, MANIFIESTO))));
  const datos: Partial<Record<keyof Datos, unknown>> = {};
  const fallosDeCursos: string[] = [];
  for (const parte of PARTES) {
    const archivo = ARCHIVO_DE_CADA_PARTE[parte];
    if (esDeCursos(parte)) {
      const leida = leerDeCursos(carpeta, manifiesto, archivo, fallosDeCursos);
      if (leida !== undefined) {
        datos[parte] = leida;
      }
    } else if (esObligatoria(parte) || existsSync(join(carpeta, archivo))) {
      datos[parte] = leerComprobado(carpeta, manifiesto, archivo);
    }
  }
  const leidos = datos as Datos;
  const cargados: Datos = {
    ...leidos,
    esco: escoConErratas(leidos.esco),
    ...(leidos.tich ? { tich: comprobarTich(leidos.tich) } : {}),
    ...(leidos.catalan ? { catalan: catalanConErratas(leidos.catalan, leidos.esco) } : {}),
  };
  if (fallosDeCursos.length > 0) {
    const detalle = `no se han podido cargar los datos de cursos: ${fallosDeCursos.join('; ')}`;
    console.warn(`Faro: ${detalle}. El motor de ocupaciones funciona; el de cursos queda averiado.`);
    anotarDatosDeCursosAveriados(cargados, detalle);
  }
  return cargados;
}
