import { escribir } from '../idioma.js';
import { idiomaActual, traducible } from '../textos.js';
import { decirFaro, decirPersona, llevarALaVista, ofrecerSugerencias } from './conversacion.js';
import { estado } from './estado.js';
import { inicioDeAgendaVigente, leerAgenda } from './formacion/agenda.js';
import { camposPreferencias } from './formacion/campos-preferencias.js';
import { seleccionarEnElDispositivo } from './formacion/cliente.js';
import { confirmarSeleccion } from './formacion/confirmar-plan.js';
import { t } from './formacion/controles-preferencias.js';
import { formarPlan } from './formacion/crear-plan.js';
import { contarFalloDeFormacion } from './formacion/fallo.js';
import { preferenciasEnChat } from './formacion/preferencias-en-chat.js';
import { esEtapa, esModalidad } from './formacion/preferencias-plan.js';
import { avisoParaEleccion } from './plan-formacion/vista-horarios.js';
import { cerrarPropuesta, crearPropuestaDeBloque } from './propuesta-hoja.js';

/** @import { Parte } from '../textos.js' */
/** @import { Etapa, PreferenciasSeleccion, SeleccionFormacion } from '../../../src/seleccion-formacion/contrato.ts' */
/** @type {AbortController} */
let vida = new AbortController();
/** @type {HTMLFormElement | null} */
let formulario = null;
/** @type {HTMLElement | null} */
let propuesta = null;
/** @type {SeleccionFormacion | null} */
let seleccion = null;
/** @type {'ia'|'digital'} */
let bloqueEnChat = 'ia';
/** @type {string|null} */
let cursoIA = null;
/** @type {PreferenciasSeleccion} */
let preferencias = iniciales();
let tarea = '';
/** @type {import('./formacion/agenda.js').Agenda | null} */
let disponibilidad = null;
/** @type {Etapa | null} */
let nivelDigital = null;
let numeroFormulario = 0;
let esperando = false;
/** @type {(cursos: number | null) => void} */
let alAcabar = () => {};
/** @type {(signal:AbortSignal)=>Promise<import('./plan-formacion/contrato.js').AcreditacionPlan[]>} */
let obtenerAcreditaciones = async () => [];
/** @returns {PreferenciasSeleccion} */
function iniciales() {
  return {
    etapa: 'inicial',
    idiomas: [idiomaActual()],
    modalidad: 'cualquiera',
    aceptaRegistro: null,
    requisitosConfirmados: [],
    excluidos: [],
  };
}
/** @typedef {ReturnType<typeof camposPreferencias>} Campos */
/** @param {Campos} campos @param {HTMLElement} aviso @param {HTMLButtonElement} enviar @param {() => void} alValidar */
function enviarPreferencias(campos, aviso, enviar, alValidar) {
  const { idiomas, etapa, digital, modalidad, requisitos, tareas, agenda } = campos;
  if (esperando) {
    return;
  }
  const lenguas = idiomas.filter((i) => i.input.checked).map((i) => i.valor);
  if (lenguas.length === 0) {
    escribir(aviso, t('idioma.falta'));
    idiomas[0]?.input.focus();
    return;
  }
  if (!esEtapa(etapa.valor) || !esEtapa(digital.valor) || !esModalidad(modalidad.valor)) {
    escribir(aviso, t('agenda.falta-preferencias'));
    return;
  }
  nivelDigital = digital.valor;
  const agendaNueva = leerAgenda(agenda);
  if (!agendaNueva) {
    escribir(aviso, t('agenda.falta'));
    return;
  }
  if (!inicioDeAgendaVigente(agendaNueva, new Date().toISOString())) {
    escribir(aviso, t('agenda.fecha-pasada'));
    return;
  }
  disponibilidad = agendaNueva;
  preferencias = {
    etapa: etapa.valor,
    idiomas: lenguas,
    modalidad: modalidad.valor,
    aceptaRegistro: null,
    desde: agendaNueva.inicio,
    requisitosConfirmados: requisitos.filter((r) => r.input.checked).map((r) => r.id),
    excluidos: preferencias.excluidos,
  };
  tarea = tareas.valor;
  alValidar();
  void pedir(enviar, aviso);
}
function retirarPropuesta() {
  if (propuesta) {
    cerrarPropuesta(propuesta);
    propuesta.remove();
  }
  propuesta = null;
}
function revisar() {
  retirarPropuesta();
  bloqueEnChat = 'ia';
  cursoIA = null;
  formulario?.remove();
  numeroFormulario++;
  const campos = camposPreferencias(numeroFormulario, {
    preferencias,
    nivelDigital,
    tarea,
    disponibilidad,
    seleccion,
    signal: vida.signal,
  });
  formulario = preferenciasEnChat(
    campos,
    (aviso, boton, alValidar) => enviarPreferencias(campos, aviso, boton, alValidar),
    vida.signal,
  );
}
/** @param {string} curso */
const eleccionEnChat = (curso) => traducible('formacion.chat.elegido', { curso });
/** @param {SeleccionFormacion} respuesta @param {Parte[]} [partes] */
function mostrarPorTurnos(respuesta, partes = [t(`chat.presentar-${bloqueEnChat}`)]) {
  retirarPropuesta();
  propuesta = crearPropuestaDeBloque(respuesta, bloqueEnChat, {
    anterior: bloqueEnChat === 'digital' ? cursoIA : null,
    elegida: bloqueEnChat === 'ia' ? cursoIA : null,
    alVolver: () => {
      if (bloqueEnChat === 'ia') {
        revisar();
        return;
      }
      bloqueEnChat = 'ia';
      mostrarPorTurnos(respuesta, [t('chat.volver-ia')]);
    },
    alElegir: (id) => {
      if (bloqueEnChat === 'digital') {
        void confirmar(cursoIA || null, id);
        return;
      }
      cursoIA = id;
      bloqueEnChat = 'digital';
      const titulo = respuesta.opciones.ia.find(({ oferta }) => oferta.unidad.id === id)?.oferta.titulo_programa;
      decirPersona(titulo ?? t('chat.omitir-ia'));
      mostrarPorTurnos(respuesta, [...(titulo ? [eleccionEnChat(titulo)] : []), t('chat.presentar-digital')]);
    },
    avisoHorarios: avisoParaEleccion(respuesta, (ia, digital) => planDe(respuesta, ia, digital)),
  });
  const mensaje = decirFaro(partes, { desplazar: false });
  mensaje.after(propuesta);
  mensaje.tabIndex = -1;
  mensaje.focus({ preventScroll: true });
  llevarALaVista(mensaje, 'start');
  ofrecerSugerencias([]);
}
/** @param {SeleccionFormacion} respuesta */
function mostrar(respuesta) {
  seleccion = respuesta;
  formulario?.remove();
  formulario = null;
  if (cursoIA && !respuesta.opciones.ia.some(({ oferta }) => oferta.unidad.id === cursoIA)) {
    bloqueEnChat = 'ia';
    cursoIA = null;
  }
  mostrarPorTurnos(respuesta);
}
/** @param {unknown} error @param {HTMLElement | null} aviso */
function informarFalloDePreparacion(error, aviso) {
  console.warn('Faro: no se ha podido preparar la formación local.', error);
  contarFalloDeFormacion(error, aviso);
  ofrecerSugerencias([
    { texto: t('revisar'), accion: revisar },
    { texto: t('solo-informe'), accion: () => alAcabar(null) },
  ]);
}
/** @param {HTMLButtonElement | null} [boton] @param {HTMLElement | null} [aviso] */
async function pedir(boton = null, aviso = null) {
  if (esperando) {
    return;
  }
  esperando = true;
  const signal = vida.signal;
  if (boton) {
    boton.disabled = true;
  }
  if (propuesta) {
    cerrarPropuesta(propuesta);
  }
  if (aviso) {
    escribir(aviso, t('preparando'));
  }
  try {
    const respuesta = await seleccionarEnElDispositivo(preferencias, signal);
    if (!signal.aborted) {
      mostrar(respuesta);
    }
  } catch (error) {
    if (signal.aborted) {
      return;
    }
    informarFalloDePreparacion(error, aviso);
  } finally {
    if (signal === vida.signal) {
      esperando = false;
    }
    if (boton) {
      boton.disabled = false;
    }
  }
}
/** @param {SeleccionFormacion} actual @param {import('../../../src/seleccion-formacion/contrato.ts').OpcionPlan|null} ia @param {import('../../../src/seleccion-formacion/contrato.ts').OpcionPlan|null} digital */
function planDe(actual, ia, digital) {
  return formarPlan({ actual, ia, digital, preferencias, nivelDigital, disponibilidad, tarea });
}
/**
 * @param {SeleccionFormacion} actual
 * @param {import('../../../src/seleccion-formacion/contrato.ts').OpcionPlan|null} ia
 * @param {import('../../../src/seleccion-formacion/contrato.ts').OpcionPlan|null} digital
 * @param {import('./plan-formacion/contrato.js').AcreditacionPlan | null} acreditacion
 */
