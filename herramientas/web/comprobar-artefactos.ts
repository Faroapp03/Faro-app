import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { MANIFIESTO } from '../../src/plataforma/archivos-del-paquete.ts';
import { paqueteDeManifiesto } from '../../src/plataforma/node/paquete-publicado.ts';
import { CARPETA_DEL_PAQUETE } from '../../src/plataforma/paquete-publicado.ts';
import { CLAVES_RAIZ } from '../../web/scripts/firmas/claves-raiz.js';
import { huella } from '../../web/scripts/firmas/firmas.js';
import { comprobarFirmaPublicada, FIRMA_PUBLICADA, type OpcionesDeFirma } from '../firmas/firmar-manifiesto.ts';
import { CARPETA_DEL_MOTOR } from './carpeta-del-motor.ts';
import {
  MANIFIESTO_PUBLICADO,
  manifiestoConElPaqueteDeOrigen,
  manifiestoDelDispositivo,
} from './manifiesto-del-dispositivo.ts';

export class CarpetaNoPropia extends Error {
  override name = 'CarpetaNoPropia';
  readonly falta: boolean;
  constructor(mensaje: string, falta = false) {
    super(mensaje);
    this.falta = falta;
  }
}

export function archivosPropios(carpeta: string): string[] {
  let esCarpeta: boolean;
  try {
    esCarpeta = lstatSync(carpeta).isDirectory();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new CarpetaNoPropia(`Falta la carpeta ${carpeta}`, true);
    }
    throw new Error(`No se puede comprobar la carpeta ${carpeta}`, { cause: error });
  }
  if (!esCarpeta) {
    throw new CarpetaNoPropia(`Se requiere una carpeta propia: ${carpeta}`);
  }
  const archivos: string[] = [];
  for (const entrada of readdirSync(carpeta, { recursive: true, withFileTypes: true })) {
    const ruta = join(entrada.parentPath, entrada.name);
    if (entrada.isFile()) {
      archivos.push(relative(carpeta, ruta).split(sep).join('/'));
    } else if (!entrada.isDirectory()) {
      throw new CarpetaNoPropia(`No se admiten enlaces ni entradas especiales: ${ruta}`);
    }
  }
  return archivos.sort();
}

export function diferenciasConLaReferencia(carpeta: string, esperados: ReadonlyMap<string, Uint8Array>): string[] {
  let actuales: string[];
  try {
    actuales = archivosPropios(carpeta);
  } catch (error) {
    if (error instanceof CarpetaNoPropia) {
      return [error.message];
    }
    throw error;
  }
  const faltan = [...esperados.keys()].filter((archivo) => !actuales.includes(archivo)).sort();
  const sobran = actuales.filter((archivo) => !esperados.has(archivo));
  const problemas = [
    ...faltan.map((archivo) => `Falta en ${carpeta}: ${archivo}`),
    ...sobran.map((archivo) => `Sobra en ${carpeta}: ${archivo}`),
  ];
  for (const [archivo, bytes] of [...esperados].sort(([a], [b]) => a.localeCompare(b))) {
    if (actuales.includes(archivo) && !readFileSync(join(carpeta, archivo)).equals(bytes)) {
      problemas.push(`Contenido distinto en ${join(carpeta, archivo)}`);
    }
  }
  return problemas;
}

function cotejar(carpeta: string, esperados: ReadonlyMap<string, Uint8Array>): void {
  const problemas = diferenciasConLaReferencia(carpeta, esperados);
  if (problemas.length) {
    throw new Error(`Artefacto desactualizado: ${problemas.join('; ')}`);
  }
}

export function comprobarArtefactos(
  web: string,
  paquete: string,
  motorEsperado: ReadonlyMap<string, Uint8Array>,
  firma: OpcionesDeFirma = {},
): string {
  const delMotor = new Map<string, Uint8Array>();
  for (const [ruta, bytes] of motorEsperado) {
    if (!ruta.startsWith(`${CARPETA_DEL_MOTOR}/`)) {
      throw new Error(`La referencia del motor requiere rutas motor/: ${ruta}`);
    }
    delMotor.set(ruta.slice(CARPETA_DEL_MOTOR.length + 1), bytes);
  }
  cotejar(join(web, CARPETA_DEL_MOTOR), delMotor);

  const bytesDelManifiesto = readFileSync(join(paquete, MANIFIESTO));
  const { version, archivos } = paqueteDeManifiesto(paquete, bytesDelManifiesto);
  const manifiesto = JSON.parse(bytesDelManifiesto.toString('utf8')) as Record<string, { sha256: string }>;
  const publicados = new Map<string, Uint8Array>();
  for (const archivo of archivos) {
    const bytes = archivo === MANIFIESTO ? bytesDelManifiesto : readFileSync(join(paquete, archivo));
    if (archivo !== MANIFIESTO && huella(bytes) !== manifiesto[archivo]?.sha256) {
      throw new Error(`El origen no coincide con su huella: ${join(paquete, archivo)}`);
    }
    publicados.set(`${version}/${archivo}`, bytes);
  }
  cotejar(join(web, CARPETA_DEL_PAQUETE), publicados);

  const esperado = manifiestoConElPaqueteDeOrigen(web, paquete);
  if (!Buffer.from(manifiestoDelDispositivo(web, version)).equals(esperado)) {
    throw new Error('El manifiesto del dispositivo difiere entre el origen y el paquete publicado');
  }
  const enFirmas = new Map<string, Uint8Array>([[basename(MANIFIESTO_PUBLICADO), esperado]]);
  if ((firma.raices ?? CLAVES_RAIZ).length) {
    enFirmas.set(basename(FIRMA_PUBLICADA), firmaComprobada(web, esperado, version, firma));
  }
  cotejar(join(web, dirname(MANIFIESTO_PUBLICADO)), enFirmas);
  return version;
}

function firmaComprobada(web: string, manifiesto: Uint8Array, version: string, opciones: OpcionesDeFirma): Uint8Array {
  const ruta = join(web, FIRMA_PUBLICADA);
  if (!existsSync(ruta)) {
    throw new Error(`Artefacto desactualizado: Falta en ${dirname(ruta)}: ${basename(FIRMA_PUBLICADA)}`);
  }
  const bytes = readFileSync(ruta);
  comprobarFirmaPublicada(manifiesto, bytes, version, opciones);
  return bytes;
}
