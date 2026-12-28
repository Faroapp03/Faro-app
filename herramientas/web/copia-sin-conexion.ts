import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { seccionDeLaRuta } from '../../src/administracion/secciones-web.js';
import { cabecerasWeb, politicaDeContenidos } from '../../src/plataforma/cabeceras-web.ts';
import { paqueteParaPublicar } from '../../src/plataforma/node/paquete-publicado.ts';
import { RUTAS } from '../../src/plataforma/node/rutas.ts';
import { PAGINA_NO_EXISTE } from '../../src/plataforma/pagina-no-existe.ts';
import { rutaFueraDeLaCopia } from '../../src/plataforma/politica-cache-web.ts';
import { PUBLICACIONES_CATALOGO } from './catalogo-cursos.ts';
import { PUBLICACIONES_COMUNES } from './comunes.ts';
import type { ContextoWeb } from './contexto.ts';
import { PUBLICACIONES_GLOBALES } from './datos-globales.ts';
import { leer, RECURSO_DE_OFICIOS, SERVICE_WORKER } from './publicados.ts';
import {
  type Catalogo,
  CatalogoImposible,
  catalogoDeListas,
  type ListasDelCatalogo,
  listasDelCatalogo,
  ServicioIlegible,
  servicioConValores,
  type ValoresDelServicio,
  valoresDelServicio,
} from './servicio/servicio-publicado.ts';
import {
  fijarMarcador,
  huellaDeLaCopia,
  PAGINAS_CON_VERSION,
  problemasDeMarcadores,
  problemasDeVersion,
  VERSION_VACIA,
} from './version-copia.ts';

const FUERA_DE_LA_COPIA = new Set([SERVICE_WORKER, PAGINA_NO_EXISTE.slice(1)]);

const FOTO_GRANDE = /^imagenes\/fotografias\/(.+)(?<!-800)\.webp$/;
const sePideAlUsar = (ruta: string) => FOTO_GRANDE.test(ruta) || RECURSO_DE_OFICIOS.test(ruta);

const PUBLICACIONES_API = ['web/openapi.json', 'web/scripts/protocolo-web.js'];
const MODULOS_COMPARTIDOS = new Set(
  [
    ...Object.values(PUBLICACIONES_COMUNES),
    ...Object.values(PUBLICACIONES_CATALOGO),
    ...Object.values(PUBLICACIONES_GLOBALES),
    ...PUBLICACIONES_API,
  ].map((ruta) => posix.relative('web', ruta)),
);
const NOMBRE_EN_EL_PAQUETE = /^[a-z0-9-]+\.json$/;

const CARPETAS_COMPROBADAS = /^(scripts\/motor-local|scripts\/firmas|terceros\/noble)\//;

function esComprobado(archivo: string): boolean {
  return (
    CARPETAS_COMPROBADAS.test(archivo) ||
    MODULOS_COMPARTIDOS.has(archivo) ||
    archivo === 'scripts/catalogo-cursos/referencia.js' ||
    archivo.startsWith('datos/catalogo-cursos/')
  );
}

function leerServiceWorker(web: string): ValoresDelServicio {
  return valoresDelServicio(leer(SERVICE_WORKER, web));
}

type NombreDeLista = keyof ListasDelCatalogo;

export function listaDelServicio(nombre: NombreDeLista, web: string): string[] {
  return listasDelCatalogo(leerServiceWorker(web).CATALOGO)[nombre].flat();
}

function sha256DeBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export interface ListasDeLaCopia {
  readonly archivos: readonly string[];
  readonly bajoDemanda: readonly string[];
  readonly comprobados: readonly string[];
}

export interface FormaPublicada extends ListasDeLaCopia {
  readonly secciones: readonly string[];
}

const codigoDeLaCopia = (neutro: string) => ({ [SERVICE_WORKER]: neutro });

interface CopiaCalculada {
  version: string;
  comprobados: Map<string, string>;
  archivos: Map<string, string>;
  secciones: Map<string, string>;
}

function huellasDeLoPublicado(
  rutas: readonly string[],
  bytesDe: (archivo: string) => Uint8Array,
  version: string,
): Map<string, string> {
  const publicado = (ruta: string) =>
    PAGINAS_CON_VERSION.has(ruta) ? fijarMarcador(ruta, bytesDe(ruta), version) : bytesDe(ruta);
  return new Map([...rutas].sort().map((ruta) => [ruta, sha256DeBytes(publicado(ruta))]));
}

