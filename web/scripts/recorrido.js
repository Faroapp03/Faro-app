import './sitio.js';
import './compatibilidad.js';
import { cargarDiccionario } from '../idiomas/cargar.js';
import { crearAviso } from './aviso.js';
import { escucharBorrado } from './aviso-de-borrado.js';
import { porId, pulsaFuera } from './dom.js';
import { escribir } from './idioma.js';
import { hayMensajeDeLaPersona } from './marcas-del-recorrido.js';
import { codigoRecibido, tomarCodigoDelFragmento } from './otro-dispositivo/fragmento.js';
import { llevarLaOpcionEnfocadaALaVista, seguirAlturaVisible } from './recorrido/altura-visible.js';
import { cancelarPeticiones, senalDeCancelacion } from './recorrido/api/transporte.js';
import { iniciarAyudas } from './recorrido/ayudas.js';
import { enfocarCompositor, iniciarCompositor, textoEnLaBarra, vaciarBarra } from './recorrido/compositor.js';
import { decirFaro, vaciarConversacion } from './recorrido/conversacion.js';
import { olvidarTraducciones } from './recorrido/datos-traducidos.js';
import { abrirFueraSinPerderLaConversacion } from './recorrido/enlaces-de-salida.js';
import { hayAlgoQuePerder, reiniciarEstado } from './recorrido/estado.js';
import { iniciarGuia } from './recorrido/guia.js';
import { completarDatosEnIdioma, iniciarIdiomaDeLosDatos } from './recorrido/idioma-de-los-datos.js';
import { olvidarLlamadas } from './recorrido/memoria-llamadas.js';
import { PASO_OCUPACION, PASO_TAREAS } from './recorrido/navegacion.js';
import { mostrarError, soltarEspera } from './recorrido/pagina.js';
import { empezarConversacion, iniciarPasoOcupacion, volverEnOcupacion } from './recorrido/paso-ocupacion.js';
import { iniciarPasoTareas, volverATareas } from './recorrido/paso-tareas.js';
import { hayDiccionario, IDIOMAS, idiomaActual, traducible } from './textos.js';
import { versionCambiada } from './version.js';

/** @import { AvisoFlotante } from './aviso.js' */
/** @import { Traducible } from './textos.js' */

/** @type {AvisoFlotante} */
let avisoDeBorrado;

const CONTENEDORES_DEL_RECORRIDO = Object.freeze([
  'form-ocupacion',
  'avisos-tareas',
  'bloques-oficiales',
  'lista-tareas',
  'informe',
]);
/**
 * @type {Record<number, () => void>}
 */
const VOLVER_A = { [PASO_OCUPACION]: volverEnOcupacion, [PASO_TAREAS]: volverATareas };
/**
 * @typedef {{ titulo: string, texto: string, confirmar: string }} TextosDelDialogo
 */
/** @type {Readonly<Record<'nueva', TextosDelDialogo>>} */
const TEXTOS_DEL_DIALOGO = Object.freeze({
  nueva: { titulo: 'recorrido.nueva.titulo', texto: 'recorrido.nueva.texto', confirmar: 'recorrido.nueva.borrar' },
});

/**
 * @typedef {typeof import('./recorrido/paso-informe.js')} PasoDelInforme
 */

/**
 * @type {PasoDelInforme | null}
 */
let paso4 = null;
let fallosDelPaso4 = 0;
/**
 * @type {() => void}
 */
let alEmpezarDeNuevo = borrarTodo;

/**
 * @returns {Promise<PasoDelInforme>}
 */
function importarPaso4() {
  if (!fallosDelPaso4) {
    return import('./recorrido/paso-informe.js');
  }
  return import(`./recorrido/paso-informe.js#reintento-${fallosDelPaso4}`);
}

/**
 * @returns {Promise<PasoDelInforme | null>}
 */
async function cargarPaso4() {
  if (paso4) {
    return paso4;
  }
  if (versionCambiada()) {
    return null;
  }
  try {
    paso4 = await importarPaso4();
  } catch (error) {
    fallosDelPaso4 += 1;
    console.warn('Faro no ha podido traer el paso 4 del recorrido.', error);
  }
  return paso4;
}

function avisarPaso4QueFalta() {
  const clave = versionCambiada() ? 'recorrido.informe.version-nueva' : 'recorrido.informe.sin-paso';
  mostrarError(traducible(clave));
}

/**
 * @param {SubmitEvent} evento
 */
async function verMiInforme(evento) {
  evento.preventDefault();
  const signal = senalDeCancelacion();
  const modulo = await cargarPaso4();
  if (signal.aborted) {
    return;
  }
  if (!modulo) {
    avisarPaso4QueFalta();
    return;
  }
  await modulo.verMiInforme(evento, { alBorrar: borrarTodo });
}

function traerLoQueFalta() {
  void cargarPaso4();
  for (const idioma of IDIOMAS) {
    cargarDiccionario(idioma).catch(() => {});
  }
}

function dejarDeEsperar() {
  cancelarPeticiones();
  soltarEspera();
}

/**
 * @param {MouseEvent} evento
 */
function volver({ target }) {
  const boton = target instanceof Element ? target.closest('[data-volver]') : null;
  if (!(boton instanceof HTMLElement)) {
    return;
  }
  dejarDeEsperar();
  VOLVER_A[Number(boton.dataset.volver)]?.();
}

/**
 * @param {Traducible} [motivo]
 */
