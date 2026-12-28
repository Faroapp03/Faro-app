import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { conVersiones, traducible } from '../textos.js';

const ACCIONES = conVersiones({ es: 'Acciones del documento', ca: 'Accions del document' });
const MAS = conVersiones({ es: 'Más opciones', ca: 'Més opcions' });
const PDF = conVersiones({ es: 'Guardar PDF o imprimir', ca: 'Desar PDF o imprimir' });

/** @param {HTMLElement} panel */
function identificarPanel(panel) {
  panel.classList.add('rc-panel-documento');
  panel.setAttribute('role', 'group');
  escribirAtributo(panel, 'aria-label', ACCIONES);
}

/** @param {HTMLElement} host */
export function ordenarAccionesDelInforme(host) {
  const panel = host.querySelector('.ib-cierre');
  const acciones = panel?.querySelector('.acciones');
  if (!(panel instanceof HTMLElement) || !acciones) {
    return;
  }
  identificarPanel(panel);
  const pdf = acciones.querySelector('#imprimir');
  if (pdf instanceof HTMLElement) {
    escribir(pdf, PDF);
  }
  const otras = [...acciones.children].filter((control) => !control.matches('#imprimir, [data-origen-datos]'));
  if (otras.length) {
    const resumen = escribir(crear('summary'), MAS);
    const opciones = crear('details', { className: 'rc-panel-documento-mas' }, resumen, crear('div', {}, ...otras));
    opciones.addEventListener('keydown', (evento) => {
      if (evento.key === 'Escape' && opciones.open) {
        opciones.open = false;
        resumen.focus();
      }
    });
    acciones.append(opciones);
  }
  panel.parentElement?.prepend(panel);
}

/** @param {() => void} imprimir */
export function panelDeLaHoja(imprimir) {
  const guardar = escribir(crear('button', { type: 'button', className: 'rc-boton-principal' }), PDF);
  guardar.addEventListener('click', imprimir);
  const panel = crear('div', {}, crear('div', { className: 'acciones' }, guardar));
  identificarPanel(panel);
  return panel;
}

/** @param {'informe'|'hoja-de-ruta'} documento */
export function colocarVueltaADocumentos(documento) {
  const volver = document.getElementById('volver-documentos');
  const panel = document.querySelector(`#${documento} .rc-panel-documento`);
  if (volver && panel) {
    panel.prepend(volver);
  }
}

/** @param {string} id */
export function botonQr(id) {
  return escribir(
    crear('button', { type: 'button', id, className: 'rc-boton-secundario' }),
    traducible('recorrido.documento.qr'),
  );
}