function huellasDeLasListas(
  listas: FormaPublicada,
  bytesDe: (archivo: string) => Uint8Array,
  version: string,
): { archivos: Map<string, string>; secciones: Map<string, string> } {
  const publicado = huellasDeLoPublicado(
    [...new Set([...listas.archivos, ...listas.bajoDemanda, ...listas.secciones])],
    bytesDe,
    version,
  );
  const deLista = (rutas: readonly string[]) =>
    new Map(
      [...rutas].sort().map((ruta) => {
        const huella = publicado.get(ruta);
        if (huella === undefined) {
          throw new Error(`Falta la huella de lo publicado para ${ruta}`);
        }
        return [ruta, huella] as const;
      }),
    );
  return { archivos: deLista([...listas.archivos, ...listas.bajoDemanda]), secciones: deLista(listas.secciones) };
}

function versionConContexto(
  listas: FormaPublicada,
  cabeceras: Readonly<Record<string, string>>,
  contexto: ContextoWeb,
  neutro: string,
): CopiaCalculada {
  const paginas = [...PAGINAS_CON_VERSION].filter((pagina) => existsSync(join(contexto.web, pagina)));
  const motor = [...contexto.motor.keys()].sort();
  const enLaWeb = [...listas.archivos, ...listas.bajoDemanda, ...listas.comprobados, ...listas.secciones];
  const enDisco = [...new Set([...enLaWeb, ...paginas])].filter(
    (archivo) => !contexto.motor.has(archivo) && !contexto.paqueteNavegador?.has(archivo),
  );
  const leidos = new Map<string, Uint8Array>(
    enDisco.map((archivo) => [archivo, readFileSync(join(contexto.web, archivo))]),
  );
  for (const [archivo, bytes] of [...(contexto.paqueteNavegador ?? []), ...contexto.motor]) {
    leidos.set(archivo, bytes);
  }
  const bytesDe = (archivo: string): Uint8Array => {
    const bytes = leidos.get(archivo);
    if (bytes === undefined) {
      throw new Error(`Falta la captura de ${archivo}`);
    }
    return bytes;
  };
  const comprobados = [...new Set([...[...listas.comprobados].sort(), ...motor])];
  const huellasDeComprobados = new Map(comprobados.map((archivo) => [archivo, sha256DeBytes(bytesDe(archivo))]));
  const sinMarcador = huellasDeLasListas(listas, bytesDe, VERSION_VACIA);
  const catalogo = catalogoDeListas({
    ARCHIVOS: listas.archivos,
    BAJO_DEMANDA: listas.bajoDemanda,
    PAGINAS_DE_SECCIONES: [...sinMarcador.secciones],
    HUELLAS_DE_ARCHIVOS: [...sinMarcador.archivos],
    COMPROBADOS: [...huellasDeComprobados],
  });
  const version = huellaDeLaCopia(
    { catalogo, paginasConVersion: paginas, codigo: codigoDeLaCopia(neutro), cabeceras },
    bytesDe,
  );
  return { version, comprobados: huellasDeComprobados, ...huellasDeLasListas(listas, bytesDe, version) };
}

function versionDelCatalogo(
  catalogo: Catalogo,
  web: string,
  cabeceras: Readonly<Record<string, string>>,
  neutro: string,
): string {
  const paginas = [...PAGINAS_CON_VERSION].filter((pagina) => existsSync(join(web, pagina)));
  return huellaDeLaCopia(
    { catalogo, paginasConVersion: paginas, codigo: codigoDeLaCopia(neutro), cabeceras },
    (archivo) => readFileSync(join(web, archivo)),
  );
}

export async function versionDeLaWeb(
  listas: FormaPublicada,
  cabeceras: Readonly<Record<string, string>>,
  contexto: ContextoWeb,
): Promise<CopiaCalculada> {
  return versionConContexto(listas, cabeceras, contexto, await servicioConValores());
}

function huellasQueNoCuadran(
  nombre: string,
  escritas: readonly (readonly [string, string])[],
  calculados: ReadonlyMap<string, string>,
): string[] {
  return escritas
    .filter(([archivo, huella]) => calculados.has(archivo) && calculados.get(archivo) !== huella)
    .map(([archivo]) => `${SERVICE_WORKER}: la huella de «${archivo}» en ${nombre} no es la de lo publicado`);
}

