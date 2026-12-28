import { porId } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { MAX_TAREAS_INFORME } from '../protocolo-web.js';
import { traducible } from '../textos.js';
import { tituloDoble } from '../titulo-breve.js';
import { mostrarCompositor } from './compositor.js';
import {
  crearPensamientoEnCurso,
  decirAvisos,
  decirFaro,
  empezarAPensar,
  hayAvisoDeAyuda,
  llevarALaVista,
} from './conversacion.js';
import { datoOficial } from './datos-traducidos.js';
import { estado, MIN_LETRAS_TAREA, nuevaTarea, ocupacionElegida, oficialesDe, oficialesDeLosGrupos } from './estado.js';
import { crearFilaDeTarea, MAX_LETRAS_TAREA, nombreEnCastellano } from './fila-tarea.js';
import { contarLetras, formatearNumero } from './formato.js';
import { completarDatosEnIdioma } from './idioma-de-los-datos.js';
import { crearListaOficial, idDeCasilla } from './lista-oficial.js';
import { irA, PASO_TAREAS } from './navegacion.js';
import {
  anunciar,
  avisarDelFallo,
  enEspera,
  enfocar,
  hayPeticionEnCurso,
  mostrarError,
  pintarAvisos,
} from './pagina.js';
import { tareasDeLoQueEscribe } from './tareas-libres.js';
import { IDIOMA_DEL_MOTOR } from './traduccion-api.js';

/** @import { Parte, Traducible } from '../textos.js' */
/** @import { Tarea, TareaOficialDelGrupo } from './estado.js' */
/** @import { GruposCargados } from './grupos-elegidos.js' */
/** @import { FichaDeGrupo, TareaOficial } from './traduccion-api.js' */

const TAREAS_SUFICIENTES = 3;
const MAXIMO_EN_LETRA = 2;
const LEYENDO = traducible('recorrido.espera.leyendo-tareas');

/** @param {number} numero @returns {Traducible} */
function cuantasTareas(numero) {
  return numero <= MAXIMO_EN_LETRA
    ? traducible(`recorrido.tareas.cuantas.${numero}`)
    : traducible('recorrido.tareas.cuantas', { numero: formatearNumero(numero) });
}
function tareasLibres() {
  return estado.tareas.filter((tarea) => !tarea.marcada);
}
function hayTareasOficiales() {
  return oficialesDeLosGrupos().length > 0;
}
/**
 * @param {FichaDeGrupo} grupo
 */
function valoresDeTitulo(grupo) {
  return { titulo: datoOficial(grupo.titulo) };
}
function valoresDeTituloDeLaOcupacion() {
  return { titulo: datoOficial(ocupacionElegida().titulo, tituloDoble) };
}

/**
 * @param {TareaOficial} tareaOficial
 * @returns {string}
 */
function textoDeTareaOficial(tareaOficial) {
  return nombreEnCastellano(tareaOficial) ?? tareaOficial.texto_en;
}

function avisoDeOcupacion() {
  const libres = tareasLibres();
  const algunaCoincide = estado.tareas.some((tarea) => tarea.marcada || tarea.propuesta || tarea.oficial);
  if (!hayTareasOficiales() || !libres.length || algunaCoincide) {
    return [];
  }
  const texto = traducible('recorrido.tareas.aviso-ocupacion', valoresDeTituloDeLaOcupacion());
  return [{ tipo: 'ocupacion', texto }];
}

function avisoDePocasTareas() {
  if (!estado.tareas.length || estado.tareas.length >= TAREAS_SUFICIENTES) {
    return [];
  }
  const texto = traducible('recorrido.tareas.limitado', { cuantas: cuantasTareas(estado.tareas.length) });
  return [{ tipo: 'pocas', texto }];
}

/** @returns {boolean} */
function hayHuecoParaOtraTarea() {
  return estado.tareas.length < MAX_TAREAS_INFORME;
}

function avisoLimiteDeTareas() {
  return traducible('recorrido.tareas.maximo', { numero: formatearNumero(MAX_TAREAS_INFORME) });
}

/** @returns {Traducible} */
function loQueFalta() {
  const { tareas } = estado;
  if (!tareas.length) {
    return traducible('recorrido.tareas.falta.una-tarea');
  }
  const sinTiempo = tareas.filter((tarea) => !tarea.tiempo).length;
  if (sinTiempo) {
    return sinTiempo === 1
      ? traducible('recorrido.tareas.falta.tiempo-una')
      : traducible('recorrido.tareas.falta.tiempo', { numero: formatearNumero(sinTiempo) });
  }
  return tareas.length === 1
    ? traducible('recorrido.tareas.falta.lista-una')
    : traducible('recorrido.tareas.falta.listas', { numero: formatearNumero(tareas.length) });
}

