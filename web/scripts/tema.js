import { escribir, escribirAtributo } from './idioma.js';
import { traducible } from './textos.js';

const CLAVE_TEMA = 'faro-tema';
const TEMA_CLARO = 'claro';
const TEMA_OSCURO = 'oscuro';
const COLORES_DE_LA_BARRA = { claro: '#f4f3f0', oscuro: '#111317' };

/** @returns {string} */
function temaActual() {
  return document.documentElement.dataset.tema === TEMA_OSCURO ? TEMA_OSCURO : TEMA_CLARO;
}

/**
 * @param {HTMLElement} boton
 */
function rotular(boton) {
  const rotulo = traducible(temaActual() === TEMA_CLARO ? 'comun.tema.a-noche' : 'comun.tema.a-dia');
  if (boton.matches('[data-cambiar-tema]')) {
    escribir(boton, rotulo);
  } else {
    escribirAtributo(boton, 'aria-label', rotulo);
  }
}

function cambiarTema() {
  const siguiente = temaActual() === TEMA_CLARO ? TEMA_OSCURO : TEMA_CLARO;
  document.documentElement.dataset.tema = siguiente;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLORES_DE_LA_BARRA[siguiente]);
  try {
    localStorage.setItem(CLAVE_TEMA, siguiente);
  } catch {}
}

/**
 * @returns {void}
 */
export function iniciarTema() {
  const botones = [...document.querySelectorAll('.tema-boton, [data-cambiar-tema]')].filter(
    (boton) => boton instanceof HTMLElement,
  );
  if (!botones.length) {
    return;
  }
  const rotularTodos = () => {
    for (const boton of botones) {
      rotular(boton);
    }
  };
  rotularTodos();
  for (const boton of botones) {
    boton.addEventListener('click', cambiarTema);
  }
  new MutationObserver(rotularTodos).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-tema'],
  });
}
