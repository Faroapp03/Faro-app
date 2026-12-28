import './sitio.js';
import { texto } from './textos.js';

const BARRIDO = 700;
const POR_DENTRO = 'faro-por-dentro.html';

function llevarLoTecnico() {
  const marca = decodeURIComponent(location.hash.slice(1));
  if (marca && !document.getElementById(marca)) {
    location.replace(`${POR_DENTRO}#${encodeURIComponent(marca)}`);
  }
}

/**
 * @param {HTMLElement} tarjeta
 */
function prepararBorrado(tarjeta) {
  const antes = /** @type {HTMLElement} */ (tarjeta.querySelector('.dp-borrar-antes'));
  const despues = /** @type {HTMLElement} */ (tarjeta.querySelector('.dp-borrar-despues'));
  const probar = tarjeta.querySelector('[data-probar]');
  despues.inert = true;
  probar?.removeAttribute('hidden');
  probar?.addEventListener('click', async () => {
    if (!window.confirm(texto('informacion-y-creditos.borrar.confirmar'))) {
      return;
    }
    const { borrarLoDeFaro } = await import('./borrar-datos.js');
    if (!(await borrarLoDeFaro())) {
      window.alert(texto('informacion-y-creditos.borrar.error'));
      return;
    }
    tarjeta.classList.add('dp-borrada');
    antes.inert = true;
    despues.inert = false;
    setTimeout(() => despues.querySelector('button')?.focus({ preventScroll: true }), BARRIDO);
  });
  tarjeta.querySelector('[data-volver]')?.addEventListener('click', () => {
    tarjeta.classList.remove('dp-borrada');
    antes.inert = false;
    despues.inert = true;
    antes.querySelector('button')?.focus({ preventScroll: true });
  });
}

llevarLoTecnico();
window.addEventListener('hashchange', llevarLoTecnico);
for (const tarjeta of document.querySelectorAll('[data-borrar]')) {
  prepararBorrado(/** @type {HTMLElement} */ (tarjeta));
}

/** @param {HTMLElement} boton */
function prepararInfo(boton) {
  const abrir = (/** @type {boolean} */ abierta) => boton.setAttribute('aria-expanded', String(abierta));
  boton.addEventListener('click', () => abrir(boton.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('click', (evento) => {
    if (evento.target instanceof Node && !boton.contains(evento.target)) {
      abrir(false);
    }
  });
  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') {
      abrir(false);
    }
  });
}

for (const boton of document.querySelectorAll('[data-info]')) {
  prepararInfo(/** @type {HTMLElement} */ (boton));
}
