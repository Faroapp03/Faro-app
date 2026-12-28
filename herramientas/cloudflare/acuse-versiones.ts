import { createHash } from 'node:crypto';
import { lstatSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ErrorVersionesCloudflare, exigir, objeto } from './contrato-versiones.ts';
import { EstadoDespliegueAtrasado } from './estado-versiones.ts';

const MAX_ACUSE = 512;
const PRIVADO = 0o600;
const DIRECTORIO_PRIVADO = 0o700;
const MASCARA = 0o777;

function comprobarCanal(nombre: string, destino: string): void {
  const padre = dirname(nombre);
  const directorio = lstatSync(padre);
  const peticion = lstatSync(nombre);
  exigir(directorio.isDirectory() && (directorio.mode & MASCARA) === DIRECTORIO_PRIVADO, 'entrada-invalida');
  exigir(peticion.isFile() && peticion.nlink === 1 && (peticion.mode & MASCARA) === PRIVADO, 'entrada-invalida');
  exigir(realpathSync(nombre) === nombre && peticion.uid === directorio.uid, 'entrada-invalida');
  exigir(process.getuid?.() === directorio.uid, 'entrada-invalida');
  exigir(!lstatSync(destino, { throwIfNoEntry: false }), 'entrada-invalida');
}

export function conAcusePrivado<T>(nombre: string, bytes: Buffer, solicitud: unknown, ejecutar: () => T): T {
  if (process.env.FARO_ACUSE_PRIVADO !== 'si') {
    return ejecutar();
  }
  exigir(
    objeto(solicitud) && solicitud.operacion === 'desplegar' && solicitud.servicio === 'principal',
    'entrada-invalida',
  );
  const destino = `${nombre}.acuse`;
  comprobarCanal(nombre, destino);
  const sha256Solicitud = createHash('sha256').update(nombre).update('\0').update(bytes).digest('hex');
  try {
    return ejecutar();
  } catch (error) {
    if (error instanceof EstadoDespliegueAtrasado) {
      try {
        comprobarCanal(nombre, destino);
        const acuse = JSON.stringify({ version: 1, sha256Solicitud, ...error.acuse });
        exigir(Buffer.byteLength(acuse) <= MAX_ACUSE, 'resultado-invalido');
        writeFileSync(destino, acuse, { flag: 'wx', mode: PRIVADO });
      } catch {
        throw new ErrorVersionesCloudflare('resultado-invalido', 'incierto');
      }
    }
    throw error;
  }
}
