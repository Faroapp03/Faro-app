import { htmlDeConfianza } from '../confianza.js';
import { crear, porId } from '../dom.js';
import { alCambiarIdioma, escribir } from '../idioma.js';
import { prepararInforme, retirarInforme } from '../informe.js';
import { ofrecerPasar, resultadoDelRecorrido, retirarPasar } from '../otro-dispositivo/dialogo.js';
import { CodigoNoValido, codificar, enlaceConCodigo } from '../otro-dispositivo/formato.js';
import { PREFIJO_HOJA } from '../otro-dispositivo/formato-hoja.js';
import { informeDelCodigo } from '../otro-dispositivo/recibir.js';
import { CAMPO_FIRMAS_NO_VALIDAS, CAMPO_TAREAS_NO_ADMITIDAS } from '../protocolo-web.js';
import { idiomaActual, traducible } from '../textos.js';
import { tituloDoble } from '../titulo-breve.js';
import { avisosDeModeracion, ErrorFaro, esCancelacion } from './api/errores.js';
import { senalDeCancelacion } from './api/transporte.js';
import { informeEnHtml } from './api.js';
import {
  crearCarpeta,
  crearFraseDelAgente,
  crearPensamiento,
  crearTarjetaDeLaHoja,
  crearTarjetaDelAgente,
  marcarAgente,
  olvidarAgentes,
} from './carpeta.js';
import { mostrarCompositor } from './compositor.js';
import {
  AVISO_DE_AYUDA,
  actualizarEspera,
  avisoYaDicho,
  decirAvisos,
  decirFaro,
  decirPersona,
  empezarAPensar,
  llevarALaVista,
  mostrarEspera,
  ofrecerSugerencias,
  quitarEspera,
} from './conversacion.js';
import { datoEn, datoOficial } from './datos-traducidos.js';
import { abrirHojaRecibida, pintarDocumentoDeLaHoja } from './documento-hoja.js';
import { hojasDelInforme, mostrarDocumentoDelInforme } from './documento-informe.js';
import { prepararEntregaFinal } from './entrega-final.js';
import { explicacionesDeLasSinEstimacion, numerosEnLaLista } from './explicaciones-sin-estimacion.js';
import { colocarVueltaADocumentos, ordenarAccionesDelInforme } from './panel-documento.js';

export { explicacionesDeLasSinEstimacion } from './explicaciones-sin-estimacion.js';

import { anotarFallo, estado, ocupacionElegida, olvidarEstimacion } from './estado.js';
import { ORIGENES } from './flujo-ocupacion.js';
import { fechaLocalDeHoy } from './formato.js';
import { marcarPasoEnLaGuia } from './guia.js';
import { empezarHojaDeRuta } from './hoja-de-ruta.js';
import { irA, PASO_INFORME, PASO_TAREAS } from './navegacion.js';
import { avisarDelFallo, enEspera, enfocar, enfocarAlMostrar, hayPeticionEnCurso } from './pagina.js';
import { marcarConfirmadas, pintarTareas } from './paso-tareas.js';
import {
  obtenerAcreditaciones,
  olvidarAcreditacion,
  registrarAcreditacion,
} from './plan-formacion/registro-acreditacion.js';
import { salidasTrasElFallo } from './reparar.js';
import { tareasListas } from './revision.js';
import { hechoSinAporteInferido, idiomaDeLasRespuestas } from './traduccion-api.js';

/** @import { Idioma, Parte } from '../textos.js' */
/** @import { Sugerencia } from './conversacion.js' */
/** @import { Tarea } from './estado.js' */
/** @import { Aviso, EntradaDelInforme } from './traduccion-api.js' */
/** @import { TareaEntrada } from '../../../src/dominio/tipos-entrada.ts' */