function pintarLoQueFalta() {
  const falta = document.getElementById('falta-tareas');
  if (falta) {
    escribir(falta, loQueFalta());
  }
}

/**
 * @param {boolean} confirmadas
 * @returns {void}
 */
export function marcarConfirmadas(confirmadas) {
  const boton = document.getElementById('confirmar-tareas');
  const marca = document.getElementById('confirmar-marca');
  const rotulo = document.getElementById('confirmar-rotulo');
  if (!(boton && marca && rotulo)) {
    return;
  }
  boton.toggleAttribute('data-confirmado', confirmadas);
  marca.hidden = !confirmadas;
  escribir(rotulo, traducible(confirmadas ? 'recorrido.tareas.confirmado' : 'recorrido.tareas.confirmar'));
}

/**
 * @param {TareaOficialDelGrupo} tareaOficial
 * @param {boolean} marcada
 */
function marcarOficial(tareaOficial, marcada) {
  const llena = marcada && !hayHuecoParaOtraTarea();
  if (llena && !hayPeticionEnCurso()) {
    mostrarError(avisoLimiteDeTareas());
  }
  const puede = !hayPeticionEnCurso() && !llena;
  if (puede && marcada) {
    const tarea = nuevaTarea(textoDeTareaOficial(tareaOficial), tareaOficial.id);
    tarea.marcada = true;
    estado.tareas.push(tarea);
  } else if (puede) {
    estado.tareas = estado.tareas.filter((tarea) => !(tarea.marcada && tarea.oficial === tareaOficial.id));
  }
  pintarTareas();
  enfocar(document.getElementById(idDeCasilla(tareaOficial)));
  if (puede) {
    anunciar(traducible(marcada ? 'recorrido.tareas.marcada' : 'recorrido.tareas.desmarcada'));
  }
}

/**
 * @template Valor
 * @param {Tarea[]} tareas
 * @param {(tarea: Tarea) => Valor} valorDe
 * @returns {Map<string, Valor>}
 */
function porTareaOficial(tareas, valorDe) {
  /** @type {Map<string, Valor>} */
  const porId = new Map();
  for (const tarea of tareas) {
    if (tarea.oficial) {
      porId.set(tarea.oficial, valorDe(tarea));
    }
  }
  return porId;
}

function pintarBloquesOficiales() {
  const { principal, secundario } = estado.grupos;
  const comunes = {
    marcadas: porTareaOficial(
      estado.tareas.filter((tarea) => tarea.marcada),
      (tarea) => tarea,
    ),
    usadas: porTareaOficial(tareasLibres(), (tarea) => tarea.texto),
    conGrupo: Boolean(secundario?.tareas.length),
    alMarcar: marcarOficial,
  };
  const bloques = [];
  if (principal?.tareas.length) {
    const leyenda = traducible('recorrido.tareas.oficiales-de', valoresDeTitulo(principal));
    bloques.push(crearListaOficial({ titulo: leyenda, tareas: oficialesDe(principal), ...comunes }));
  }
  if (secundario?.tareas.length) {
    const leyenda = traducible('recorrido.tareas.tambien-hago');
    bloques.push(
      crearListaOficial({ titulo: leyenda, tituloVisible: true, tareas: oficialesDe(secundario), ...comunes }),
    );
  }
  porId('bloques-oficiales').replaceChildren(...bloques);
}

/**
 * @param {Tarea} tarea
 * @param {number} orden
 */
function quitarTarea(tarea, orden) {
  estado.tareas = estado.tareas.filter((otra) => otra !== tarea);
  pintarTareas();
  anunciar(traducible('recorrido.tareas.quitada', { numero: formatearNumero(orden) }));
  const posicion = Math.min(orden, tareasLibres().length);
  /** @type {HTMLInputElement | null} */
  const siguiente = document.querySelector(`#lista-tareas li:nth-child(${posicion}) input[type="text"]`);
  if (siguiente) {
    enfocar(siguiente);
  } else {
    enfocar(porId('boton-anadir').hidden ? campoDeTareaNueva() : porId('boton-anadir'));
  }
}

function pintarTareasLibres() {
  const filas = tareasLibres().map((tarea, i) =>
    crearFilaDeTarea(tarea, i + 1, {
      alQuitar: () => quitarTarea(tarea, i + 1),
      alSoltarReferencia: pintarBloquesOficiales,
    }),
  );
  porId('lista-tareas').replaceChildren(...filas);
}

