import {
  consultarEncuestaAbierta,
  ENLACE_ENCUESTA_ABIERTA,
  enviarEncuestaAbierta,
  estadoEncuestaAbierta,
} from './encuesta-abierta.js';
import { FORMATO, normalizarCodigo } from './encuesta-codigo.js';
import { tomarCodigo } from './encuesta-fragmento.js';
import { olvidarInvitacion } from './invitacion.js';
import './sitio.js';
import { crear, porId } from './dom.js';
import { escribir } from './idioma.js';
import { prepararEnvioEncuesta } from './salir-portal.js';
import { traducible } from './textos.js';

const RUTA = '/encuesta/responder';
const RUTA_ABIERTA = '/encuesta/responder-abierta';
const PUNTO_DE_ESCALA = /^[1-5]$/;
const SUMADA = 200;
const SOLICITUD_INCORRECTA = 400;
const CODIGO_QUE_NO_SIRVE = 409;
const DEMASIADOS_ENVIOS = 429;
const NO_DISPONIBLE = 503;
const OCULTA = 403;

const portada = porId('encuesta-portada');
const pasoCodigo = porId('encuesta-paso-codigo');
const formularioCodigo = porId('encuesta-formulario-codigo', HTMLFormElement);
const campo = porId('encuesta-codigo', HTMLInputElement);
const empezar = porId('encuesta-empezar', HTMLButtonElement);
const participante = porId('encuesta-participante', HTMLFormElement);
const profesional = porId('encuesta-profesional', HTMLFormElement);
const progreso = porId('encuesta-progreso');
const bloques = porId('encuesta-bloques');
const contador = porId('encuesta-contador');
const bloqueActual = porId('encuesta-bloque-actual');
const estado = porId('encuesta-estado');
const salir = porId('encuesta-salir');
const gracias = porId('encuesta-gracias');
const recibido = tomarCodigo();
const abierta = new URLSearchParams(location.search).get('modo') === 'abierta';

let codigo = /** @type {string | null} */ (null);
let formulario = participante;
let actual = 0;

/** @param {string | null} clave @param {boolean} [enfocar] */
function avisar(clave, enfocar = false) {
  if (clave === null) {
    estado.replaceChildren();
    return;
  }
  escribir(estado, traducible(`encuesta.estado.${clave}`));
  if (enfocar) {
    estado.focus();
  }
}

/** @param {HTMLFormElement} f @returns {HTMLFieldSetElement[]} */
function preguntasDe(f) {
  return [...f.querySelectorAll('fieldset[data-pregunta]')].filter((p) => p instanceof HTMLFieldSetElement);
}
/** @param {HTMLFieldSetElement} pregunta @returns {string | null} */
function elegido(pregunta) {
  const marcada = pregunta.querySelector('input:checked');
  return marcada instanceof HTMLInputElement ? marcada.value : null;
}
/**
 * @param {HTMLFieldSetElement} pregunta
 * @returns {boolean}
 */
function seHace(pregunta) {
  const condicion = pregunta.dataset.si;
  if (!condicion) {
    return true;
  }
  const [nombre = '', valores = ''] = condicion.split(':');
  const previa = formulario.querySelector(`fieldset[data-pregunta="${nombre}"]`);
  if (!(previa instanceof HTMLFieldSetElement) || !seHace(previa)) {
    return false;
  }
  const valor = elegido(previa);
  return valor !== null && valores.split(' ').includes(valor);
}
/** @returns {HTMLFieldSetElement[]} */
function preguntasQueSeHacen() {
  return preguntasDe(formulario).filter(seHace);
}
function olvidarLasQueNoSeHacen() {
  for (const pregunta of preguntasDe(formulario)) {
    if (!seHace(pregunta)) {
      for (const entrada of pregunta.querySelectorAll('input:checked')) {
        if (entrada instanceof HTMLInputElement) {
          entrada.checked = false;
        }
      }
    }
  }
}

function pintarProgreso() {
  const lista = preguntasQueSeHacen();
  const nombres = [...new Set(preguntasDe(formulario).map((p) => p.dataset.bloque ?? ''))];
  const visible = lista[actual];
  bloques.replaceChildren(
    ...nombres.map((nombre) => {
      const delBloque = lista.filter((p) => p.dataset.bloque === nombre);
      const hechas = delBloque.filter((p) => lista.indexOf(p) < actual).length;
      const pista = crear('progress', {
        className: 'encuesta-bloque-pista',
        max: delBloque.length || 1,
        value: hechas,
      });
      pista.setAttribute('aria-hidden', 'true');
      const elemento = crear(
        'li',
        { className: 'encuesta-bloque' },
        pista,
        escribir(crear('span', { className: 'encuesta-bloque-nombre' }), traducible(`encuesta.bloque.${nombre}`)),
      );
      if (delBloque.length === 0) {
        elemento.classList.add('encuesta-bloque--sin-preguntas');
        elemento.append(
          escribir(crear('span', { className: 'solo-lectores' }), traducible('encuesta.progreso.no-aplica')),
        );
      }
      if (visible?.dataset.bloque === nombre) {
        elemento.classList.add('encuesta-bloque--actual');
        elemento.setAttribute('aria-current', 'step');
      }
      return elemento;
    }),
  );
  escribir(contador, traducible('encuesta.progreso.pregunta', { actual: actual + 1, total: lista.length }));
}

