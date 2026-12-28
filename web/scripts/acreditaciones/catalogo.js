import { PaginaIncompleta } from '../dom.js';

/** @import { Idioma, Nombres } from './textos.js' */
/** @typedef {[string|null,string]} Unidad */
/**
 * @typedef {[codigo:string, es:string, ca:string, nivel:number, horas:number|null,
 * familia:string, boe:string, directas:string[], grupo:string[], unidades:Unidad[]]} Certificado
 */
/**
 * @typedef {{certificados:Certificado[], ocupaciones:Record<string,Nombres>,
 * punto:{telefono:string,url:string}, enlaces:{tramite:Record<Idioma,string>,
 * orientacion:{ca:string}, expedicion:{ca:string}}}} Catalogo
 */
/** @typedef {Record<string,string[]>} Alias */

const plantilla = document.querySelector('template[data-catalogo-acreditaciones]');
if (!(plantilla instanceof HTMLTemplateElement)) {
  throw new PaginaIncompleta('Falta el catálogo de acreditaciones');
}
/** @type {{datos: Catalogo, alias: Alias}} */
export const { datos, alias } = JSON.parse(plantilla.content.textContent ?? '');
