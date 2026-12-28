import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const MEDIDOR = join(RAIZ, 'motores/ocupaciones/herramientas/medir-casos.ts');
const ADAPTADOR = pathToFileURL(fileURLToPath(new URL('./paquete.ts', import.meta.url))).href;

export const VARIANTES: Readonly<Record<string, readonly string[]>> = {
  normal: [],
  ruido: ['--ruido', 'personas'],
  'sin-vectores': ['--sin-vectores'],
};

export function variantesPedidas(pedidas: string | undefined): string[] {
  const todas = Object.keys(VARIANTES);
  if (pedidas === undefined || pedidas.trim() === '') {
    return todas;
  }
  const nombres = pedidas.split(',').map((nombre) => nombre.trim());
  const desconocidas = nombres.filter((nombre) => !todas.includes(nombre));
  if (desconocidas.length) {
    throw new Error(`FARO_VARIANTES: «${desconocidas.join(', ')}» no es ${todas.join(', ')}`);
  }
  return todas.filter((variante) => nombres.includes(variante));
}

const MODULOS: Readonly<Record<string, readonly string[]>> = {
  'src/plataforma/node/datos.ts': ['cargarDatos'],
  'motores/ocupaciones/src/recorrido/preguntas/atributos.ts': ['comprobarAtributos'],
  'motores/ocupaciones/src/recorrido/pantalla/servicio.ts': ['pasoDePantalla', 'buscar', 'textoDeBusqueda'],
  'motores/ocupaciones/src/recorrido/pantalla/previa-fusion.ts': [
    'usarVectores',
    'previaCalibrada',
    'textoParaVectores',
    'usarClasificador',
    'CLASIFICADOR_EN_LA_PANTALLA',
  ],
  'motores/ocupaciones/src/recorrido/fusion/vectores-movil.ts': ['cargarDesdeContenedor'],
  'motores/ocupaciones/src/recorrido/fusion/clasificador-movil.ts': ['cargarClasificador'],
  'motores/ocupaciones/src/busqueda/ocupaciones.ts': ['textoComoEnEsco'],
};
const DEL_PRODUCTO = ['src/recorrido/preguntas/atributos.json', 'sello.json', 'modelos/modelo-lexico.json'].concat(
  'modelos/modelo-estatico.json',
);

export function prepararRaiz(web: string, destino: string): void {
  for (const [ruta, nombres] of Object.entries(MODULOS)) {
    mkdirSync(dirname(join(destino, ruta)), { recursive: true });
    writeFileSync(join(destino, ruta), `export { ${nombres.join(', ')} } from ${JSON.stringify(ADAPTADOR)};\n`);
  }
  for (const ruta of DEL_PRODUCTO) {
    mkdirSync(dirname(join(destino, 'motores/ocupaciones', ruta)), { recursive: true });
    symlinkSync(join(RAIZ, 'motores/ocupaciones', ruta), join(destino, 'motores/ocupaciones', ruta));
  }
  const version = readdirSync(join(web, 'paquete'))[0] ?? '';
  symlinkSync(join(web, 'paquete', version), join(destino, 'datos'));
}

export function huellaDeResultados(archivo: string): string {
  const { resultados } = JSON.parse(readFileSync(archivo, 'utf8')) as { resultados: unknown };
  return createHash('sha256').update(JSON.stringify(resultados)).digest('hex');
}

export function huellasDeReferencia(): Record<string, string> {
  const readme = readFileSync(join(RAIZ, 'motores/ocupaciones/banco/README.md'), 'utf8');
  const de = (fila: string): string => new RegExp(`\\| ${fila} \\| \`([0-9a-f]{64})\``).exec(readme)?.[1] ?? '';
  return { normal: de('sin ruido'), ruido: de('con ruido'), 'sin-vectores': de('sin vectores') };
}

export function medir(producto: string, variante: string, salida: string, web = ''): { codigo: number; texto: string } {
  const argumentos = [MEDIDOR, '--traza', ...(VARIANTES[variante] ?? []), '--producto', producto, '--salida', salida];
  const hecho = spawnSync(process.execPath, argumentos, {
    cwd: RAIZ,
    encoding: 'utf8',
    env: { ...process.env, FARO_PAQUETE_WEB: web },
    maxBuffer: 1 << 24,
  });
  return { codigo: hecho.status ?? 1, texto: `${hecho.stdout}${hecho.stderr}` };
}