function pintarBotones() {
  const lista = preguntasQueSeHacen();
  const ultima = actual === lista.length - 1;
  const pregunta = lista[actual];
  const siguiente = formulario.querySelector('.encuesta-siguiente');
  if (siguiente instanceof HTMLButtonElement) {
    siguiente.disabled = pregunta === undefined || elegido(pregunta) === null;
    siguiente.querySelector('.encuesta-siguiente-texto')?.toggleAttribute('hidden', ultima);
    siguiente.querySelector('.encuesta-enviar-texto')?.toggleAttribute('hidden', !ultima);
  }
}

/** @param {number} posicion */
function ir(posicion) {
  const lista = preguntasQueSeHacen();
  actual = Math.max(0, Math.min(posicion, lista.length - 1));
  const pregunta = lista[actual];
  for (const otra of preguntasDe(formulario)) {
    otra.hidden = otra !== pregunta;
  }
  portada.hidden = true;
  formulario.hidden = false;
  progreso.hidden = false;
  bloqueActual.hidden = false;
  escribir(bloqueActual, traducible(`encuesta.bloque.${pregunta?.dataset.bloque ?? ''}`));
  avisar(null);
  pintarProgreso();
  pintarBotones();
  window.scrollTo({ top: 0 });
  pregunta?.querySelector('legend')?.focus({ preventScroll: true });
}

function volverAPortada() {
  formulario.hidden = true;
  progreso.hidden = true;
  bloqueActual.hidden = true;
  portada.hidden = false;
  avisar(null);
  empezar.focus();
}

/** @param {string|null} valido */
function prepararTipo(valido) {
  codigo = valido;
  const esProfesional = valido?.startsWith('PROF') === true;
  formulario = esProfesional ? profesional : participante;
  const clave = esProfesional ? 'encuesta.titulo-profesional' : 'encuesta.titulo-principal';
  const titulo = porId('encuesta-titulo');
  titulo.dataset.texto = clave;
  escribir(titulo, traducible(clave));
  /** @type {ReadonlyArray<[string, boolean]>} */
  const partes = [
    ['encuesta-entrada-participante', false],
    ['encuesta-entrada-profesional', true],
    ['encuesta-dato-participante', false],
    ['encuesta-dato-profesional', true],
  ];
  for (const [id, deProfesional] of partes) {
    porId(id).hidden = deProfesional !== esProfesional;
  }
  pasoCodigo.hidden = true;
  empezar.hidden = false;
}

/**
 * @returns {{ respuestas: Record<string, string | number> } | { falta: number }}
 */
function leerRespuestas() {
  /** @type {Record<string, string | number>} */
  const respuestas = {};
  for (const [posicion, pregunta] of preguntasQueSeHacen().entries()) {
    const valor = elegido(pregunta);
    if (valor === null) {
      return { falta: posicion };
    }
    respuestas[pregunta.dataset.pregunta ?? ''] = PUNTO_DE_ESCALA.test(valor) ? Number(valor) : valor;
  }
  return { respuestas };
}

/** @param {number} estadoHttp @returns {string} */
function motivoDe(estadoHttp) {
  switch (estadoHttp) {
    case CODIGO_QUE_NO_SIRVE:
      return 'codigo-no-valido';
    case SOLICITUD_INCORRECTA:
      return 'faltan';
    case DEMASIADOS_ENVIOS:
      return 'muchos';
    case NO_DISPONIBLE:
      return 'no-disponible';
    default:
      return 'sin-conexion';
  }
}

/** @param {boolean} ocupado */
function ocupar(ocupado) {
  for (const boton of formulario.querySelectorAll('button')) {
    if (boton instanceof HTMLButtonElement) {
      boton.disabled = ocupado;
    }
  }
  if (!ocupado) {
    pintarBotones();
  }
}

function agradecer() {
  portada.hidden = true;
  formulario.hidden = true;
  progreso.hidden = true;
  bloqueActual.hidden = true;
  salir.hidden = true;
  avisar(null);
  gracias.hidden = false;
  window.scrollTo({ top: 0 });
  porId('t-encuesta-gracias').focus({ preventScroll: true });
}

