import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARCHIVO_EXCLUSIONES_WEB, exclusionesDeArchivos } from '../../src/comun/exclusiones-de-archivos.ts';
import { paqueteParaPublicar } from '../../src/plataforma/node/paquete-publicado.ts';
import { PAGINA_NO_EXISTE } from '../../src/plataforma/pagina-no-existe.ts';
import { CARPETA_DEL_PAQUETE } from '../../src/plataforma/paquete-publicado.ts';
import { rutaFueraDeLaCopia } from '../../src/plataforma/politica-cache-web.ts';
import { huella } from '../../web/scripts/firmas/firmas.js';
import { FORMATO_DEL_MANIFIESTO } from '../../web/scripts/firmas/manifiesto-firmado.js';
import { CARPETA_DEL_MOTOR, listarArchivos } from './carpeta-del-motor.ts';

type ArchivoDelDispositivo = readonly [ruta: string, bytes: string | Uint8Array];

export class FaltaLoQueDescarga extends Error {
  override name = 'FaltaLoQueDescarga';
}

export const MANIFIESTO_PUBLICADO = 'firmas/manifiesto.json';
const SERVICE_WORKER = 'service-worker.js';
const CARPETA_DE_LAS_FIRMAS = 'firmas/';

export function vaEnElManifiesto(ruta: string): boolean {
  return ruta !== SERVICE_WORKER && !ruta.startsWith(CARPETA_DE_LAS_FIRMAS);
}

export function enBytes(valor: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(valor, null, 2)}\n`);
}

function archivosDe(carpeta: string, base: string): string[] {
  if (!existsSync(carpeta)) {
    return [];
  }
  return listarArchivos(carpeta, base);
}

function restoDeLaWeb(web: string): ArchivoDelDispositivo[] {
  const exclusiones = existsSync(join(web, ARCHIVO_EXCLUSIONES_WEB))
    ? exclusionesDeArchivos(readFileSync(join(web, ARCHIVO_EXCLUSIONES_WEB), 'utf8'))
    : [];
  return archivosDe(web, web)
    .filter(
      (ruta) =>
        vaEnElManifiesto(ruta) &&
        !ruta.startsWith(`${CARPETA_DEL_MOTOR}/`) &&
        !ruta.startsWith(`${CARPETA_DEL_PAQUETE}/`) &&
        !exclusiones.some((patron) => patron.test(ruta)),
    )
    .map((ruta): ArchivoDelDispositivo => [ruta, join(web, ruta)]);
}

function sinCopia(rutas: readonly string[]): string[] {
  return rutas.filter((ruta) => rutaFueraDeLaCopia(ruta) || `/${ruta}` === PAGINA_NO_EXISTE);
}

function manifiestoDe(archivos: readonly ArchivoDelDispositivo[], versionDelPaquete: string): Uint8Array {
  const rutas = archivos.map(([ruta]) => ruta);
  if (
    !rutas.some((ruta) => ruta.startsWith(`${CARPETA_DEL_MOTOR}/`)) ||
    !rutas.some((ruta) => ruta.startsWith(`${CARPETA_DEL_PAQUETE}/`))
  ) {
    throw new FaltaLoQueDescarga('Faltan el motor empaquetado o el paquete publicado en la web construida');
  }
  const ordenados = [...archivos].sort(([a], [b]) => (a < b ? -1 : Number(a > b)));
  const huellas = Object.fromEntries(
    ordenados.map(([ruta, bytes]) => [ruta, huella(typeof bytes === 'string' ? readFileSync(bytes) : bytes)]),
  );
  const reservados = sinCopia(ordenados.map(([ruta]) => ruta));
  return enBytes({
    formato: FORMATO_DEL_MANIFIESTO,
    paquete: versionDelPaquete,
    archivos: huellas,
    ...(reservados.length ? { sin_copia: reservados } : {}),
  });
}

function motorDe(web: string): ArchivoDelDispositivo[] {
  return archivosDe(join(web, CARPETA_DEL_MOTOR), web).map((ruta) => [ruta, join(web, ruta)]);
}

export function manifiestoDelDispositivo(
  web: string,
  versionDelPaquete: string,
  motor?: ReadonlyMap<string, Uint8Array>,
): Uint8Array {
  const publicado = archivosDe(join(web, CARPETA_DEL_PAQUETE, versionDelPaquete), web).map(
    (ruta): ArchivoDelDispositivo => [ruta, join(web, ruta)],
  );
  const delMotor = motor ? [...motor] : motorDe(web);
  return manifiestoDe([...delMotor, ...publicado, ...restoDeLaWeb(web)], versionDelPaquete);
}

export function manifiestoConElPaqueteDeOrigen(web: string, carpetaDelPaquete: string): Uint8Array {
  const { version, archivos } = paqueteParaPublicar(carpetaDelPaquete);
  const delPaquete = archivos.map(
    (archivo): ArchivoDelDispositivo => [
      `${CARPETA_DEL_PAQUETE}/${version}/${archivo}`,
      join(carpetaDelPaquete, archivo),
    ],
  );
  return manifiestoDe([...motorDe(web), ...delPaquete, ...restoDeLaWeb(web)], version);
}