function listaConHuellas(
  nombre: string,
  escritas: readonly (readonly [string, string])[],
  calculadas: ReadonlyMap<string, string>,
  web: string,
): string[] {
  return [
    ...diferenciasDeLista(
      nombre,
      escritas.map(([archivo]) => archivo),
      new Set(calculadas.keys()),
      web,
    ),
    ...huellasQueNoCuadran(nombre, escritas, calculadas),
  ];
}

function porQueSobra(nombre: string, archivo: string, web: string): string {
  return existsSync(join(web, archivo))
    ? `${SERVICE_WORKER}: «${archivo}» está en ${nombre} y no debería`
    : `${SERVICE_WORKER}: ${nombre} cita «${archivo}», que no existe en web/`;
}

function diferenciasDeLista(
  nombre: string,
  lista: readonly string[],
  esperados: ReadonlySet<string>,
  web: string,
): string[] {
  const faltan = [...esperados].filter((archivo) => !lista.includes(archivo));
  const sobran = lista.filter((archivo) => !esperados.has(archivo));
  const problemas = [
    ...faltan.map((archivo) => `${SERVICE_WORKER}: falta «${archivo}» en ${nombre}`),
    ...sobran.map((archivo) => porQueSobra(nombre, archivo, web)),
  ];
  if (new Set(lista).size !== lista.length) {
    problemas.push(`${SERVICE_WORKER}: ${nombre} repite algún archivo`);
  }
  return problemas;
}

function enLaCopiaSinHuella(publicados: readonly string[]): string[] {
  return publicados.filter(
    (archivo) => !FUERA_DE_LA_COPIA.has(archivo) && !rutaFueraDeLaCopia(archivo) && !esComprobado(archivo),
  );
}

function comprobadosDeLaWeb(publicados: readonly string[]): string[] {
  return publicados.filter((archivo) => esComprobado(archivo) && !rutaFueraDeLaCopia(archivo));
}

export function listasDeLaCopia(publicados: readonly string[]): {
  archivos: string[];
  bajoDemanda: string[];
  comprobados: string[];
} {
  const sinHuella = enLaCopiaSinHuella(publicados);
  return {
    archivos: sinHuella.filter((archivo) => !sePideAlUsar(archivo)).sort(),
    bajoDemanda: sinHuella.filter(sePideAlUsar).sort(),
    comprobados: comprobadosDeLaWeb(publicados).sort(),
  };
}

function comprobarListasDeArchivos(
  archivos: readonly string[],
  bajoDemanda: readonly string[],
  publicados: readonly string[],
  web: string,
): string[] {
  const esperadas = listasDeLaCopia(publicados);
  const grandes = enLaCopiaSinHuella(publicados).filter((archivo) => FOTO_GRANDE.test(archivo));
  const sinReducida = grandes
    .map((archivo) => archivo.replace(/\.webp$/, '-800.webp'))
    .filter((reducida) => !archivos.includes(reducida))
    .map(
      (reducida) => `${SERVICE_WORKER}: falta «${reducida}» en ARCHIVOS (se sirve sin conexión en lugar de la grande)`,
    );
  return [
    ...diferenciasDeLista('ARCHIVOS', archivos, new Set(esperadas.archivos), web),
    ...diferenciasDeLista('BAJO_DEMANDA', bajoDemanda, new Set(esperadas.bajoDemanda), web),
    ...sinReducida,
  ];
}

export function tamanosDelPaquete(carpeta: string = RUTAS.paquete): string {
  const manifiesto: unknown = JSON.parse(readFileSync(join(carpeta, 'manifiesto.json'), 'utf8'));
  const nombres = typeof manifiesto === 'object' && manifiesto !== null ? Object.keys(manifiesto) : [];
  const tamanos = Object.fromEntries(
    nombres
      .filter((archivo) => NOMBRE_EN_EL_PAQUETE.test(archivo) && existsSync(join(carpeta, archivo)))
      .sort()
      .map((archivo) => [archivo, statSync(join(carpeta, archivo)).size]),
  );
  return JSON.stringify(tamanos);
}