/**
 * @returns {void}
 */
export function pintarTareas() {
  const ocupacion = estado.ocupacion?.esco ? valoresDeTituloDeLaOcupacion().titulo : '';
  escribir(porId('ocupacion-elegida'), ocupacion);
  const avisos = [...avisoDeOcupacion(), ...avisoDePocasTareas()];
  pintarAvisos(porId('avisos-tareas'), avisos);
  porId('revisar-ocupacion').hidden = !avisos.some((aviso) => aviso.tipo === 'ocupacion');
  pintarBloquesOficiales();
  pintarTareasLibres();
  pintarLoQueFalta();
}

/**
 * @param {Tarea} tarea
 */
function enfocarTiempoDe(tarea) {
  const radio = document.querySelector(`[data-tarea="${CSS.escape(String(tarea.id))}"] input[type='radio']`);
  enfocar(radio instanceof HTMLElement ? radio : null);
}

function campoDeTareaNueva() {
  return porId('texto-tarea-nueva', HTMLInputElement);
}

/** @param {Parte} mensaje */
function estadoDeTareaNueva(mensaje) {
  escribir(porId('estado-tarea-nueva'), mensaje);
}

/** @param {boolean} abierto */
function mostrarEditor(abierto) {
  porId('form-tarea-nueva').hidden = !abierto;
  porId('boton-anadir').hidden = abierto;
}

export function pedirTareaNueva() {
  if (hayPeticionEnCurso()) {
    return;
  }
  mostrarEditor(true);
  enfocar(campoDeTareaNueva());
}

function limpiarEditor() {
  estado.textoSinLeer = null;
  const campo = campoDeTareaNueva();
  campo.value = '';
  campo.removeAttribute('aria-invalid');
  estadoDeTareaNueva('');
  mostrarEditor(false);
}

function prepararEditor() {
  mostrarCompositor(false);
  const campo = campoDeTareaNueva();
  campo.readOnly = false;
  campo.value = estado.textoSinLeer ?? '';
  campo.removeAttribute('aria-invalid');
  estadoDeTareaNueva('');
  mostrarEditor(Boolean(campo.value) || !hayTareasOficiales());
}

/**
 * @param {SubmitEvent} evento
 */
async function anadirTareasLibres(evento) {
  evento.preventDefault();
  if (hayPeticionEnCurso()) {
    return;
  }
  const campo = campoDeTareaNueva();
  const texto = campo.value.trim();
  if (contarLetras(texto) < MIN_LETRAS_TAREA) {
    campo.setAttribute('aria-invalid', 'true');
    estadoDeTareaNueva(traducible('recorrido.tareas.mas-detalle'));
    enfocar(campo);
    return;
  }
  if (!hayHuecoParaOtraTarea()) {
    estadoDeTareaNueva(avisoLimiteDeTareas());
    return;
  }
  campo.readOnly = true;
  estado.textoSinLeer = texto;
  estadoDeTareaNueva(LEYENDO);
  const resultado = await enEspera({
    boton: porId('guardar-tarea-nueva'),
    trabajo: () => tareasDeLoQueEscribe(texto, MAX_TAREAS_INFORME - estado.tareas.length),
    alFallar: (error) => avisarDelFallo(error, estadoDeTareaNueva),
  });
  if (!hayPeticionEnCurso()) {
    campo.readOnly = false;
  }
  if (!resultado) {
    return;
  }
  const primera = resultado.tareas[0];
  if (hayAvisoDeAyuda(resultado.avisos) || primera === undefined) {
    limpiarEditor();
    decirAvisos(resultado.avisos, IDIOMA_DEL_MOTOR);
    return;
  }
  estado.tareas.push(...resultado.tareas);
  pintarTareas();
  limpiarEditor();
  decirAvisos(resultado.avisos, IDIOMA_DEL_MOTOR, { desplazar: false });
  anunciar(traducible('recorrido.tareas.anadida', { tareas: `«${primera.texto}»` }));
  enfocarTiempoDe(primera);
}

function apuntadas() {
  return tareasLibres().length ? [traducible('recorrido.tareas.apuntado')] : [];
}

/**
 * @param {GruposCargados['retiradas']} retiradas
 */
function retiradasAlCambiar({ cuantas, de }) {
  if (!cuantas) {
    return [];
  }
  const valores = { numero: formatearNumero(cuantas), titulo: datoOficial(de, tituloDoble) };
  return [traducible(cuantas === 1 ? 'recorrido.tareas.retirada' : 'recorrido.tareas.retiradas', valores)];
}

