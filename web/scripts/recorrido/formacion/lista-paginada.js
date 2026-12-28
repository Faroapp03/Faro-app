import { POR_PAGINA, pintarPaginas } from '../../catalogo-cursos/paginacion.js';
import { crear } from '../../dom.js';
import { escribir, escribirAtributo } from '../../idioma.js';
import { traducible } from '../../textos.js';

/** @param {HTMLElement[]} filas @param {HTMLElement} elegida */
function conectarEleccion(filas, elegida) {
  for (const fila of filas) {
    const entrada = fila.querySelector('input');
    if (!entrada) {
      continue;
    }
    const actualizar = () => {
      if (entrada.checked) {
        const curso = fila.querySelector('.cursos-titulo-publicado')?.textContent ?? '';
        escribir(elegida, traducible('formacion.dos.elegido', { curso }));
      }
      elegida.hidden = !entrada.checked;
    };
    entrada.addEventListener('change', actualizar);
    if (entrada.checked) {
      actualizar();
    }
  }
}

/** @param {HTMLElement[]} filas @param {HTMLElement} cursos */
export function paginarCursos(filas, cursos) {
  if (filas.length <= POR_PAGINA) {
    return null;
  }
  const paginas = Math.ceil(filas.length / POR_PAGINA);
  const lista = crear('ol', { className: 'lecturas-paginas-lista' });
  const panel = crear('nav', { className: 'lecturas-paginas cursos-paginas' }, lista);
  escribirAtributo(panel, 'aria-label', traducible('catalogo.paginas'));
  const elegida = crear('p', { className: 'rc-plan-seleccion', role: 'status', hidden: true });
  const indiceElegido = filas.findIndex((fila) => fila.querySelector('input')?.checked);
  let pagina = Math.floor(Math.max(0, indiceElegido) / POR_PAGINA);
  function pintar() {
    filas.forEach((fila, indice) => {
      fila.hidden = Math.floor(indice / POR_PAGINA) !== pagina;
    });
    pintarPaginas({ panel, lista }, { pagina, paginas, ir });
  }
  /** @param {number} destino */
  function ir(destino) {
    if (destino === pagina || destino < 0 || destino >= paginas) {
      return;
    }
    pagina = destino;
    pintar();
    filas[pagina * POR_PAGINA]?.querySelector('a')?.focus({ preventScroll: true });
    cursos.scrollIntoView({ block: 'start' });
  }
  conectarEleccion(filas, elegida);
  pintar();
  return crear('div', {}, panel, elegida);
}
