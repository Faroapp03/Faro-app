import { SEGUNDOS_POR_DIA } from '../comun/tiempo.ts';
import { HUELLA_DEL_MAPA_DE_MODULOS } from './mapa-de-modulos.ts';
import { CACHE_DEL_PAQUETE } from './paquete-publicado.ts';

const DIAS_DE_UNA_SEMANA = 7;
const DIAS_DE_UN_ANO = 365;
const VIGENCIA_DEL_HSTS_S = DIAS_DE_UN_ANO * SEGUNDOS_POR_DIA;

const PERMISOS_DENEGADOS = [
  'accelerometer',
  'bluetooth',
  'camera',
  'display-capture',
  'geolocation',
  'gyroscope',
  'hid',
  'idle-detection',
  'local-fonts',
  'magnetometer',
  'microphone',
  'midi',
  'payment',
  'screen-wake-lock',
  'serial',
  'usb',
  'xr-spatial-tracking',
] as const;

export const PORTADA = '/inicio.html';

export const RUTA_CATALOGO_DE_APIS = '/.well-known/api-catalog';
export const ENLACE_AL_CATALOGO = `<${RUTA_CATALOGO_DE_APIS}>; rel="api-catalog"`;

export const RUTA_REGLAS_DE_ESPECULACION = '/reglas-de-especulacion.json';
export const TIPO_REGLAS_DE_ESPECULACION = 'application/speculationrules+json';

export const RUTA_DE_AVISOS = '/avisos-del-navegador';
export const PUNTO_DE_AVISOS = 'avisos';
export const VIGENCIA_DE_LOS_AVISOS_S: number = DIAS_DE_UNA_SEMANA * SEGUNDOS_POR_DIA;

export const POLITICAS_DE_CONFIANZA = ['faro-guiones', 'faro-informe'] as const;

export function politicaDeContenidos(huellaDelMapa: string): string {
  return [
    "default-src 'self'",
    ['script-src', "'self'", huellaDelMapa].filter((parte) => parte !== '').join(' '),
    "frame-src 'none'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "require-trusted-types-for 'script'",
    `trusted-types ${POLITICAS_DE_CONFIANZA.join(' ')}`,
    `report-to ${PUNTO_DE_AVISOS}`,
  ].join('; ');
}

export const POLITICA_DE_CONTENIDOS = politicaDeContenidos(HUELLA_DEL_MAPA_DE_MODULOS);

const AISLAMIENTO_DE_ORIGEN = 'require-corp';

const PUNTOS_DE_AVISO = `${PUNTO_DE_AVISOS}="${RUTA_DE_AVISOS}"`;

const REGISTRO_DE_ERRORES_DE_RED = JSON.stringify({
  report_to: PUNTO_DE_AVISOS,
  max_age: VIGENCIA_DE_LOS_AVISOS_S,
  success_fraction: 0,
  failure_fraction: 1,
});

const GRUPO_DE_AVISOS = JSON.stringify({
  group: PUNTO_DE_AVISOS,
  max_age: VIGENCIA_DE_LOS_AVISOS_S,
  endpoints: [{ url: RUTA_DE_AVISOS }],
});

export function cabecerasAislamiento(): Readonly<Record<string, string>> {
  return {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'permissions-policy': PERMISOS_DENEGADOS.map((permiso) => `${permiso}=()`).join(', '),
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'cross-origin-embedder-policy': AISLAMIENTO_DE_ORIGEN,
    'origin-agent-cluster': '?1',
  };
}

export function cabecerasWeb(politica: string): Readonly<Record<string, string>> {
  return {
    ...cabecerasAislamiento(),
    'content-security-policy': politica,
    'reporting-endpoints': PUNTOS_DE_AVISO,
    'report-to': GRUPO_DE_AVISOS,
    nel: REGISTRO_DE_ERRORES_DE_RED,
  };
}

export const CABECERAS_WEB = cabecerasWeb(POLITICA_DE_CONTENIDOS);

export const POLITICA_DE_INTEGRIDAD = 'blocked-destinations=(script)';

function cabeceraDeIntegridad(ruta: string): Readonly<Record<string, string>> {
  if (!ruta.endsWith('.html')) {
    return {};
  }
  return { 'integrity-policy-report-only': POLITICA_DE_INTEGRIDAD };
}

export function cabecerasDePagina(ruta: string): Readonly<Record<string, string>> {
  if (!ruta.endsWith('.html')) {
    return {};
  }
  return {
    ...cabeceraDeIntegridad(ruta),
    'speculation-rules': `"${RUTA_REGLAS_DE_ESPECULACION}"`,
    link: ENLACE_AL_CATALOGO,
  };
}

