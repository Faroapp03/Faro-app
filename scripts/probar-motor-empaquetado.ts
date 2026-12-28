import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { comprobarControladorDeVideo } from './controlador-de-video.ts';
import { VARIABLES_EXCLUIDAS } from './entorno-firefox.ts';
import { FalloDeComprobacion } from './fallo-de-comprobacion.ts';
import { aprobadasPorArchivo, exigirPruebasEjecutadas } from './resumen-pruebas.ts';
import { ejecutarPaso, type Paso, pasoPruebasPropias, terminarConCodigo } from './verificar.ts';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const PRUEBA = fileURLToPath(new URL('../pruebas/web-recorrido-integral/motor-empaquetado.test.ts', import.meta.url));
const CASOS = 12;
const CODIGO_USO_INVALIDO = 2;
const PLAZO_MS = 3_600_000;

export function pasoMotorEmpaquetado(construccion: string): Paso {
  const paso = pasoPruebasPropias([PRUEBA]);
  return {
    ...paso,
    nombre: 'Motor empaquetado',
    entorno: { ...paso.entorno, FARO_CONSTRUCCION: resolve(construccion) },
    excluir: [...VARIABLES_EXCLUIDAS, 'FARO_VARIANTES', 'FARO_NAVEGADORES'],
  };
}

async function principal(): Promise<void> {
  const argumentos = process.argv.slice(2);
  const [construccion] = argumentos;
  if (argumentos.length !== 1 || !construccion) {
    throw new FalloDeComprobacion('Uso: npm run probar:motor-empaquetado -- <construcción>', {
      codigo: CODIGO_USO_INVALIDO,
    });
  }
  const motor = resolve(construccion, 'web/motor/src/plataforma/navegador/motor.js');
  if (!statSync(motor, { throwIfNoEntry: false })?.isFile()) {
    throw new FalloDeComprobacion(`FARO_CONSTRUCCION no es una construcción: falta ${motor}`);
  }
  comprobarControladorDeVideo();
  const salida = await ejecutarPaso(pasoMotorEmpaquetado(construccion), RAIZ, PLAZO_MS);
  console.log(salida.trim());
  exigirPruebasEjecutadas(salida, { raiz: RAIZ, archivos: [PRUEBA], admitidas: {} });
  const aprobadas = aprobadasPorArchivo(salida).get(PRUEBA) ?? 0;
  if (aprobadas !== CASOS) {
    throw new FalloDeComprobacion(`El motor empaquetado tiene que aprobar ${CASOS} de ${CASOS}: aprobó ${aprobadas}`);
  }
  console.log(`Motor empaquetado: ${CASOS} de ${CASOS} aprobadas, sin fallos ni omisiones`);
}

if (import.meta.main) {
  await terminarConCodigo(principal);
}
