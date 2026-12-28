import '../sitio.js';
import { pulsaFuera } from '../dom.js';
import { escribir } from '../idioma.js';
import { traducible } from '../textos.js';
import { cargarListado } from './carga-pagina.js';
import { iniciarVista } from './vista.js';

function iniciarPermiso() {
  const bloque = document.querySelector('.cursos-permiso');
  const abrir = bloque?.querySelector('.cursos-info');
  const dialogo = document.getElementById('cursos-permiso');
  if (
    !(bloque instanceof HTMLElement) ||
    !(abrir instanceof HTMLButtonElement) ||
    !(dialogo instanceof HTMLDialogElement)
  ) {
    return;
  }
  abrir.addEventListener('click', () => {
    dialogo.showModal();
    dialogo.scrollTop = 0;
  });
  dialogo.querySelector('.cursos-cerrar')?.addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('click', (evento) => {
    if (pulsaFuera(dialogo, evento)) {
      dialogo.close();
    }
  });
  dialogo.addEventListener('close', () => abrir.focus({ preventScroll: true }));
  bloque.hidden = false;
}

iniciarPermiso();
const progreso = document.querySelector('[data-progreso]');
const estado = document.querySelector('[data-cuenta]');
try {
  const catalogo = await cargarListado();
  const raiz = document.querySelector('main.cursos');
  if (!(raiz instanceof HTMLElement)) {
    throw new Error('Falta la página de Cursos');
  }
  iniciarVista(raiz, catalogo);
} catch (error) {
  if (estado instanceof HTMLElement) {
    escribir(estado, traducible('catalogo.error'));
  }
  console.warn('La entrega de Cursos no está disponible o no es válida', error);
} finally {
  if (progreso instanceof HTMLElement) {
    progreso.hidden = true;
  }
}