const PRIMER_FALLO_DEL_MOTOR = 500;
const AVISO_DE_DATOS = 'datos-personales';
const PREPARANDO = traducible('recorrido.espera.informe');
const SOLO_OFICIALES = traducible('recorrido.informe.solo-oficiales');
const REINTENTAR = traducible('recorrido.reintentar');
const PREPARANDO_LA_ENTREGA = traducible('recorrido.agente.entregando');
const VOLVER_A_LAS_TAREAS = Object.freeze({
  texto: traducible('recorrido.informe.volver-tareas'),
  volver: PASO_TAREAS,
});

/**
 * @type {Idioma | null}
 */
let idiomaDelInforme = null;

/**
 * @typedef {{ html: string, avisos: Aviso[], informe?: unknown }} InformeDelMotor
 */

/**
 * @param {Aviso[]} delInforme
 * @param {Idioma} idioma
 */
function decirLosAvisos(delInforme, idioma) {
  decirAvisos(
    delInforme.filter((aviso) => !(aviso.tipo === AVISO_DE_DATOS && avisoYaDicho(AVISO_DE_DATOS))),
    idioma,
  );
}

/**
 * @param {Parte} parte
 */
function avanzar(parte) {
  if (!informeEnCurso) {
    actualizarEspera(parte);
  }
}

/**
 * @param {Tarea} tarea
 * @returns {string}
 */
function textoParaEstimar(tarea) {
  return tarea.texto.trim();
}

/**
 * @param {Tarea[]} tareas
 */
function anotarTareasSinNota(tareas) {
  const motivo = estado.grupos.principal?.sinReferencias ? 'sinReferencias' : 'sinEstimacionAcreditada';
  for (const tarea of tareas) {
    anotarFallo(tarea, textoParaEstimar(tarea), motivo);
  }
}

/**
 * @param {Tarea} tarea
 * @returns {boolean}
 */
function pendiente(tarea) {
  return !tarea.oficial && tarea.estimadaPara !== textoParaEstimar(tarea);
}

/**
 * @param {Tarea} tarea
 * @returns {boolean}
 */
function sinEstimacion(tarea) {
  return !tarea.oficial && !tarea.estimacion && tarea.sinEstimacion?.para === textoParaEstimar(tarea);
}

/**
 * @returns {Tarea[]}
 */
export function pendientesDeEstimar() {
  return estado.tareas.filter(pendiente);
}

/**
 * @returns {Tarea[]}
 */
export function tareasSinEstimacion() {
  return estado.tareas.filter(sinEstimacion);
}

/**
 * @param {Tarea} tarea
 * @returns {string}
 */
function idEnElInforme(tarea) {
  return `t${tarea.id}`;
}

/**
 * @param {Tarea} tarea
 * @param {Idioma} idioma
 * @returns {TareaEntrada}
 */
function tareaParaElInforme(tarea, idioma) {
  const { tiempo } = tarea;
  if (!tiempo) {
    throw new Error(`La tarea ${tarea.id} va al informe sin su tiempo`);
  }
  const texto = tarea.marcada ? datoEn(tarea.texto, idioma) : tarea.texto;
  const base = { id: idEnElInforme(tarea), texto: texto.trim(), tiempo };
  if (tarea.oficial) {
    return { ...base, referencia: { tareaOit: tarea.oficial, relacion: 'propia' } };
  }
  if (tarea.estimacion) {
    return { ...base, estimacion: tarea.estimacion };
  }
  return base;
}

/**
 * @param {Idioma} idioma
 * @returns {EntradaDelInforme}
 */
function entradaDelInforme(idioma) {
  const tareas = estado.tareas.map((tarea) => tareaParaElInforme(tarea, idioma));
  const ocupacion = ocupacionElegida();
  const sinIa = hechoSinAporteInferido(ocupacion, estado.tareas);
  return { ocupacion, fecha: fechaLocalDeHoy(), tareas, ...(sinIa ? { sinIa } : {}) };
}

/**
 * @param {unknown} error
 * @param {string} campo
 * @returns {Tarea[]}
 */
