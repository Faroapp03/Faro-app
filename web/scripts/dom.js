const PROPIEDADES_PROHIBIDAS = new Set(['innerHTML', 'outerHTML', 'srcdoc']);

const CREADAS_FUERA_DE_LA_PAGINA = new Set(['select']);

let documentoSinPolitica = /** @type {Document | null} */ (null);

export class PropiedadProhibida extends TypeError {
  /** @override */
  name = 'PropiedadProhibida';
}

export class PaginaIncompleta extends Error {
  /** @override */
  name = 'PaginaIncompleta';
}

/**
 * @overload
 * @param {string} id
 * @returns {HTMLElement}
 */
/**
 * @template {HTMLElement} Elemento
 * @overload
 * @param {string} id
 * @param {abstract new () => Elemento} Clase
 * @returns {Elemento}
 */
/**
 * @param {string} id
 * @param {abstract new () => HTMLElement} [Clase]
 * @returns {HTMLElement}
 */
export function porId(id, Clase) {
  const elemento = document.getElementById(id);
  if (!elemento) {
    throw new PaginaIncompleta(`La página no tiene #${id}`);
  }
  if (Clase && !(elemento instanceof Clase)) {
    throw new PaginaIncompleta(`#${id} no es un ${Clase.name}`);
  }
  return elemento;
}

/**
 * @template {keyof HTMLElementTagNameMap} Etiqueta
 * @param {Etiqueta} etiqueta
 * @returns {HTMLElementTagNameMap[Etiqueta]}
 */
function elementoNuevo(etiqueta) {
  if (!CREADAS_FUERA_DE_LA_PAGINA.has(etiqueta)) {
    return document.createElement(etiqueta);
  }
  documentoSinPolitica ??= document.implementation.createHTMLDocument('');
  return document.adoptNode(documentoSinPolitica.createElement(etiqueta));
}

/**
 * @template {keyof HTMLElementTagNameMap} Etiqueta
 * @param {Etiqueta} etiqueta
 * @param {Partial<HTMLElementTagNameMap[Etiqueta]>} propiedades
 * @param {...(Node | string)} hijos
 * @returns {HTMLElementTagNameMap[Etiqueta]}
 */
export function crear(etiqueta, propiedades = {}, ...hijos) {
  const prohibida = Object.keys(propiedades).find(
    (nombre) => PROPIEDADES_PROHIBIDAS.has(nombre) || nombre.toLowerCase().startsWith('on'),
  );
  if (prohibida) {
    throw new PropiedadProhibida(`crear(): la propiedad «${prohibida}» interpretaría HTML o código`);
  }
  const elemento = Object.assign(elementoNuevo(etiqueta), propiedades);
  elemento.append(...hijos);
  return elemento;
}

/**
 * @param {HTMLDialogElement} dialogo
 * @param {MouseEvent} evento
 * @returns {boolean}
 */
export function pulsaFuera(dialogo, evento) {
  if (evento.target !== dialogo) {
    return false;
  }
  const caja = dialogo.getBoundingClientRect();
  const fueraEnHorizontal = evento.clientX < caja.left || evento.clientX > caja.right;
  const fueraEnVertical = evento.clientY < caja.top || evento.clientY > caja.bottom;
  return fueraEnHorizontal || fueraEnVertical;
}
