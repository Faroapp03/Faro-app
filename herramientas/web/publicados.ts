import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARCHIVO_EXCLUSIONES_WEB, exclusionesDeArchivos } from '../../src/comun/exclusiones-de-archivos.ts';
import { RUTAS } from '../../src/plataforma/node/rutas.ts';

export const WEB = RUTAS.web;
export const SERVICE_WORKER = 'service-worker.js';
export const RECURSO_DE_OFICIOS = /^motor-oficios\/(?:motor-[a-f0-9]{16}\.js|ocupaciones-[a-f0-9]{16}\.bin)$/;
const GENERADOS = /^(motor|paquete|firmas)\//;

export function leer(archivo: string, web: string = WEB): string {
  return readFileSync(join(web, archivo), 'utf8');
}

export function listar(carpeta = '', web: string = WEB): string[] {
  return readdirSync(join(web, carpeta), { withFileTypes: true }).flatMap((entrada) => {
    const ruta = carpeta ? `${carpeta}/${entrada.name}` : entrada.name;
    return entrada.isDirectory() ? listar(ruta, web) : [ruta];
  });
}

export function archivosPublicados(web: string = WEB): string[] {
  const patrones = exclusionesDeArchivos(leer(ARCHIVO_EXCLUSIONES_WEB, web));
  return listar('', web)
    .filter((archivo) => !patrones.some((patron) => patron.test(archivo)) && !GENERADOS.test(archivo))
    .sort();
}