function tareasDelError(error, campo) {
  const ids = error instanceof ErrorFaro ? error.datos[campo] : null;
  if (!Array.isArray(ids)) {
    return [];
  }
  return estado.tareas.filter((tarea) => ids.includes(idEnElInforme(tarea)));
}

/**
 * @param {unknown} error
 * @returns {Tarea[]}
 */
function tareasConFirmaNoValida(error) {
  return tareasDelError(error, CAMPO_FIRMAS_NO_VALIDAS);
}

/**
 * @param {unknown} error
 * @returns {Tarea[]}
 */
export function tareasNoAdmitidas(error) {
  return tareasDelError(error, CAMPO_TAREAS_NO_ADMITIDAS);
}

/**
 * @param {Idioma} idioma
 * @returns {ReturnType<typeof informeEnHtml>}
 */
function pedirElHtml(idioma) {
  return informeEnHtml(entradaDelInforme(idioma), idioma);
}

/**
 * @param {Idioma} idioma
 * @returns {Promise<InformeDelMotor>}
 */
async function pedirElHtmlRenovandoFirmas(idioma) {
  try {
    return await pedirElHtml(idioma);
  } catch (error) {
    const caducadas = tareasConFirmaNoValida(error);
    if (!caducadas.length) {
      throw error;
    }
    for (const tarea of caducadas) {
      olvidarEstimacion(tarea);
    }
    anotarTareasSinNota(caducadas);
    avanzar(PREPARANDO);
    return pedirElHtml(idioma);
  }
}

/**
 * @param {Idioma} idioma
 * @param {() => Tarea[]} porEstimar
 * @returns {Promise<InformeDelMotor>}
 */
export async function htmlDelInforme(idioma, porEstimar) {
  anotarTareasSinNota(porEstimar());
  avanzar(PREPARANDO);
  return pedirElHtmlRenovandoFirmas(idioma);
}

function marcarIdiomaDelInforme() {
  porId('nota-idioma-informe').hidden = !idiomaDelInforme || idiomaDelInforme === idiomaActual();
}

/**
 * @param {HTMLElement} contenedor
 * @param {{ html: string, idioma: Idioma }} informe
 * @param {() => void} alBorrar
 */
function pintarInformeDelMotor(contenedor, { html, idioma }, alBorrar) {
  const volver = contenedor.querySelector('#volver-documentos');
  if (volver) {
    porId('paso-4').prepend(volver);
  }
  contenedor.innerHTML = htmlDeConfianza(html);
  contenedor.lang = idioma;
  idiomaDelInforme = idioma;
  marcarIdiomaDelInforme();
  prepararInforme(contenedor, { alBorrar });
  ordenarAccionesDelInforme(contenedor);
  if (volver) {
    colocarVueltaADocumentos('informe');
  }
}

/**
 * @returns {void}
 */
export function olvidarInforme() {
  olvidarAcreditacion();
  retirarInforme();
  document.getElementById('hoja-de-ruta')?.replaceChildren();
  const vista = document.getElementById('paso-4');
  if (vista) {
    delete vista.dataset.vista;
  }
  idiomaDelInforme = null;
  marcarIdiomaDelInforme();
  retirarPasar();
}

function vestirElInforme() {
  for (const hoja of document.querySelectorAll('link[data-hoja-informe]')) {
    if (hoja instanceof HTMLLinkElement) {
      hoja.media = 'all';
    }
  }
}

/**
 * @param {Tarea[]} tareas
 * @param {() => void} volverAPedirlo
 */
