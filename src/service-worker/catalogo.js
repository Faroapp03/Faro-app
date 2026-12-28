import { CATALOGO, FIRMAS, VERSION } from './generado.js';
import { rutaFueraDeLaCopia } from './politica.js';
import './portal.js';

const BASE = new URL('./', self.location.href);

/** @param {string} archivo */
function admitidoEnLaCopia(archivo) {
  const url = new URL(archivo, BASE);
  return (
    url.origin === BASE.origin &&
    url.pathname.startsWith(BASE.pathname) &&
    !rutaFueraDeLaCopia(url.pathname.slice(BASE.pathname.length))
  );
}

/**
 * @param {readonly string[]} clases
 */
const publicasDe = (clases) =>
  CATALOGO.filter(([archivo, , clase]) => clases.includes(clase) && admitidoEnLaCopia(archivo));
const PRECARGA_PUBLICA = publicasDe(['instalar', 'adorno', 'seccion']);
const ARCHIVOS_PUBLICOS = PRECARGA_PUBLICA.map(([archivo]) => archivo);
const DEMANDA_PUBLICA = publicasDe(['demanda']).map(([archivo]) => archivo);
/** @type {(readonly [string, string])[]} */
const COMPROBADOS_PUBLICOS = publicasDe(['comprobado']).map(([archivo, huella]) => [archivo, huella]);
const FIRMAS_PUBLICAS = FIRMAS.filter(([archivo]) => admitidoEnLaCopia(archivo));

const ENTRADA_DEL_RECORRIDO = 'recorrido.html';
const IMPRESCINDIBLES = [
  ...PRECARGA_PUBLICA.filter(([archivo, , clase]) => clase !== 'adorno' && archivo !== ENTRADA_DEL_RECORRIDO).map(
    ([archivo]) => archivo,
  ),
  ...COMPROBADOS_PUBLICOS.map(([archivo]) => archivo),
  ...FIRMAS_PUBLICAS.map(([archivo]) => archivo),
];
const COMPLEMENTARIOS = PRECARGA_PUBLICA.filter(
  ([archivo, , clase]) => clase === 'adorno' || archivo === ENTRADA_DEL_RECORRIDO,
).map(([archivo]) => archivo);

const PREFIJO = `faro:${BASE.href}:`;
const CIFRAS_DE_LA_FIRMA = 16;
const ULTIMA_FIRMA = FIRMAS_PUBLICAS.at(-1);
const COPIA = `${PREFIJO}${VERSION}${ULTIMA_FIRMA ? `+${ULTIMA_FIRMA[1].slice(0, CIFRAS_DE_LA_FIRMA)}` : ''}`;
/**
 * @param {string} archivo
 * @returns {string}
 */
const urlDe = (archivo) => new URL(archivo, BASE).href;
const GUARDABLES = new Set([...ARCHIVOS_PUBLICOS, ...DEMANDA_PUBLICA].map(urlDe));
const HUELLAS = new Map(
  [...COMPROBADOS_PUBLICOS, ...FIRMAS_PUBLICAS].map(([archivo, huella]) => [urlDe(archivo), huella]),
);
const REDUCIDAS = new Map(
  DEMANDA_PUBLICA.filter((archivo) => archivo.endsWith('.webp')).map((foto) => [
    urlDe(foto),
    urlDe(foto.replace(/\.webp$/, '-800.webp')),
  ]),
);
const SIN_CONEXION = urlDe('sin-conexion.html');
const HUELLAS_DE_PAGINAS = new Map(
  CATALOGO.filter(([, , clase]) => clase === 'seccion').map(([archivo, huella]) => [urlDe(archivo), huella]),
);
const HUELLAS_DE_ARCHIVOS_PUBLICOS = new Map(
  publicasDe(['instalar', 'adorno', 'seccion', 'demanda']).map(([archivo, huella]) => [urlDe(archivo), huella]),
);
const HUELLAS_DE_LA_COPIA = new Map([...HUELLAS_DE_ARCHIVOS_PUBLICOS, ...HUELLAS_DE_PAGINAS, ...HUELLAS]);

export {
  BASE,
  COMPLEMENTARIOS,
  COPIA,
  ENTRADA_DEL_RECORRIDO,
  GUARDABLES,
  HUELLAS,
  HUELLAS_DE_LA_COPIA,
  HUELLAS_DE_PAGINAS,
  IMPRESCINDIBLES,
  PREFIJO,
  REDUCIDAS,
  SIN_CONEXION,
  urlDe,
};
