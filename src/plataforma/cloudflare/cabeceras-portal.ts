import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { cabecerasAislamiento, VALOR_HSTS } from '../cabeceras-web.ts';
import { varianteDeRuta } from './entrada-recorrido.ts';

const REFERENCIA_DEL_RECORRIDO = 'same-origin';
const AISLAMIENTO = Object.entries(cabecerasAislamiento());
const ROBOTS = 'noindex, nofollow, noarchive';
const PAGINAS_INDEXABLES = new Set([
  '/',
  '/inicio.html',
  '/entender-ia.html',
  '/que-es-faro.html',
  '/biblioteca.html',
  '/cursos.html',
  '/acreditaciones.html',
  '/datos-globales.html',
  '/datos-globales-ue.html',
  '/datos-globales-mundo.html',
  '/origen-datos.html',
  '/informe-ejemplo.html',
  '/creditos.html',
  '/informacion-y-creditos.html',
  '/accesibilidad.html',
  '/instalar.html',
  '/verificable.html',
]);

const PAGINAS_SIN_INDICE = ['/doctor.html', '/faro-por-dentro.html'];

export const ROBOTS_PUBLICO = [
  'User-agent: *',
  'Disallow: /',
  'Disallow: /administracion',
  'Disallow: /api/',
  ...[...PAGINAS_INDEXABLES, ...PAGINAS_SIN_INDICE].flatMap((ruta) => [
    `Allow: ${ruta}$`,
    `Allow: ${ruta}?idioma=es$`,
    `Allow: ${ruta}?idioma=ca$`,
  ]),
  ...['estilos', 'js', 'scripts', 'imagenes', 'tipografias', 'terceros', 'recursos'].map((ruta) => `Allow: /${ruta}/`),
  '',
].join('\n');

function indexable(peticion: Request, respuesta: Response, url: URL): boolean {
  return (
    url.protocol === 'https:' &&
    (peticion.method === 'GET' || peticion.method === 'HEAD') &&
    PAGINAS_INDEXABLES.has(url.pathname) &&
    (!url.search || /^\?idioma=(es|ca)$/.test(url.search)) &&
    respuesta.status === ESTADO_HTTP.correcto &&
    /^text\/html(?:;|$)/i.test(respuesta.headers.get('content-type') ?? '')
  );
}

export function protegidaPorElPortal(respuesta: Response): boolean {
  return respuesta.headers.get('x-robots-tag') === ROBOTS;
}

function conservaReferencia(peticion: Request, respuesta: Response): boolean {
  if (respuesta.headers.get('referrer-policy') !== REFERENCIA_DEL_RECORRIDO) {
    return false;
  }
  try {
    return varianteDeRuta(new URL(peticion.url).pathname) !== null;
  } catch {
    return false;
  }
}

export function protegerRespuestaPortal(
  peticion: Request,
  respuesta: Response,
  url = new URL(peticion.url),
  publico = false,
): Response {
  const salida = new Response(respuesta.body, respuesta);
  const referencia = conservaReferencia(peticion, respuesta);
  for (const [nombre, valor] of AISLAMIENTO) {
    if (!(referencia && nombre === 'referrer-policy')) {
      salida.headers.set(nombre, valor);
    }
  }
  if (!publico || !indexable(peticion, respuesta, url)) {
    salida.headers.set('x-robots-tag', ROBOTS);
  }
  if (url.protocol === 'https:') {
    salida.headers.set('strict-transport-security', VALOR_HSTS);
  }
  return salida;
}