function contarNoAdmitidas(tareas, volverAPedirlo) {
  const una = tareas.length === 1;
  const clave = una ? 'recorrido.informe.no-admitida' : 'recorrido.informe.no-admitidas';
  decirFaro(traducible(clave, { numeros: numerosEnLaLista(tareas) }));
  const quitar = traducible(una ? 'recorrido.informe.quitar-una' : 'recorrido.informe.quitar-varias');
  const quitarYPedir = () => {
    decirPersona(quitar);
    estado.tareas = estado.tareas.filter((tarea) => !tareas.includes(tarea));
    pintarTareas();
    volverAPedirlo();
  };
  enfocar(ofrecerSugerencias([{ texto: quitar, accion: quitarYPedir }, VOLVER_A_LAS_TAREAS]));
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function esFalloDelMotor(error) {
  return error instanceof ErrorFaro && typeof error.codigo === 'number' && error.codigo >= PRIMER_FALLO_DEL_MOTOR;
}

/**
 * @param {unknown} error
 * @param {() => void} volverAPedirlo
 * @param {() => void} alBorrar
 */
function contarFallo(error, volverAPedirlo, alBorrar) {
  const noAdmitidas = tareasNoAdmitidas(error);
  if (noAdmitidas.length) {
    contarNoAdmitidas(noAdmitidas, volverAPedirlo);
  } else if (avisosDeModeracion(error).some((aviso) => aviso.tipo === AVISO_DE_AYUDA)) {
    ofrecerSugerencias([VOLVER_A_LAS_TAREAS]);
  } else if (esFalloDelMotor(error)) {
    decirFaro(traducible('recorrido.informe.fallo-al-prepararlo'));
    ofrecerSugerencias([
      { texto: REINTENTAR, accion: volverAPedirlo },
      { texto: SOLO_OFICIALES, accion: () => void informeSoloConLasOficiales(alBorrar) },
    ]);
  } else {
    avisarDelFallo(error);
    ofrecerSugerencias(salidasTrasElFallo(error, [{ texto: REINTENTAR, accion: volverAPedirlo }]));
  }
}

/**
 * @param {() => void} alBorrar
 */
async function informeSoloConLasOficiales(alBorrar) {
  const signal = senalDeCancelacion();
  const idioma = idiomaDeLasRespuestas();
  /** @param {unknown} error */
  const fallar = (error) => {
    marcarAgente('fallo');
    avisarDelFallo(error);
    ofrecerSugerencias(
      salidasTrasElFallo(error, [{ texto: REINTENTAR, accion: () => void informeSoloConLasOficiales(alBorrar) }]),
    );
  };
  const preparado = await enEspera({
    boton: null,
    aviso: PREPARANDO,
    trabajo: async () => {
      const resultado = resultadoDeEsteRecorrido(idioma);
      return {
        resultado,
        informe: await informeDelCodigo(codificar(resultado), { signal, relojDelDispositivo: true }),
      };
    },
    alFallar: fallar,
  });
  if (signal.aborted || !preparado) {
    return;
  }
  const { resultado, informe } = preparado;
  try {
    pintarInformeDelMotor(porId('informe'), { html: informe.html, idioma }, alBorrar);
  } catch (error) {
    fallar(error);
    return;
  }
  ofrecerPasar(resultado);
  marcarAgente('hecho', hojasDelInforme());
  informeEnMarcha = Promise.resolve(true);
  const clave = resultado.sinViajar
    ? 'recorrido.informe.hecho-sin-las-tuyas'
    : 'recorrido.informe.hecho-solo-oficiales';
  decirFaro(traducible(clave), { tipo: 'nota' });
  await entregar(cursosDeLaEntrega, alBorrar);
}

/**
 * @type {Promise<boolean> | null}
 */
let informeEnMarcha = null;
/** @type {unknown} */
let falloDelInforme;
let informeEnCurso = false;
/** @type {number | null} */
let cursosDeLaEntrega = null;
let esperandoEntrega = false;

/**
 * @param {() => void} alBorrar
 */
function contarFalloDelAgente(alBorrar) {
  if (esperandoEntrega) {
    return;
  }
  const boton = escribir(crear('button', { type: 'button', className: 'rc-boton-secundario' }), REINTENTAR);
  boton.addEventListener('click', () => {
    if (informeEnCurso) {
      return;
    }
    boton.disabled = true;
    void encargarInforme(alBorrar);
  });
  decirFaro([traducible('recorrido.agente.fallo-nota'), boton], { tipo: 'error' });
}

/**
 * @param {() => void} alBorrar
 * @param {() => Tarea[]} [porEstimar]
 * @returns {Promise<boolean>}
 */
async function informeDelAgente(alBorrar, porEstimar = pendientesDeEstimar) {
  const signal = senalDeCancelacion();
  vestirElInforme();
  const idioma = idiomaDeLasRespuestas();
  const ocupacion = estado.ocupacion;
  olvidarAcreditacion();
  informeEnCurso = true;
  marcarAgente('trabajando');
  try {
    const informe = await htmlDelInforme(idioma, porEstimar);
    if (signal.aborted) {
      return false;
    }
    pintarInformeDelMotor(porId('informe'), { html: informe.html, idioma }, alBorrar);
    registrarAcreditacion(informe.informe, ocupacion, idioma);
    ofrecerPasarElRecorrido(idioma);
    decirLosAvisos(informe.avisos, idioma);
    marcarConfirmadas(true);
    falloDelInforme = undefined;
    marcarAgente('hecho', hojasDelInforme());
    return true;
  } catch (error) {
    if (signal.aborted || esCancelacion(error)) {
      return false;
    }
    if (!(error instanceof ErrorFaro)) {
      console.error(error);
    }
    falloDelInforme = error;
    marcarConfirmadas(false);
    decirLosAvisos(avisosDeModeracion(error), idioma);
    marcarAgente('fallo');
    contarFalloDelAgente(alBorrar);
    return false;
  } finally {
    informeEnCurso = false;
  }
}

function decirQueSePreparaElInforme() {
  decirFaro([crearFraseDelAgente(), crearTarjetaDelAgente()]);
}

/**
 * @param {() => void} alBorrar
 * @param {() => Tarea[]} [porEstimar]
 * @returns {Promise<boolean>}
 */
function encargarInforme(alBorrar, porEstimar) {
  informeEnMarcha = informeDelAgente(alBorrar, porEstimar);
  return informeEnMarcha;
}

/**
 * @param {boolean} yaEstabaListo
 */
function pasosDeLaEntrega(yaEstabaListo) {
  return [{ texto: yaEstabaListo ? traducible('recorrido.agente.ya-estaba-listo') : PREPARANDO_LA_ENTREGA }];
}

/**
 * @param {number | null} cursos
 * @param {() => void} alBorrar
 */
async function entregar(cursos, alBorrar) {
  const signal = senalDeCancelacion();
  cursosDeLaEntrega = cursos;
  esperandoEntrega = true;
  const yaEstabaListo = !informeEnCurso;
  /** @type {HTMLElement | null} */
  let empezado = null;
  if (informeEnCurso) {
    mostrarEspera(traducible('recorrido.espera.terminando-informe'));
    empezado = empezarAPensar(PREPARANDO_LA_ENTREGA);
  }
  const listo = await (informeEnMarcha ?? Promise.resolve(false));
  esperandoEntrega = false;
  if (signal.aborted) {
    return;
  }
  quitarEspera();
  if (!listo) {
    const volverAPedirlo = () => void encargarYEntregar(alBorrar, pendientesDeEstimar);
    contarFallo(falloDelInforme, volverAPedirlo, alBorrar);
    return;
  }
  decirFaro(crearPensamiento(pasosDeLaEntrega(yaEstabaListo), { empezado }));
  const ocupacion = estado.ocupacion ? datoOficial(ocupacionElegida().titulo, tituloDoble) : null;
  const alPrepararHoja = () => abrirLaHoja(alBorrar, traducible('recorrido.hoja.preparar'));
  const hojaLista = cursos !== null && documentoDeLaHojaListo();
  const carpeta = crearCarpeta({ ocupacion, cursos, hojaLista, alPrepararHoja });
  const aqui = cursos === null ? 'recorrido.carpeta.aqui-informe' : 'recorrido.carpeta.aqui-dos';
  const mensaje = decirFaro([traducible(aqui), carpeta]);
  const sinEstimar = tareasSinEstimacion();
  for (const parte of explicacionesDeLasSinEstimacion(sinEstimar)) {
    decirFaro(parte, { tipo: 'nota' });
  }
  /** @type {Sugerencia[]} */
  const reintentoDeLaHoja = [];
  if (cursos !== null && !hojaLista) {
    decirFaro(traducible('recorrido.hoja-doc.fallo'), { tipo: 'error' });
    reintentoDeLaHoja.push({ texto: REINTENTAR, accion: () => reintentarLaHoja(ocupacion, cursos) });
  } else if (cursos !== null) {
    decirFaro(traducible('recorrido.carpeta.justo-arriba'));
  }
  ofrecerSugerencias([...reintentoDeLaHoja, VOLVER_A_LAS_TAREAS]);
  llevarALaVista(mensaje, 'start');
  prepararEntregaFinal({ mensaje, carpeta, signal, cursos, hojaLista, sinEstimar });
  enfocarAlMostrar(/** @type {HTMLAnchorElement | null} */ (carpeta.querySelector('a.rc-boton-principal')));
}

/**
 * @returns {boolean}
 */
function documentoDeLaHojaListo() {
  try {
    pintarDocumentoDeLaHoja();
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

/**
 * @param {Parte | null} ocupacion
 * @param {number} cursos
 */
function reintentarLaHoja(ocupacion, cursos) {
  decirPersona(REINTENTAR);
  if (!documentoDeLaHojaListo()) {
    decirFaro(traducible('recorrido.hoja-doc.fallo'), { tipo: 'error' });
    ofrecerSugerencias([{ texto: REINTENTAR, accion: () => reintentarLaHoja(ocupacion, cursos) }, VOLVER_A_LAS_TAREAS]);
    return;
  }
  const mensaje = decirFaro([traducible('recorrido.hoja-doc.lista'), crearTarjetaDeLaHoja(cursos, true)]);
  ofrecerSugerencias([VOLVER_A_LAS_TAREAS]);
  llevarALaVista(mensaje, 'start');
}

/**
 * @param {() => void} alBorrar
 * @param {() => Tarea[]} porEstimar
 */
async function encargarYEntregar(alBorrar, porEstimar) {
  if (informeEnCurso) {
    return;
  }
  olvidarAgentes();
  decirQueSePreparaElInforme();
  esperandoEntrega = true;
  void encargarInforme(alBorrar, porEstimar);
  await entregar(cursosDeLaEntrega, alBorrar);
}

/**
 * @param {() => void} alBorrar
 * @param {Parte} dicho
 */
function abrirLaHoja(alBorrar, dicho) {
  empezarHojaDeRuta({
    dicho,
    alAcabar: (cursos) => void entregar(cursos, alBorrar),
    obtenerAcreditaciones: (signal) => obtenerAcreditaciones(informeEnMarcha, signal),
  });
}

/**
 * @param {Idioma} idioma
 */
function ofrecerPasarElRecorrido(idioma) {
  ofrecerPasar(resultadoDeEsteRecorrido(idioma));
}

/**
 * @param {Idioma} idioma
 */
function resultadoDeEsteRecorrido(idioma) {
  const ocupacion = ocupacionElegida();
  const { tareas } = estado;
  const sinIa = hechoSinAporteInferido(ocupacion, tareas);
  const propuestoPorIa = ocupacion.origen === ORIGENES.IA;
  const { isco08, esco, isco08Secundario } = ocupacion;
  const opciones = { idioma, fecha: fechaLocalDeHoy(), sinIa, propuestoPorIa };
  return resultadoDelRecorrido({ isco08, esco, isco08Secundario }, tareas, opciones);
}

/**
 * @param {string} codigo
 * @param {{ alBorrar: () => void, signal?: AbortSignal }} opciones
 * @returns {Promise<void>}
 */
export async function abrirResultadoRecibido(codigo, { alBorrar, signal = senalDeCancelacion() }) {
  vestirElInforme();
  return codigo.startsWith(PREFIJO_HOJA)
    ? abrirHojaRecibida(codigo, signal)
    : abrirInformeRecibido(codigo, alBorrar, signal);
}

/** @param {string} codigo @param {() => void} alBorrar @param {AbortSignal} signal */
async function abrirInformeRecibido(codigo, alBorrar, signal) {
  try {
    const { html, resultado } = await informeDelCodigo(codigo, { signal });
    if (signal.aborted) {
      return;
    }
    document.body.dataset.conversacion = 'empezada';
    alCambiarIdioma(marcarIdiomaDelInforme);
    pintarInformeDelMotor(porId('informe'), { html, idioma: resultado.idioma }, alBorrar);
    irA(PASO_INFORME);
    const mensaje = decirFaro(traducible('recorrido.pasar.recibido'));
    mostrarDocumentoDelInforme(mensaje, null);
    if (resultado.sinViajar) {
      decirFaro(traducible('recorrido.pasar.sin-viajar'), { tipo: 'nota' });
    }
    ofrecerPasar(resultado);
    llevarALaVista(mensaje, 'start');
  } catch (error) {
    if (signal.aborted || esCancelacion(error)) {
      return;
    }
    if (error instanceof ErrorFaro) {
      avisarDelFallo(error);
      enfocar(ofrecerSugerencias(salidasTrasElFallo(error, [], { recargar: () => recargarConElResultado(codigo) })));
      return;
    }
    if (!(error instanceof CodigoNoValido)) {
      console.error(error);
    }
    const clave = error instanceof CodigoNoValido ? 'recorrido.pasar.no-valido' : 'recorrido.pasar.fallo';
    decirFaro(traducible(clave), { tipo: 'nota' });
  }
}

/**
 * @param {string} codigo
 */
function recargarConElResultado(codigo) {
  history.replaceState(history.state, '', enlaceConCodigo(location.href, codigo));
  location.reload();
}

/**
 * @param {SubmitEvent} evento
 * @param {{ alBorrar: () => void }} opciones
 * @returns {Promise<void>}
 */
export async function verMiInforme(evento, { alBorrar }) {
  evento.preventDefault();
  if (hayPeticionEnCurso() || informeEnCurso || !tareasListas()) {
    return;
  }
  alCambiarIdioma(marcarIdiomaDelInforme);
  decirPersona(traducible('recorrido.informe.pedir'));
  marcarConfirmadas(true);
  const tarjeta = document.getElementById('tarjeta-tareas');
  if (tarjeta) {
    tarjeta.hidden = true;
  }
  mostrarCompositor(false);
  olvidarAgentes();
  cursosDeLaEntrega = null;
  esperandoEntrega = false;
  decirFaro(
    crearPensamiento([
      { texto: traducible('recorrido.agente.encargando') },
      { texto: traducible('recorrido.agente.paralelo') },
    ]),
  );
  decirQueSePreparaElInforme();
  document.body.dataset.informe = 'oculto';
  marcarPasoEnLaGuia({ paso: PASO_INFORME, nombre: traducible('recorrido.paso.4.nombre'), total: PASO_INFORME });
  const enMarcha = encargarInforme(alBorrar);
  decirFaro(traducible('recorrido.agente.avanzamos'));
  const primera = ofrecerSugerencias([
    {
      texto: traducible('recorrido.agente.si'),
      accion: () => abrirLaHoja(alBorrar, traducible('recorrido.agente.si')),
    },
    {
      texto: traducible('recorrido.agente.solo-informe'),
      clase: 'rc-sugerencia-secundaria',
      accion: () => {
        decirPersona(traducible('recorrido.agente.solo-informe'));
        void entregar(null, alBorrar);
      },
    },
  ]);
  enfocarAlMostrar(primera);
  await enMarcha;
}