function guardarPlan(actual, ia, digital, acreditacion) {
  const plan = planDe(actual, ia, digital);
  plan.acreditacion = acreditacion;
  estado.hojaDeRuta = {
    seleccion: actual,
    plan,
    preferencias,
    objetivo: plan.objetivo,
    idioma: idiomaActual(),
    fecha: actual.calculado_el,
  };
  retirarPropuesta();
  const titulo = digital?.oferta.titulo_programa;
  decirPersona(titulo ?? t('chat.omitir-digital'));
  decirFaro([...(titulo ? [eleccionEnChat(titulo)] : []), t('confirmada')]);
  alAcabar(plan.elecciones.length);
}
/** @param {string|null} idIA @param {string|null} idDigital */
async function confirmar(idIA, idDigital) {
  if (!seleccion || !disponibilidad || esperando) {
    return;
  }
  esperando = true;
  const signal = vida.signal;
  try {
    const vista = propuesta;
    const ocupacion = estado.ocupacion;
    const idioma = idiomaActual();
    const resultado = await confirmarSeleccion({
      inicial: seleccion,
      preferencias,
      disponibilidad,
      ia: idIA,
      digital: idDigital,
      idioma,
      signal,
      vigente: () =>
        !signal.aborted && propuesta === vista && estado.ocupacion === ocupacion && idiomaActual() === idioma,
      obtener: obtenerAcreditaciones,
      cerrar: () => {
        if (vista) {
          cerrarPropuesta(vista);
        }
      },
      fechaPasada: () => {
        decirFaro(t('agenda.fecha-pasada'), { tipo: 'error' });
        revisar();
      },
      actualizada: (actual) => {
        decirFaro(t('actualizada'));
        mostrar(actual);
      },
    });
    if (resultado) {
      guardarPlan(resultado.final, resultado.elecciones.ia, resultado.elecciones.digital, resultado.acreditacion);
    }
  } catch (error) {
    if (!signal.aborted) {
      console.warn('Faro: no se ha podido confirmar la formación local.', error);
      contarFalloDeFormacion(error, null);
    }
  } finally {
    if (signal === vida.signal) {
      esperando = false;
    }
  }
}
/** @param {{ dicho: Parte, alAcabar: (cursos: number | null) => void, obtenerAcreditaciones?: (signal:AbortSignal)=>Promise<import('./plan-formacion/contrato.js').AcreditacionPlan[]> }} opciones */
export function empezarHojaDeRuta({ dicho, alAcabar: terminar, obtenerAcreditaciones: obtener = async () => [] }) {
  olvidarHojaDeRuta();
  alAcabar = terminar;
  obtenerAcreditaciones = obtener;
  decirPersona(dicho);
  decirFaro(t('introduccion'));
  revisar();
}
export function olvidarHojaDeRuta() {
  vida.abort();
  vida = new AbortController();
  esperando = false;
  formulario?.remove();
  formulario = null;
  retirarPropuesta();
  bloqueEnChat = 'ia';
  cursoIA = null;
  seleccion = null;
  preferencias = iniciales();
  tarea = '';
  disponibilidad = null;
  nivelDigital = null;
  estado.hojaDeRuta = null;
}
