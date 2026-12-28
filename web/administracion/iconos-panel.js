const SVG = 'http://www.w3.org/2000/svg';

/** @param {string} nombre @returns {SVGSVGElement} */
export function icono(nombre) {
  const svg = /** @type {SVGSVGElement} */ (document.createElementNS(SVG, 'svg'));
  svg.setAttribute('class', `panel-icono panel-icono--${nombre}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const uso = document.createElementNS(SVG, 'use');
  uso.setAttribute('href', `#panel-i-${nombre}`);
  svg.append(uso);
  return svg;
}