function comprobarVersionDelPaquete(servicio: ValoresDelServicio, paquete: string = RUTAS.paquete): string[] {
  const escrita = servicio.PAQUETE;
  const actual = paqueteParaPublicar(paquete).version;
  const problemas =
    escrita === actual
      ? []
      : [
          `${SERVICE_WORKER}: PAQUETE es «${escrita}» y el paquete de datos es «${actual}» (corrígelo con npm run web:preparar)`,
        ];
  if (servicio.TAMANOS_DEL_PAQUETE !== tamanosDelPaquete(paquete)) {
    problemas.push(
      `${SERVICE_WORKER}: TAMANOS_DEL_PAQUETE no son los del paquete de datos (corrígelo con npm run web:preparar)`,
    );
  }
  return problemas;
}

function problemasDeRutasOperativas(servicio: ListasDelCatalogo): string[] {
  const rutas = [...servicio.ARCHIVOS, ...servicio.BAJO_DEMANDA, ...servicio.COMPROBADOS.map(([ruta]) => ruta)];
  return rutas.filter(rutaFueraDeLaCopia).map((ruta) => `${SERVICE_WORKER}: «${ruta}» es operativa y no admite caché`);
}

function problemasDelCatalogo(catalogo: Catalogo, escritas: ListasDelCatalogo): string[] {
  const operativas = problemasDeRutasOperativas(escritas);
  return operativas.length ? operativas : problemasDeClases(catalogo, escritas);
}

function problemasDeClases(catalogo: Catalogo, escritas: ListasDelCatalogo): string[] {
  try {
    if (isDeepStrictEqual(catalogo, catalogoDeListas(escritas))) {
      return [];
    }
  } catch (error) {
    if (!(error instanceof CatalogoImposible)) {
      throw error;
    }
    return [`${SERVICE_WORKER}: ${error.message} (corrígelo con npm run web:preparar)`];
  }
  return [
    `${SERVICE_WORKER}: el CATALOGO no lleva la clase o el orden que dan sus listas (corrígelo con npm run web:preparar)`,
  ];
}

function rutasDeSecciones(publicados: readonly string[]): string[] {
  return publicados.filter((ruta) => ruta.endsWith('.html') && seccionDeLaRuta(`/${ruta}`)).sort();
}

function valoresCalculados(
  listas: ReturnType<typeof listasDeLaCopia>,
  calculada: CopiaCalculada,
  { paquete, firmas = [] }: ContextoWeb,
): ValoresDelServicio {
  return {
    VERSION: calculada.version,
    FIRMAS: firmas,
    PAQUETE: paqueteParaPublicar(paquete).version,
    TAMANOS_DEL_PAQUETE: tamanosDelPaquete(paquete),
    CATALOGO: catalogoDeListas({
      ARCHIVOS: listas.archivos,
      BAJO_DEMANDA: listas.bajoDemanda,
      PAGINAS_DE_SECCIONES: [...calculada.secciones],
      HUELLAS_DE_ARCHIVOS: [...calculada.archivos],
      COMPROBADOS: [...calculada.comprobados],
    }),
  };
}

function servicioLeido(publicados: readonly string[], web: string): ValoresDelServicio | string[] {
  if (!publicados.includes(SERVICE_WORKER) || !existsSync(join(web, SERVICE_WORKER))) {
    return [`${SERVICE_WORKER}: falta el service worker publicado (corrígelo con npm run web:preparar)`];
  }
  try {
    return leerServiceWorker(web);
  } catch (error) {
    if (error instanceof ServicioIlegible) {
      return [`${SERVICE_WORKER}: ${error.message} (corrígelo con npm run web:preparar)`];
    }
    throw error;
  }
}

function versionDeLoEscrito(
  escritas: ListasDelCatalogo,
  publicados: readonly string[],
  copia: { readonly cabeceras: Readonly<Record<string, string>>; readonly neutro: string },
  contexto: ContextoWeb,
): CopiaCalculada {
  const listas = {
    archivos: escritas.ARCHIVOS,
    bajoDemanda: escritas.BAJO_DEMANDA,
    comprobados: comprobadosDeLaWeb(publicados),
    secciones: rutasDeSecciones(publicados),
  };
  return versionConContexto(listas, copia.cabeceras, contexto, copia.neutro);
}

