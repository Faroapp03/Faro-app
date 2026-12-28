import { PaginaIncompleta, porId } from '../dom.js';
import { idiomaLocal } from './presentacion.js';
import { textos } from './textos.js';

function controles() {
  const proceso = porId('proceso');
  const guia = proceso.querySelector('.ag-pasos');
  const rotulo = proceso.querySelector('.etapas-rotulo');
  const anterior = proceso.querySelector('[data-delta="-1"]');
  const siguiente = proceso.querySelector('[data-delta="1"]');
  const ir = proceso.querySelector('[data-ir-al-buscador]');
  const buscar = document.querySelector('[data-etapas-barra] a[href="#buscar"]');
  if (
    !(
      guia instanceof HTMLElement &&
      rotulo instanceof HTMLElement &&
      anterior instanceof HTMLButtonElement &&
      siguiente instanceof HTMLButtonElement &&
      ir instanceof HTMLAnchorElement &&
      buscar instanceof HTMLAnchorElement
    )
  ) {
    throw new PaginaIncompleta('Faltan controles de la guía de acreditación');
  }
  guia.querySelector('.etapas-barra > ol')?.setAttribute('role', 'tablist');
  const pasos = [...guia.querySelectorAll('a[role="tab"]')].map((enlace) => {
    if (!(enlace instanceof HTMLAnchorElement)) {
      throw new PaginaIncompleta('Falta el enlace al paso');
    }
    const panel = porId(enlace.hash.slice(1));
    panel.tabIndex = 0;
    return { enlace, panel };
  });
  return { guia, rotulo, anterior, siguiente, ir, buscar, pasos, actual: 0 };
}

/** @typedef {ReturnType<typeof controles>} Guia */

/** @param {Guia} vista @param {number} indice */
function mostrar(vista, indice) {
  const { pasos, anterior, siguiente, rotulo } = vista;
  const paso = pasos[indice];
  if (!paso) {
    return;
  }
  vista.actual = indice;
  for (const { enlace, panel } of pasos) {
    const elegida = enlace === paso.enlace;
    enlace.setAttribute('aria-selected', String(elegida));
    enlace.tabIndex = elegida ? 0 : -1;
    if (elegida) {
      enlace.setAttribute('aria-current', 'step');
    } else {
      enlace.removeAttribute('aria-current');
    }
    panel.classList.toggle('etapa--actual', elegida);
  }
  anterior.disabled = indice === 0;
  siguiente.disabled = indice === pasos.length - 1;
  const clave = `ag.rotulo${indice + 1}`;
  rotulo.dataset.t = clave;
  rotulo.textContent = textos[idiomaLocal()][clave] ?? '';
}

/** @param {Guia} vista @param {number} indice */
function seleccionar(vista, indice) {
  const { pasos, guia } = vista;
  const paso = pasos[indice];
  if (!paso) {
    return;
  }
  mostrar(vista, indice);
  history.replaceState(history.state, '', paso.enlace.hash);
  paso.enlace.focus({ preventScroll: true });
  const titulo = paso.panel.querySelector('h3');
  if (guia.getBoundingClientRect().top < -1 || (titulo && titulo.getBoundingClientRect().bottom > innerHeight)) {
    guia.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
}

/** @param {Guia['pasos']} pasos @param {(indice:number)=>void} elegir */
function enlazarPestanas(pasos, elegir) {
  pasos.forEach(({ enlace }, i) => {
    enlace.addEventListener('click', (evento) => {
      if (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey || evento.button > 0) {
        return;
      }
      evento.preventDefault();
      elegir(i);
    });
    enlace.addEventListener('keydown', (evento) => {
      if (evento.ctrlKey || evento.metaKey || evento.altKey || evento.shiftKey) {
        return;
      }
      let indice;
      switch (evento.key) {
        case 'ArrowLeft':
          indice = (i + pasos.length - 1) % pasos.length;
          break;
        case 'ArrowRight':
          indice = (i + 1) % pasos.length;
          break;
        case 'Home':
          indice = 0;
          break;
        case 'End':
          indice = pasos.length - 1;
          break;
        case ' ':
          indice = i;
          break;
        default:
          return;
      }
      evento.preventDefault();
      elegir(indice);
    });
  });
}

/** @param {Guia} vista */
function enlazarBuscador({ ir, buscar }) {
  ir.addEventListener('click', (evento) => {
    if (
      evento.defaultPrevented ||
      evento.button > 0 ||
      evento.ctrlKey ||
      evento.metaKey ||
      evento.shiftKey ||
      evento.altKey
    ) {
      return;
    }
    evento.preventDefault();
    buscar.click();
    const campo = porId('acred-consulta', HTMLInputElement);
    campo.focus({ preventScroll: true });
    campo.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
}

export function iniciarGuia() {
  const vista = controles();
  const { guia, pasos, anterior, siguiente } = vista;
  enlazarPestanas(pasos, (i) => seleccionar(vista, i));
  enlazarBuscador(vista);
  anterior.addEventListener('click', () => seleccionar(vista, vista.actual - 1));
  siguiente.addEventListener('click', () => seleccionar(vista, vista.actual + 1));
  const sincronizar = () => {
    const indice = pasos.findIndex(({ enlace }) => enlace.hash === location.hash);
    if (indice !== -1) {
      mostrar(vista, indice);
      guia.scrollIntoView({ block: 'start', behavior: 'instant' });
    } else if (location.hash === '#proceso') {
      document.querySelector('[data-etapas-barra]')?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  };
  const actualizar = () => requestAnimationFrame(sincronizar);
  window.addEventListener('pageshow', actualizar);
  window.addEventListener('hashchange', actualizar);
  window.addEventListener('popstate', actualizar);
  actualizar();
}
