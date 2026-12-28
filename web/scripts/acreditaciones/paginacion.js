import { crear, estado, icono, obtener, t } from './presentacion.js';
export const POR_PAGINA = 5;
const SEGUNDA = 2,
  TERCERA = 3;
/** @param {number} actual @param {number} paginas */
function visiblesDe(actual, paginas) {
  return [
    ...new Set([
      1,
      actual - 1,
      actual,
      actual + 1,
      paginas,
      ...(actual <= SEGUNDA ? [SEGUNDA, TERCERA] : []),
      ...(actual >= paginas - 1 ? [paginas - SEGUNDA, paginas - 1] : []),
    ]),
  ]
    .filter((p) => p >= 1 && p <= paginas)
    .sort((a, b) => a - b);
}
/** @param {number} paginas @param {(n:number)=>()=>void} ir */
function crearPaso(paginas, ir) {
  /** @param {string} clave @param {string} trazo @param {number} destino */
  const paso = (clave, trazo, destino) => {
    const boton = crear(
      'button',
      {
        type: 'button',
        class: `lecturas-paso lecturas-paso--${clave}`,
        'aria-label': t(`${clave}.nombre`),
        disabled: destino < 1 || destino > paginas,
      },
      ...(clave === 'anterior'
        ? [icono('', trazo), crear('span', { class: 'lecturas-paso-texto', texto: t(clave) })]
        : [crear('span', { class: 'lecturas-paso-texto', texto: t(clave) }), icono('', trazo)]),
    );
    boton.addEventListener('click', ir(destino));
    return crear('li', {}, boton);
  };
  return paso;
}
/** @param {number} total @param {()=>void} pintar */
export function pintarPaginas(total, pintar) {
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  /** @param {number} pagina */
  const ir = (pagina) => () => {
    estado.pagina = pagina;
    pintar();
    const titulo = obtener('[data-recuento]');
    titulo.focus({ preventScroll: true });
    titulo.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };
  const paso = crearPaso(paginas, ir);
  const actual = estado.pagina;
  const visibles = visiblesDe(actual, paginas);
  const lista = [paso('anterior', 'M15 6l-6 6 6 6', actual - 1)];
  visibles.forEach((pagina, i) => {
    if (i && pagina - (visibles[i - 1] ?? 0) > 1) {
      lista.push(crear('li', { class: 'cursos-paginas-hueco', 'aria-hidden': 'true', texto: '…' }));
    }
    const boton = crear('button', {
      type: 'button',
      class: 'lecturas-pagina',
      'aria-label': t('pagina', { n: pagina, total: paginas }),
      'aria-current': pagina === actual ? 'page' : null,
      texto: String(pagina),
    });
    boton.addEventListener('click', ir(pagina));
    lista.push(crear('li', {}, boton));
  });
  lista.push(paso('siguiente', 'M9 6l6 6-6 6', actual + 1));
  obtener('[data-paginas-lista]').replaceChildren(...lista);
  obtener('[data-paginas]').hidden = paginas < SEGUNDA;
}