export const CARPETAS_PUBLICAS_CON_HUELLA: readonly string[] = Object.freeze(['js/', 'motor/trozos/']);

const NOMBRE_CON_HUELLA = /^[a-z0-9-]+-(?:[0-9a-f]{16}|[A-Z2-7]{8})\.js$/;

function conHuellaEnElNombre(ruta: string): boolean {
  const carpeta = CARPETAS_PUBLICAS_CON_HUELLA.find((publica) => ruta.startsWith(`/${publica}`));
  return carpeta !== undefined && NOMBRE_CON_HUELLA.test(ruta.slice(carpeta.length + 1));
}

export interface CabecerasDeLaWeb {
  readonly web: Readonly<Record<string, string>>;
  readonly paraRuta: (ruta: string) => Readonly<Record<string, string>>;
}

export function cabecerasDeLaWeb(huellaDelMapa: string): CabecerasDeLaWeb {
  const politica = politicaDeContenidos(huellaDelMapa);
  const web = huellaDelMapa === HUELLA_DEL_MAPA_DE_MODULOS ? CABECERAS_WEB : cabecerasWeb(politica);
  const deLaPagina: Readonly<Record<string, string>> = { ...web, ...cabecerasDePagina('.html') };
  const conHuella: Readonly<Record<string, string>> = { ...web, 'cache-control': CACHE_DEL_PAQUETE };
  return { web, paraRuta: (ruta) => cabecerasDeRuta(ruta, { politica, web, deLaPagina, conHuella }) };
}

function cabecerasDeRuta(
  ruta: string,
  de: {
    readonly politica: string;
    readonly web: Readonly<Record<string, string>>;
    readonly deLaPagina: Readonly<Record<string, string>>;
    readonly conHuella: Readonly<Record<string, string>>;
  },
): Readonly<Record<string, string>> {
  const { politica, web, deLaPagina, conHuella } = de;
  if (conHuellaEnElNombre(ruta)) {
    return conHuella;
  }
  const cabeceras = ruta.endsWith('.html') ? deLaPagina : web;
  if (ruta !== '/activar-acceso.html') {
    return cabeceras;
  }
  const privadas: Record<string, string> = { ...cabeceras, 'cache-control': 'no-store', pragma: 'no-cache' };
  for (const nombre of [
    'speculation-rules',
    'reporting-endpoints',
    'report-to',
    'nel',
    'integrity-policy-report-only',
  ]) {
    delete privadas[nombre];
  }
  privadas['content-security-policy'] = politica.replace(`; report-to ${PUNTO_DE_AVISOS}`, '');
  return privadas;
}

const DE_LA_WEB_PUBLICADA = cabecerasDeLaWeb(HUELLA_DEL_MAPA_DE_MODULOS);

export function cabecerasParaRuta(ruta: string): Readonly<Record<string, string>> {
  return DE_LA_WEB_PUBLICADA.paraRuta(ruta);
}

export function tipoPropioDe(ruta: string): string | null {
  return ruta === RUTA_REGLAS_DE_ESPECULACION ? TIPO_REGLAS_DE_ESPECULACION : null;
}

export const VALOR_HSTS = `max-age=${VIGENCIA_DEL_HSTS_S}`;

export const POLITICA_DE_LA_API = "default-src 'none'; frame-ancestors 'none'";

export function conCabecerasWeb(respuesta: Response, ruta = ''): Response {
  const cabeceras = new Headers(respuesta.headers);
  if (ruta === '/activar-acceso.html') {
    for (const nombre of [
      'speculation-rules',
      'reporting-endpoints',
      'report-to',
      'nel',
      'integrity-policy-report-only',
    ]) {
      cabeceras.delete(nombre);
    }
  }
  for (const [nombre, valor] of Object.entries(cabecerasParaRuta(ruta))) {
    cabeceras.set(nombre, valor);
  }
  cabeceras.set('strict-transport-security', VALOR_HSTS);
  return new Response(respuesta.body, {
    status: respuesta.status,
    statusText: respuesta.statusText,
    headers: cabeceras,
  });
}

export function conCabecerasDeLaApi(respuesta: Response): Response {
  respuesta.headers.set('strict-transport-security', VALOR_HSTS);
  respuesta.headers.set('content-security-policy', POLITICA_DE_LA_API);
  respuesta.headers.set('x-content-type-options', 'nosniff');
  return respuesta;
}
