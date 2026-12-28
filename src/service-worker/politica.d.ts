export declare const CSP_DE_LAS_PAGINAS: string;
export declare const PAGINAS_DEL_SERVICIO: Readonly<
  Record<'sin-conexion' | 'no-comprobada' | 'retirada' | 'otra-version' | 'acceso-sin-conexion', string>
>;

export { consultarAutoridadSecciones } from '../../web/scripts/secciones-publicas.js';
export { paginaDeLaRuta, seccionDeLaRuta } from '../administracion/secciones-web.js';
export {
  claveDeCopia,
  esDeLaWeb,
  esNavegacionRecorrido,
  rutaEsEntradaRecorrido,
  rutaFueraDeLaCopia,
} from '../plataforma/politica-cache-web.ts';