function borrarTodo(motivo = traducible('recorrido.borrado-confirmado')) {
  dejarDeEsperar();
  olvidarLlamadas();
  olvidarTraducciones();
  void completarDatosEnIdioma();
  reiniciarEstado();
  paso4?.olvidarInforme();
  vaciarConversacion();
  for (const id of CONTENEDORES_DEL_RECORRIDO) {
    porId(id).replaceChildren();
  }
  document.getElementById('aviso-emparejar')?.remove();
  vaciarBarra();
  window.scrollTo(0, 0);
  empezarConversacion();
  enfocarCompositor();
  avisoDeBorrado.mostrar(motivo);
}

function hayAlgoQueSePerderia() {
  return (
    document.body.dataset.conversacion === 'empezada' ||
    hayAlgoQuePerder({ haHablado: hayMensajeDeLaPersona(), escrito: textoEnLaBarra() })
  );
}

/**
 * @param {BeforeUnloadEvent} evento
 */
function avisarAlSalir(evento) {
  if ('actualizando' in document.documentElement.dataset) {
    return;
  }
  if (!hayAlgoQueSePerderia()) {
    return;
  }
  evento.preventDefault();
  evento.returnValue = '';
}

/**
 * @param {MouseEvent} evento
 */
function pedirNuevaConversacion({ target }) {
  if (!(target instanceof Element) || !target.closest('[data-nueva-conversacion]')) {
    return;
  }
  if (!hayMensajeDeLaPersona()) {
    enfocarCompositor();
    return;
  }
  abrirDialogoNueva(borrarTodo);
}

/**
 * @param {() => void} accion
 * @param {keyof typeof TEXTOS_DEL_DIALOGO} [caso]
 */
function abrirDialogoNueva(accion, caso = 'nueva') {
  alEmpezarDeNuevo = accion;
  const { titulo, texto, confirmar } = TEXTOS_DEL_DIALOGO[caso];
  escribir(porId('t-dialogo-nueva'), traducible(titulo));
  escribir(porId('texto-dialogo-nueva'), traducible(texto));
  escribir(porId('confirmar-dialogo-nueva'), traducible(confirmar));
  const dialogo = porId('dialogo-nueva', HTMLDialogElement);
  dialogo.returnValue = '';
  dialogo.showModal();
}

function prepararDialogoNueva() {
  const dialogo = porId('dialogo-nueva', HTMLDialogElement);
  dialogo.addEventListener('click', (evento) => {
    if (pulsaFuera(dialogo, evento)) {
      dialogo.close();
    }
  });
  dialogo.addEventListener('close', () => {
    if (dialogo.returnValue === 'borrar') {
      alEmpezarDeNuevo();
    }
  });
}

function alBorrarEnOtraPestana() {
  dejarDeEsperar();
  if (!hayAlgoQueSePerderia()) {
    return;
  }
  borrarTodo(traducible('recorrido.borrado-en-otra-pestana'));
}

/**
 * @param {string} codigo
 */
async function abrirResultadoRecibido(codigo) {
  const signal = senalDeCancelacion();
  const modulo = await cargarPaso4();
  if (signal.aborted) {
    return;
  }
  if (modulo) {
    await modulo.abrirResultadoRecibido(codigo, { alBorrar: borrarTodo, signal });
  } else {
    avisarPaso4QueFalta();
  }
}

function alCambiarElFragmento() {
  const codigo = tomarCodigoDelFragmento();
  if (typeof codigo !== 'string') {
    return;
  }
  if (hayAlgoQueSePerderia()) {
    decirFaro(traducible('recorrido.pasar.en-curso'), { tipo: 'nota' });
  } else {
    void abrirResultadoRecibido(codigo);
  }
}

/**
 * @param {string | null} codigoDeOtroDispositivo
 */
function iniciarRecorrido(codigoDeOtroDispositivo) {
  avisoDeBorrado = crearAviso({ nombre: traducible('recorrido.borrado-aviso'), botones: [], duracionMs: 5_000 });
  avisoDeBorrado.elemento.classList.add('rc-aviso-de-borrado');
  window.addEventListener('beforeunload', avisarAlSalir);
  abrirFueraSinPerderLaConversacion(hayAlgoQueSePerderia);
  window.addEventListener('hashchange', alCambiarElFragmento);
  document.addEventListener('click', volver);
  document.addEventListener('click', pedirNuevaConversacion);
  prepararDialogoNueva();
  escucharBorrado(alBorrarEnOtraPestana);
  seguirAlturaVisible();
  llevarLaOpcionEnfocadaALaVista();
  iniciarGuia();
  iniciarCompositor();
  iniciarAyudas();
  iniciarPasoOcupacion();
  iniciarPasoTareas();
  porId('form-tareas').addEventListener('submit', verMiInforme);
  iniciarIdiomaDeLosDatos();
  empezarConversacion();
  if (typeof codigoDeOtroDispositivo === 'string') {
    void abrirResultadoRecibido(codigoDeOtroDispositivo);
  }
  if (document.readyState === 'complete') {
    traerLoQueFalta();
  } else {
    window.addEventListener('load', traerLoQueFalta, { once: true });
  }
}

if (hayDiccionario(idiomaActual())) {
  iniciarRecorrido(codigoRecibido);
} else {
  porId('rc-sin-textos').append(porId('rc-sin-textos-aviso', HTMLTemplateElement).content.cloneNode(true));
}
