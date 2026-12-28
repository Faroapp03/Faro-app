import { chmodSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { clavesDeFirmaDe, crearFirmadorMcp } from '../../src/api/mcp/firma-de-respuesta.ts';
import {
  COMBINACIONES,
  clavesPublicas,
  comprobarSobre,
  FirmaRechazada,
  TIPOS,
} from '../../web/scripts/firmas/firmas.js';
import { claveDiaria, FORMATO_DEL_MANIFIESTO } from '../../web/scripts/firmas/manifiesto-firmado.js';
import { camposDe } from '../../web/scripts/json.js';
import { ejecutar, orden } from '../comun/opciones.ts';
import {
  type ClavePrivada,
  type ClavePublica,
  ClavesInvalidas,
  contenidoFirmado,
  fechaFirmada,
  firmar,
  generarClaves,
  leerClaves,
  publicasDe,
} from './claves.ts';

export const JUEGOS = Object.freeze(['raiz', 'diaria', 'mcp'] as const);
export type Juego = (typeof JUEGOS)[number];

export const DIAS_DEL_CERTIFICADO = 365;
const MS_POR_DIA = 86_400_000;
const PERMISOS_DEL_ARCHIVO = 0o600;
const PERMISOS_DE_LA_CARPETA = 0o700;
const PERMISOS_AJENOS = 0o077;

export interface Generado {
  readonly juego: Juego;
  readonly destino: string;
  readonly archivos: readonly string[];
  readonly claves: readonly ClavePublica[];
  readonly certificado?: { readonly valida_desde: string; readonly caduca: string; readonly raiz: readonly string[] };
}

export interface OpcionesDelGenerador {
  readonly raiz?: string | undefined;
  readonly dias?: number | undefined;
  readonly ahora?: Date | undefined;
}

export class GeneracionImposible extends Error {
  override name = 'GeneracionImposible';
}

function texto(valor: unknown): string {
  return `${JSON.stringify(valor)}\n`;
}

function prepararCarpeta(destino: string): void {
  const estado = lstatSync(destino, { throwIfNoEntry: false });
  if (!estado) {
    mkdirSync(destino, { recursive: true, mode: PERMISOS_DE_LA_CARPETA });
    chmodSync(destino, PERMISOS_DE_LA_CARPETA);
    return;
  }
  if (!estado.isDirectory() || estado.isSymbolicLink() || (estado.mode & PERMISOS_AJENOS) !== 0) {
    throw new GeneracionImposible(
      `${destino} ya existe y no es una carpeta reservada a su dueño (permisos 700): indica una carpeta nueva`,
    );
  }
}

function escribirNuevos(destino: string, archivos: ReadonlyMap<string, unknown>): string[] {
  const existentes = [...archivos.keys()].filter((nombre) =>
    lstatSync(join(destino, nombre), { throwIfNoEntry: false }),
  );
  if (existentes.length) {
    throw new GeneracionImposible(`Ya existe ${existentes.join(', ')} en ${destino}: no se sobrescribe ninguna clave`);
  }
  prepararCarpeta(destino);
  for (const [nombre, valor] of archivos) {
    const ruta = join(destino, nombre);
    writeFileSync(ruta, texto(valor), { flag: 'wx', mode: PERMISOS_DEL_ARCHIVO });
    chmodSync(ruta, PERMISOS_DEL_ARCHIVO);
  }
  return [...archivos.keys()];
}

function raizDe(archivo: string | undefined) {
  if (!archivo) {
    throw new GeneracionImposible('La clave diaria necesita --raiz <raiz.privada.json>: la certifica la raíz');
  }
  let leido: unknown;
  try {
    leido = JSON.parse(readFileSync(archivo, 'utf8'));
  } catch {
    throw new GeneracionImposible(`No se puede leer la raíz de ${archivo}`);
  }
  const { formato, claves } = camposDe(leido);
  if (formato !== FORMATO_DEL_MANIFIESTO) {
    throw new GeneracionImposible(`${archivo} no es el archivo privado de una raíz`);
  }
  return leerClaves(claves, COMBINACIONES.raiz, 'La raíz');
}

function claveDiariaCertificada({
  raiz: archivo,
  dias = DIAS_DEL_CERTIFICADO,
  ahora = new Date(),
}: OpcionesDelGenerador) {
  if (!Number.isSafeInteger(dias) || dias < 1) {
    throw new GeneracionImposible('--dias debe ser un número entero de días, de 1 en adelante');
  }
  return claveDiariaCon(raizDe(archivo), dias, ahora);
}

export function claveDiariaCon(raiz: readonly ClavePrivada[], dias: number, ahora: Date) {
  const claves = generarClaves(COMBINACIONES.diaria);
  const publicas = publicasDe(claves);
  const vigencia = {
    valida_desde: fechaFirmada(ahora),
    caduca: fechaFirmada(new Date(ahora.getTime() + dias * MS_POR_DIA)),
  };
  const certificado = firmar(
    TIPOS.certificado,
    contenidoFirmado({ formato: FORMATO_DEL_MANIFIESTO, claves: publicas, ...vigencia }),
    raiz,
  );
  const deLaRaiz = publicasDe(raiz);
  const firmado = comprobarSobre(certificado, {
    tipo: TIPOS.certificado,
    combinacion: COMBINACIONES.raiz,
    claves: clavesPublicas(deLaRaiz, COMBINACIONES.raiz),
  });
  claveDiaria(firmado, ahora.getTime(), []);
  return { claves, publicas, certificado, vigencia: { ...vigencia, raiz: deLaRaiz.map(({ id }) => id) } };
}

export async function generar(juego: Juego, destino: string, opciones: OpcionesDelGenerador = {}): Promise<Generado> {
  const carpeta = resolve(destino);
  if (juego === 'raiz') {
    const claves = generarClaves(COMBINACIONES.raiz);
    const publicas = publicasDe(claves);
    const archivos = escribirNuevos(
      carpeta,
      new Map<string, unknown>([
        ['raiz.privada.json', { formato: FORMATO_DEL_MANIFIESTO, claves }],
        ['raiz.publica.json', publicas],
      ]),
    );
    return { juego, destino: carpeta, archivos, claves: publicas };
  }
  if (juego === 'diaria') {
    const { claves, publicas, certificado, vigencia } = claveDiariaCertificada(opciones);
    const archivos = escribirNuevos(
      carpeta,
      new Map<string, unknown>([
        ['diaria.privada.json', { formato: FORMATO_DEL_MANIFIESTO, claves, certificado }],
        ['diaria.publica.json', { formato: FORMATO_DEL_MANIFIESTO, claves: publicas, certificado }],
      ]),
    );
    return { juego, destino: carpeta, archivos, claves: publicas, certificado: vigencia };
  }
  const claves = generarClaves(COMBINACIONES.diaria);
  await crearFirmadorMcp(clavesDeFirmaDe(JSON.stringify(claves)) ?? []);
  const publicas = publicasDe(claves);
  const archivos = escribirNuevos(
    carpeta,
    new Map<string, unknown>([
      ['mcp.privada.json', claves],
      ['mcp.publica.json', publicas],
    ]),
  );
  return { juego, destino: carpeta, archivos, claves: publicas };
}

function esJuego(valor: string | undefined): valor is Juego {
  return (JUEGOS as readonly string[]).includes(valor ?? '');
}

async function principal(): Promise<void> {
  const { positionals, values } = orden(
    'npm run firmas:generar -- raiz|diaria|mcp --destino <carpeta> [--raiz <raiz.privada.json>] [--dias <días>]\n' +
      'Escribe las claves privadas y públicas en --destino (carpeta 700, archivos 600) sin sobrescribir nada, e imprime ' +
      'solo las públicas y sus ids. La diaria necesita --raiz, el archivo privado de la raíz que la certifica; --dias ' +
      `es la vigencia de su certificado (${DIAS_DEL_CERTIFICADO} por omisión).`,
  ).leer({
    allowPositionals: true,
    options: { destino: { type: 'string' }, raiz: { type: 'string' }, dias: { type: 'string' } },
  });
  const [juego] = positionals;
  if (positionals.length !== 1 || !esJuego(juego) || !values.destino) {
    throw new GeneracionImposible('Indica raiz, diaria o mcp y --destino <carpeta> (--ayuda)');
  }
  if (juego !== 'diaria' && (values.raiz !== undefined || values.dias !== undefined)) {
    throw new GeneracionImposible('--raiz y --dias solo son de la clave diaria');
  }
  const generado = await generar(juego, values.destino, {
    raiz: values.raiz,
    dias: values.dias === undefined ? undefined : Number(values.dias),
  });
  console.log(JSON.stringify(generado, null, 2));
}

if (import.meta.main) {
  await ejecutar(async () => {
    try {
      await principal();
    } catch (error) {
      if (error instanceof ClavesInvalidas || error instanceof FirmaRechazada || error instanceof GeneracionImposible) {
        throw new Error(error.message);
      }
      throw error;
    }
  }, 'Claves de firma');
}