/**
 * @param {GruposCargados['retiradas']} retiradas
 * @returns {Parte[]}
 */
function presentacion(retiradas) {
  const { principal, secundario } = estado.grupos;
  if (!principal) {
    throw new Error('Las tareas se presentan sin la ficha del grupo principal');
  }
  const partes = retiradasAlCambiar(retiradas);
  if (!principal.tareas.length) {
    const estimacion = traducible('recorrido.tareas.no-estimara');
    partes.push(traducible('recorrido.tareas.sin-oficiales', valoresDeTitulo(principal)));
    return [...partes, traducible('recorrido.tareas.cuentame', { estimacion })];
  }
  partes.push(traducible('recorrido.tareas.estas-son', valoresDeTitulo(principal)));
  if (secundario?.tareas.length) {
    partes.push(traducible('recorrido.tareas.debajo', valoresDeTitulo(secundario)));
  }
  return [...partes, traducible('recorrido.tareas.elegir-y-anadir'), ...apuntadas()];
}

const BUSCAR_LAS_TAREAS = traducible('recorrido.pensamiento.paso.tareas-buscar');

/**
 * @returns {Parte[]}
 */
function pasosDeLasTareas() {
  /** @type {Parte[]} */
  const pasos = [BUSCAR_LAS_TAREAS];
  if (estado.grupos.secundario?.tareas.length) {
    pasos.push(traducible('recorrido.pensamiento.paso.tareas-cercana'));
  }
  const oficiales = oficialesDeLosGrupos().length;
  if (oficiales) {
    pasos.push(traducible('recorrido.pensamiento.paso.tareas-reunir', { numero: formatearNumero(oficiales) }));
  }
  return pasos;
}

/**
 * @param {HTMLElement} mensaje
 */
function presentarTarjeta(mensaje) {
  if (document.activeElement?.closest('#tarjeta-tareas')) {
    return;
  }
  llevarALaVista(mensaje, 'start');
  const pendiente = estado.tareas.find((tarea) => !tarea.tiempo);
  if (pendiente) {
    return enfocarTiempoDe(pendiente);
  }
  /** @type {HTMLInputElement | null} */
  const primeraCasilla = porId('bloques-oficiales').querySelector('input[type="checkbox"]:not(:disabled)');
  if (primeraCasilla) {
    return enfocar(primeraCasilla);
  }
  enfocar(porId('boton-anadir').hidden ? campoDeTareaNueva() : porId('boton-anadir'));
}

/**
 * @returns {HTMLElement}
 */
export function empezarConLasTareas() {
  return empezarAPensar(BUSCAR_LAS_TAREAS);
}

/**
 * @param {GruposCargados} cargados
 * @param {{ empezado?: HTMLElement | null }} [opciones]
 * @returns {void}
 */
export function mostrarPasoTareas({ retiradas }, { empezado = null } = {}) {
  irA(PASO_TAREAS);
  marcarConfirmadas(false);
  prepararEditor();
  pintarTareas();
  /** @type {HTMLElement | null} */
  let mensaje = null;
  const pensamiento = crearPensamientoEnCurso(pasosDeLasTareas(), {
    alAparecer: () => mensaje && presentarTarjeta(mensaje),
    empezado,
  });
  mensaje = decirFaro([pensamiento, ...presentacion(retiradas)]);
  presentarTarjeta(mensaje);
  void completarDatosEnIdioma();
}

/**
 * @returns {void}
 */
export function volverATareas() {
  irA(PASO_TAREAS);
  marcarConfirmadas(false);
  prepararEditor();
  pintarTareas();
  presentarTarjeta(decirFaro(traducible('recorrido.tareas.aqui-tienes')));
}

/**
 * @returns {void}
 */
export function iniciarPasoTareas() {
  porId('boton-anadir').addEventListener('click', pedirTareaNueva);
  const campo = campoDeTareaNueva();
  campo.maxLength = MAX_LETRAS_TAREA;
  escribirAtributo(campo, 'placeholder', traducible('recorrido.compositor.tarea.marcador'));
  campo.addEventListener('input', () => {
    estado.textoSinLeer = campo.value || null;
    campo.removeAttribute('aria-invalid');
    estadoDeTareaNueva('');
  });
  porId('form-tarea-nueva').addEventListener('submit', anadirTareasLibres);
  porId('cancelar-tarea-nueva').addEventListener('click', () => {
    if (!hayPeticionEnCurso()) {
      limpiarEditor();
      enfocar(porId('boton-anadir'));
    }
  });
  porId('tarjeta-tareas').addEventListener('change', pintarLoQueFalta);
}