/** @param {Record<string, string | number>} respuestas */
async function solicitarEnvio(respuestas) {
  try {
    const cuerpo = JSON.stringify(abierta ? { respuestas } : { codigo, respuestas });
    /** @param {Record<string, string>} permiso */
    const remitir = (permiso) =>
      fetch(abierta ? RUTA_ABIERTA : RUTA, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...permiso },
        body: cuerpo,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      });
    const permiso = await prepararEnvioEncuesta();
    const respuesta = await remitir(permiso);
    const cabecera = 'x-faro-encuesta';
    if (respuesta.status === OCULTA && respuesta.headers.get(cabecera) === 'renovar') {
      const nuevo = await prepararEnvioEncuesta(true);
      if (nuevo[cabecera] && nuevo[cabecera] !== permiso[cabecera]) {
        return (await remitir(nuevo)).status;
      }
    }
    return respuesta.status;
  } catch {
    return 0;
  }
}

/** @param {Record<string, string | number>} respuestas */
async function enviar(respuestas) {
  if (abierta && !navigator.onLine) {
    avisar('sin-conexion', true);
    return;
  }
  ocupar(true);
  avisar('enviando');
  if (abierta) {
    await enviarAbierta(respuestas);
    return;
  }
  const estadoHttp = await solicitarEnvio(respuestas);
  ocupar(false);
  if (estadoHttp === SUMADA) {
    if (codigo !== null) {
      olvidarInvitacion(codigo);
    }
    codigo = null;
    agradecer();
    return;
  }
  avisar(motivoDe(estadoHttp), true);
}
/** @param {Record<string, string | number>} respuestas */
async function enviarAbierta(respuestas) {
  const resultado = await enviarEncuestaAbierta(() => solicitarEnvio(respuestas));
  ocupar(false);
  if (resultado === SUMADA || resultado === 'enviada') {
    agradecer();
  } else if (typeof resultado === 'string') {
    formulario.querySelector('button[type="submit"]')?.setAttribute('disabled', '');
    avisar(resultado === 'pendiente' ? 'incierta-abierta' : 'almacenamiento-abierta', true);
  } else {
    avisar(resultado === OCULTA ? 'pausada-abierta' : motivoDe(resultado), true);
  }
}

/** @param {SubmitEvent} evento */
function alAvanzar(evento) {
  evento.preventDefault();
  const lista = preguntasQueSeHacen();
  const pregunta = lista[actual];
  if ((!abierta && codigo === null) || pregunta === undefined || elegido(pregunta) === null) {
    return;
  }
  if (actual < lista.length - 1) {
    ir(actual + 1);
    return;
  }
  const leidas = leerRespuestas();
  if ('falta' in leidas) {
    ir(leidas.falta);
    avisar('faltan');
    return;
  }
  void enviar(leidas.respuestas);
}

/** @param {Event} evento */
function alElegir(evento) {
  if (!(evento.target instanceof HTMLInputElement) || evento.target.type !== 'radio') {
    return;
  }
  olvidarLasQueNoSeHacen();
  avisar(null);
  pintarProgreso();
  pintarBotones();
}

/** @param {Event} evento */
function alVolver(evento) {
  if (!(evento.target instanceof Element) || !evento.target.closest('.encuesta-atras')) {
    return;
  }
  if (actual === 0) {
    volverAPortada();
  } else {
    ir(actual - 1);
  }
}

formularioCodigo.addEventListener('submit', (evento) => {
  evento.preventDefault();
  const canonico = normalizarCodigo(campo.value);
  campo.value = canonico;
  if (!FORMATO.test(canonico)) {
    avisar('codigo-formato', true);
    return;
  }
  prepararTipo(canonico);
  ir(0);
});
empezar.addEventListener('click', () => ir(0));
porId('encuesta-volver').addEventListener('click', () => location.assign(ENLACE_ENCUESTA_ABIERTA));
for (const f of [participante, profesional]) {
  f.addEventListener('change', alElegir);
  f.addEventListener('submit', alAvanzar);
  f.addEventListener('click', alVolver);
}

const canonico = recibido === null ? null : normalizarCodigo(recibido);
if (abierta) {
  prepararTipo(null);
  empezar.hidden = true;
  porId('encuesta-enlace-codigo').hidden = false;
  const disponibilidad = estadoEncuestaAbierta();
  if (disponibilidad === 'enviada') {
    agradecer();
  } else if (disponibilidad !== 'disponible') {
    avisar(disponibilidad === 'pendiente' ? 'incierta-abierta' : 'almacenamiento-abierta');
  } else {
    void consultarEncuestaAbierta().then((disponible) => {
      empezar.hidden = !disponible;
      if (!disponible) {
        avisar('pausada-abierta');
      }
    });
  }
} else if (canonico !== null && FORMATO.test(canonico)) {
  prepararTipo(canonico);
} else {
  pasoCodigo.hidden = false;
  if (canonico !== null) {
    campo.value = canonico;
    avisar('codigo-formato');
  }
}
