import { comprobarAcceso } from './acceso.js';
import { prepararContacto } from './contacto.js';
import { iniciarIdioma } from './idioma.js';
import { iniciarInstalacion } from './instalacion.js';
import { iniciarInvitacion } from './invitacion.js';
import { iniciarMenu } from './menu.js';
import { iniciarModoRecorrido } from './menu-recorrido.js';
import { iniciarSalirPortal } from './salir-portal.js';
import { iniciarSecciones } from './secciones.js';
import { avisarDeIdiomaNoCargado, iniciarSelectorIdioma } from './selector-idioma.js';
import { iniciarTema } from './tema.js';

const idiomaElegido = document.documentElement.dataset.idioma;
const conElIdiomaElegido = await iniciarIdioma();
await iniciarSecciones();
iniciarSelectorIdioma();
iniciarMenu();
iniciarTema();
iniciarInstalacion();
iniciarModoRecorrido();
void iniciarSalirPortal();
prepararContacto();
iniciarInvitacion();
void comprobarAcceso();
if (!conElIdiomaElegido && idiomaElegido) {
  avisarDeIdiomaNoCargado(idiomaElegido);
}
