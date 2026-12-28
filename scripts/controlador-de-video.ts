import { spawnSync } from 'node:child_process';
import { FalloDeComprobacion } from './fallo-de-comprobacion.ts';

export const CLASE_DEL_CONTROLADOR = 'AppleVideoToolboxParavirtualizationUserClient';
export const RUTA_DE_IOREG = '/usr/sbin/ioreg';
export const CONEXIONES_APROXIMADAS_DEL_CONTROLADOR = 1024;
export const UMBRAL_DE_CONEXIONES = 900;
const PLAZO_DE_IOREG_MS = 15_000;
const SALIDA_MAXIMA_BYTES = 67_108_864;
const LINEA_DE_CONEXION = new RegExp(`o ${CLASE_DEL_CONTROLADOR}\\b`);

export interface OpcionesDelControlador {
  readonly plataforma?: NodeJS.Platform;
  readonly ioreg?: string;
  readonly avisar?: (texto: string) => void;
}

export function conexionesDelControlador(opciones: OpcionesDelControlador = {}): number | undefined {
  const { plataforma = process.platform, ioreg = RUTA_DE_IOREG, avisar = console.error } = opciones;
  if (plataforma !== 'darwin') {
    return 0;
  }
  const resultado = spawnSync(ioreg, ['-r', '-c', CLASE_DEL_CONTROLADOR, '-w0'], {
    encoding: 'utf8',
    timeout: PLAZO_DE_IOREG_MS,
    maxBuffer: SALIDA_MAXIMA_BYTES,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (resultado.error && 'code' in resultado.error && resultado.error.code === 'ENOENT') {
    return 0;
  }
  if (resultado.error || resultado.status !== 0) {
    const causa = resultado.error?.message ?? `terminó con ${resultado.status ?? resultado.signal}`;
    avisar(`No se ha podido leer el controlador de vídeo con ioreg (${causa}); no se comprueba su ocupación.`);
    return undefined;
  }
  return resultado.stdout.split('\n').filter((linea) => LINEA_DE_CONEXION.test(linea)).length;
}

export function comprobarControladorDeVideo(opciones: OpcionesDelControlador = {}): void {
  const conexiones = conexionesDelControlador(opciones);
  if (conexiones !== undefined && conexiones > UMBRAL_DE_CONEXIONES) {
    throw new FalloDeComprobacion(
      `El controlador de vídeo de la máquina virtual está casi lleno (${conexiones} de ~${CONEXIONES_APROXIMADAS_DEL_CONTROLADOR} conexiones): reinicia la máquina virtual antes de las pruebas de navegador`,
    );
  }
}
