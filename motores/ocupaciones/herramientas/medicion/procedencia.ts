import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Banco } from './bancos.ts';
import { BANCOS_DE_REFERENCIA } from './bancos.ts';
import type { Opciones } from './opciones.ts';
import { VERSION_DEL_RUIDO } from './ruido.ts';
import type { Motor } from './tipos.ts';

export const VERSION_DEL_SIMULADOR = 2;

const OPCIONES_DE_LA_REFERENCIA = new Set([
  '--producto',
  '--bancos',
  '--salida',
  '--etiqueta',
  '--traza',
  '--sin-vectores',
  '--ruido',
]);
const CON_RUTA = new Set(['--producto', '--bancos', '--salida', '--casos', '--clasificador', '--banco']);

const sha = (contenido: string | Buffer): string => createHash('sha256').update(contenido).digest('hex');
export const huellaArchivo = (archivo: string): string => sha(readFileSync(archivo));

function archivosDe(carpeta: string): string[] {
  return readdirSync(carpeta)
    .flatMap((nombre) => {
      const ruta = join(carpeta, nombre);
      return statSync(ruta).isDirectory() ? archivosDe(ruta) : [ruta];
    })
    .sort();
}

export function huellaCarpeta(carpeta: string): string {
  return sha(
    archivosDe(carpeta)
      .map((f) => `${relative(carpeta, f)} ${huellaArchivo(f)}`)
      .join('\n'),
  );
}

const sinRutas = (lista: readonly string[]): string[] =>
  lista.map((x, i) => (i > 0 && CON_RUTA.has(lista[i - 1] ?? '') ? '(ruta)' : x));

function origenDeLosBancos(opciones: Opciones, bancos: readonly Banco[]): string {
  const enteros = !opciones.banco && !opciones.casos && !opciones.limite;
  const deReferencia =
    bancos.length === BANCOS_DE_REFERENCIA.length &&
    bancos.every((b, i) => {
      const referencia = BANCOS_DE_REFERENCIA[i];
      return (
        huellaArchivo(b.archivo) === referencia?.sha256 &&
        b.claveDeRuido === referencia.claveDeRuido &&
        b.nombre === referencia.nombre
      );
    });
  return enteros && deReferencia ? 'original' : 'derivado';
}

function comparable(opciones: Opciones, origen: string): boolean {
  const soloDeLaReferencia = opciones.args
    .filter((a) => a.startsWith('--'))
    .every((a) => OPCIONES_DE_LA_REFERENCIA.has(a));
  const conRuido = opciones.ruido === 'personas';
  const unaVariante = (opciones.ruido === null || conRuido) && !(conRuido && !opciones.conVectores);
  return origen === 'original' && soloDeLaReferencia && opciones.traza && unaVariante;
}

function huellasDelProducto(opciones: Opciones, bancos: readonly Banco[]): object {
  const p = opciones.producto;
  const motor = (ruta: string): string => huellaArchivo(join(p, 'motores/ocupaciones', ruta));
  return {
    codigo_src: huellaCarpeta(join(p, 'src')),
    sello_motor: motor('sello.json'),
    atributos: motor('src/recorrido/preguntas/atributos.json'),
    modelo_lexico: motor('modelos/modelo-lexico.json'),
    modelo_estatico: motor('modelos/modelo-estatico.json'),
    vectores_movil: opciones.conVectores ? huellaArchivo(join(p, 'datos/vectores-movil.json')) : null,
    manifiesto_datos: huellaArchivo(join(p, 'datos/manifiesto.json')),
    bancos: Object.fromEntries(bancos.map((b) => [b.nombre, huellaArchivo(b.archivo)])),
  };
}

export function procedencia(
  opciones: Opciones,
  motor: Motor,
  bancos: readonly Banco[],
  medicion: { segundos: number; medidor: string },
): object {
  const origen = origenDeLosBancos(opciones, bancos);
  return {
    etiqueta: opciones.etiqueta,
    simulador: VERSION_DEL_SIMULADOR,
    producto: opciones.producto === opciones.porOmision ? 'este' : 'otro (--producto)',
    medido: new Date().toISOString(),
    segundos: medicion.segundos,
    vectores: opciones.conVectores,
    traza: opciones.traza,
    clasificador: motor.huellaDelClasificador,
    ruido: opciones.ruido ?? null,
    semilla: opciones.semilla ?? null,
    ...(opciones.respuestaEstable ? { respuestaEstable: true } : {}),
    ...(opciones.sensibilidadAlternativas ? { sensibilidadAlternativas: true } : {}),
    medidor: { sha256: medicion.medidor, opciones: sinRutas(opciones.args), versionDelRuido: VERSION_DEL_RUIDO },
    origen_bancos: origen,
    comparable_con_la_referencia: comparable(opciones, origen),
    huellas: huellasDelProducto(opciones, bancos),
  };
}
