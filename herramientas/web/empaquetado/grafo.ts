import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { type Metafile, transformSync } from 'esbuild';
import type { Extension } from '../../../src/plataforma/extension.ts';
import { EXTENSIONES } from '../../../src/plataforma/extensiones.ts';
import { modulosDeLaPagina } from '../grafo-de-paginas.ts';
import { archivosPublicados, WEB } from '../publicados.ts';
import { carpetaDelPaqueteDe, seEmpaqueta } from './zonas.ts';

export type FormaDelPaquete = 'compartida' | 'por-pagina';

export const PRESUPUESTOS = Object.freeze({
  entradasPorPagina: 1,
  servidorPorRuta: 0,
  privados: 0,
  inalcanzables: 0,
  mapasDeCodigo: 0,
  sinMinificar: 0,
  vacios: 0,
  duplicados: 0,
  modulosAlAbrir: 13,
  archivosPorCarpeta: Object.freeze({ 'js/': 52, 'motor/': 19 }),
});

export const TECHO_DE_LA_EXTENSION = 'servidor/paquete.json';

export function techosDeLasExtensiones(
  extensiones: readonly Extension[] = EXTENSIONES,
  web: string = WEB,
): Record<string, number> {
  return Object.fromEntries(
    extensiones.map((extension) => {
      const declaracion = join(web, extension.entrada.split('/')[0] ?? '', TECHO_DE_LA_EXTENSION);
      const { archivosDelPaquete } = JSON.parse(readFileSync(declaracion, 'utf8')) as { archivosDelPaquete?: unknown };
      if (typeof archivosDelPaquete !== 'number' || !Number.isInteger(archivosDelPaquete) || archivosDelPaquete < 0) {
        throw new Error(`${declaracion}: no declara archivosDelPaquete, un entero sin signo`);
      }
      return [`${carpetaDelPaqueteDe(extension)}/`, archivosDelPaquete];
    }),
  );
}

export function techosPorCarpeta(): Record<string, number> {
  return { ...PRESUPUESTOS.archivosPorCarpeta, ...techosDeLasExtensiones() };
}

const SERVIDOR = /^src\/(?:api|administracion)\//;
const CONTRATO_DEL_DISPOSITIVO: readonly RegExp[] = [
  /^src\/api\/rutas\//,
  /^src\/api\/mcp\//,
  /^src\/api\/(?:http|cuerpo-local|contexto-api|estado-conectividad|campos-operativos)\.ts$/,
  /^src\/api\/(?:cuerpo|datos-traducidos|errores|esquemas|esquemas-datos-globales|esquemas-formacion)\.ts$/,
  /^src\/api\/(?:estimacion-firmada|fichas|metadatos-http|plazo|problemas|registro-operativo)\.ts$/,
  /^src\/api\/textos-de-la-persona\.ts$/,
];
const PRIVADOS: readonly RegExp[] = [
  /^src\/administracion\//,
  /^src\/api\/socios\//,
  /^src\/api\/a2a\//,
  /^src\/api\/controles-administrativos\.ts$/,
];

export interface GrafoDePagina {
  readonly entrada: string;
  readonly estaticos: readonly string[];
  readonly dinamicos: readonly string[];
  readonly bytesEstaticos: number;
  readonly bytesTotales: number;
}
export interface ResumenDelGrafo {
  readonly forma: FormaDelPaquete;
  readonly paginas: Readonly<Record<string, GrafoDePagina>>;
  readonly worker: { readonly archivos: readonly string[]; readonly bytes: number };
  readonly motor: {
    readonly entradas: readonly string[];
    readonly archivos: readonly string[];
    readonly bytes: number;
  };
  readonly totales: { readonly js: number; readonly bytes: number; readonly porZona: Readonly<Record<string, number>> };
  readonly servidorPorRuta: readonly string[];
  readonly privados: readonly string[];
  readonly contratoDelDispositivo: readonly string[];
  readonly importacionesCalculadas: readonly { readonly archivo: string; readonly argumento: string }[];
  readonly fuentesEmpaquetadas: number;
  readonly fuentesSinAlcanzar: readonly string[];
}
export interface PaqueteNavegador {
  readonly archivos: ReadonlyMap<string, Uint8Array>;
  readonly motor: ReadonlyMap<string, Uint8Array>;
  readonly resumen: ResumenDelGrafo;
}

function importados(metafile: Metafile, salida: string, tipo: 'import-statement' | 'dynamic-import'): string[] {
  return (metafile.outputs[salida]?.imports ?? [])
    .filter(({ kind, external }) => kind === tipo && !external)
    .map(({ path }) => path);
}

export function cierre(metafile: Metafile, entrada: string, conDinamicas: boolean): string[] {
  const vistos = new Set<string>();
  const pendientes = [entrada];
  for (let actual = pendientes.pop(); actual !== undefined; actual = pendientes.pop()) {
    if (vistos.has(actual)) {
      continue;
    }
    vistos.add(actual);
    pendientes.push(...importados(metafile, actual, 'import-statement'));
    if (conDinamicas) {
      pendientes.push(...importados(metafile, actual, 'dynamic-import'));
    }
  }
  return [...vistos].sort();
}

export function grafoDePagina(
  metafile: Metafile,
  salida: string,
  nombre: (ruta: string) => string,
  peso: (ruta: string) => number,
): GrafoDePagina {
  const estaticos = cierre(metafile, salida, false).map(nombre);
  const todos = cierre(metafile, salida, true).map(nombre);
  const entrada = nombre(salida);
  return {
    entrada,
    estaticos: estaticos.filter((ruta) => ruta !== entrada),
    dinamicos: todos.filter((ruta) => !estaticos.includes(ruta)),
    bytesEstaticos: estaticos.reduce((suma, ruta) => suma + peso(ruta), 0),
    bytesTotales: todos.reduce((suma, ruta) => suma + peso(ruta), 0),
  };
}

