import procesos, { type SpawnSyncOptionsWithBufferEncoding } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const { previo, acuse, fallo } = JSON.parse(process.env.FARO_ENSAYO_WRANGLER ?? '');
let ordenado = false;

function simular(_node: string, argumentos: string[], opciones: SpawnSyncOptionsWithBufferEncoding) {
  const archivo = opciones.env?.WRANGLER_OUTPUT_FILE_PATH;
  if (!archivo) {
    throw new Error('No se indicó la salida del proceso simulado');
  }
  if (argumentos.includes('deploy') && !ordenado) {
    ordenado = true;
    writeFileSync(archivo, JSON.stringify(acuse));
    return { status: 0 };
  }
  if (argumentos.includes('status')) {
    if (ordenado && fallo) {
      return { status: 1, stderr: Buffer.from('detalle privado de conexión') };
    }
    return { status: 0, stdout: Buffer.from(JSON.stringify(previo)) };
  }
  throw new Error('Orden de prueba inesperada');
}

Reflect.set(procesos, 'spawnSync', simular);
syncBuiltinESMExports();
Reflect.set(Atomics, 'wait', () => 'timed-out');