function problemasDeFirmas(escritas: ValoresDelServicio['FIRMAS'], { web, firmas = [] }: ContextoWeb): string[] {
  if (!firmas.length) {
    const sobran = `${SERVICE_WORKER}: FIRMAS debe estar declarada como lista vacía en la construcción local`;
    return escritas.length ? [sobran] : [];
  }
  const publicadas = firmas.every(
    ([ruta, huella]) => existsSync(join(web, ruta)) && sha256DeBytes(readFileSync(join(web, ruta))) === huella,
  );
  return publicadas && isDeepStrictEqual(escritas, firmas)
    ? []
    : [`${SERVICE_WORKER}: FIRMAS no es la del manifiesto y la firma que ha publicado esta construcción en firmas/`];
}

export async function comprobarServiceWorker(
  publicados: readonly string[],
  huellaDelMapa: string,
  contexto: ContextoWeb,
): Promise<string[]> {
  const { web } = contexto;
  const servicio = servicioLeido(publicados, web);
  if (Array.isArray(servicio)) {
    return servicio;
  }
  const escritas = listasDelCatalogo(servicio.CATALOGO);
  const delCatalogo = problemasDelCatalogo(servicio.CATALOGO, escritas);
  if (delCatalogo.length) {
    return delCatalogo;
  }
  const paquete = comprobarVersionDelPaquete(servicio, contexto.paquete);
  const firmas = problemasDeFirmas(servicio.FIRMAS, contexto);
  if (firmas.length) {
    return [...paquete, ...firmas];
  }
  const listas = comprobarListasDeArchivos(escritas.ARCHIVOS, escritas.BAJO_DEMANDA, publicados, web);
  if (listas.length) {
    return [...paquete, ...listas];
  }
  const cabeceras = cabecerasWeb(politicaDeContenidos(huellaDelMapa));
  const neutro = await servicioConValores();
  const calculada = versionDeLoEscrito(escritas, publicados, { cabeceras, neutro }, contexto);
  const problemas = [
    ...problemasDeMarcadores(publicados, calculada.version, (pagina) => leer(pagina, web)),
    ...paquete,
    ...listaConHuellas('COMPROBADOS', escritas.COMPROBADOS, calculada.comprobados, web),
    ...listaConHuellas('HUELLAS_DE_ARCHIVOS', escritas.HUELLAS_DE_ARCHIVOS, calculada.archivos, web),
    ...listaConHuellas('PAGINAS_DE_SECCIONES', escritas.PAGINAS_DE_SECCIONES, calculada.secciones, web),
    ...problemasDeVersion(
      servicio.VERSION,
      { catalogo: versionDelCatalogo(servicio.CATALOGO, web, cabeceras, neutro), contenido: calculada.version },
      SERVICE_WORKER,
    ),
  ];
  if (problemas.length) {
    return problemas;
  }
  const esperado = await servicioConValores(valoresCalculados(listasDeLaCopia(publicados), calculada, contexto));
  return leer(SERVICE_WORKER, web) === esperado
    ? []
    : [
        `${SERVICE_WORKER}: no es el que se construye desde src/service-worker/ con sus valores (corrígelo con npm run web:preparar)`,
      ];
}

export async function generarCatalogos(
  publicados: readonly string[],
  huellaDelMapa: string,
  contexto: ContextoWeb,
  alTerminarLaWeb?: () => NonNullable<ContextoWeb['firmas']>,
): Promise<void> {
  const { web } = contexto;
  const listas = listasDeLaCopia(publicados);
  const problemasDeListas = comprobarListasDeArchivos(listas.archivos, listas.bajoDemanda, publicados, web);
  if (problemasDeListas.length) {
    throw new Error(problemasDeListas.join('\n'));
  }
  const cabeceras = cabecerasWeb(politicaDeContenidos(huellaDelMapa));
  const calculada = await versionDeLaWeb({ ...listas, secciones: rutasDeSecciones(publicados) }, cabeceras, contexto);
  for (const pagina of PAGINAS_CON_VERSION) {
    if (publicados.includes(pagina)) {
      writeFileSync(join(web, pagina), fijarMarcador(pagina, readFileSync(join(web, pagina)), calculada.version));
    }
  }
  const firmas = alTerminarLaWeb ? alTerminarLaWeb() : contexto.firmas;
  const servicio = await servicioConValores(
    valoresCalculados(listas, calculada, { ...contexto, firmas: firmas ?? [] }),
  );
  writeFileSync(join(web, SERVICE_WORKER), servicio);
}