export function codigoDeServidor(metafile: Metafile): { servidor: string[]; privados: string[]; contrato: string[] } {
  const aportados = new Set(
    Object.values(metafile.outputs).flatMap(({ inputs }) =>
      Object.entries(inputs).flatMap(([entrada, { bytesInOutput }]) => (bytesInOutput > 0 ? [entrada] : [])),
    ),
  );
  const deServidor = [...aportados].filter((entrada) => SERVIDOR.test(entrada)).sort();
  const enContrato = (entrada: string) => CONTRATO_DEL_DISPOSITIVO.some((patron) => patron.test(entrada));
  return {
    servidor: deServidor.filter((entrada) => !enContrato(entrada)),
    privados: [...aportados].filter((entrada) => PRIVADOS.some((patron) => patron.test(entrada))).sort(),
    contrato: deServidor.filter(enContrato),
  };
}

export function sinMinificar(bytes: Uint8Array): boolean {
  const { code } = transformSync(new TextDecoder().decode(bytes), {
    minifyWhitespace: true,
    legalComments: 'eof',
    charset: 'utf8',
    format: 'esm',
    loader: 'js',
    logLevel: 'silent',
  });
  return new TextEncoder().encode(code).byteLength < bytes.byteLength;
}

function porEncima(medido: readonly string[], maximo: number): readonly string[] {
  return medido.length > maximo ? medido : [];
}

function entradasDePagina(web: string, publicados: readonly string[]): string[] {
  return publicados
    .filter((archivo) => archivo.endsWith('.html'))
    .flatMap((pagina) => {
      const n = modulosDeLaPagina(pagina, readFileSync(join(web, pagina), 'utf8')).length;
      return n > PRESUPUESTOS.entradasPorPagina ? [`${pagina}: ${n} módulos de entrada`] : [];
    });
}

function duplicadosDe(archivos: ReadonlyMap<string, Uint8Array>): string[] {
  const vistos = new Map<string, string>();
  return [...archivos].flatMap(([archivo, bytes]) => {
    const clave = `${posix.dirname(archivo)}\n${createHash('sha256').update(bytes).digest('hex')}`;
    const primero = vistos.get(clave);
    vistos.set(clave, primero ?? archivo);
    return primero ? [`${archivo}: los mismos bytes que ${primero}`] : [];
  });
}

function carpetasPorEncima(js: readonly string[]): string[] {
  return Object.entries(techosPorCarpeta()).flatMap(([carpeta, maximo]) => {
    const n = js.filter((archivo) => archivo.startsWith(carpeta)).length;
    return n > maximo ? [`${carpeta}: ${n} archivos; el máximo es ${maximo}`] : [];
  });
}

function problemasDeForma({ archivos, resumen }: PaqueteNavegador): string[] {
  const js = new Map([...archivos].filter(([archivo]) => archivo.endsWith('.js')));
  const vacios = [...js].filter(([, bytes]) => bytes.byteLength === 0).map(([archivo]) => archivo);
  const alAbrir = Object.entries(resumen.paginas).filter(
    ([, { estaticos }]) => 1 + estaticos.length > PRESUPUESTOS.modulosAlAbrir,
  );
  return [
    ...porEncima(vacios, PRESUPUESTOS.vacios).map((archivo) => `${archivo}: JavaScript vacío`),
    ...porEncima(duplicadosDe(js), PRESUPUESTOS.duplicados),
    ...alAbrir.map(
      ([pagina, { estaticos }]) =>
        `${pagina}: carga ${1 + estaticos.length} módulos al abrirse; el máximo es ${PRESUPUESTOS.modulosAlAbrir}`,
    ),
    ...carpetasPorEncima([...js.keys()]),
  ];
}

export function comprobarGrafoEmitido(web: string, paquete: PaqueteNavegador): string[] {
  const { resumen } = paquete;
  const publicados = archivosPublicados(web);
  const js = publicados.filter((archivo) => archivo.endsWith('.js'));
  const inalcanzables = js.filter((archivo) => seEmpaqueta(archivo) && !paquete.archivos.has(archivo));
  const conMapa = [...js, ...paquete.motor.keys()].filter((archivo) =>
    /sourceMappingURL=/.test(new TextDecoder().decode(paquete.motor.get(archivo) ?? readFileSync(join(web, archivo)))),
  );
  const noMinificados = [...paquete.archivos]
    .filter(([archivo, bytes]) => archivo.endsWith('.js') && sinMinificar(bytes))
    .map(([archivo]) => archivo);
  return [
    ...entradasDePagina(web, publicados),
    ...porEncima(resumen.servidorPorRuta, PRESUPUESTOS.servidorPorRuta).map(
      (entrada) => `${entrada}: código de servidor en el motor del navegador`,
    ),
    ...porEncima(resumen.privados, PRESUPUESTOS.privados).map((entrada) => `${entrada}: módulo privado en el paquete`),
    ...porEncima(inalcanzables, PRESUPUESTOS.inalcanzables).map(
      (archivo) => `${archivo}: JavaScript publicado al que no llega ninguna página`,
    ),
    ...porEncima(conMapa, PRESUPUESTOS.mapasDeCodigo).map((archivo) => `${archivo}: referencia a un mapa de código`),
    ...porEncima(noMinificados, PRESUPUESTOS.sinMinificar).map((archivo) => `${archivo}: JavaScript sin minificar`),
    ...problemasDeForma(paquete),
    ...(paquete.motor.size === 0 ? ['El paquete no tiene motor'] : []),
  ];
}
