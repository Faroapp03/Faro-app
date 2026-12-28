import { porId } from '../dom.js';
import { traducible } from '../textos.js';
import { tituloDoble } from '../titulo-breve.js';
import { senalDeCancelacion } from './api/transporte.js';
import { fichaDeGrupo, gruposHijos } from './api.js';
import { cambiarModo, enfocarCompositor, MAX_LETRAS_MENSAJE, mostrarCompositor } from './compositor.js';
import {
  decirAvisos,
  decirFaro,
  decirPersona,
  llevarALaVista,
  ofrecerEleccionDeOcupacion,
  ofrecerSugerencias,
} from './conversacion.js';
import { cuerpoLocal } from './cuerpo-local.js';
import { datoOficial } from './datos-traducidos.js';
import { estado } from './estado.js';
import * as flujoLocal from './flujo-local.js';
import { avanzar, estadoInicial, FASES, MOTIVOS_DE_FASE, SEPARADOR_DE_RESPUESTAS } from './flujo-ocupacion.js';
import { contarLetras } from './formato.js';
import { cargarGruposElegidos } from './grupos-elegidos.js';
import { completarDatosEnIdioma } from './idioma-de-los-datos.js';
import { mensajeDeFase } from './mensajes-ocupacion.js';
import { irA, PASO_OCUPACION, PASO_RELATO } from './navegacion.js';
import {
  clasificacionAclarar,
  clasificacionConfirmada,
  clasificacionSinGrupo,
  esAviso,
  grupoPorDescribir,
  pedirPasoLocal,
  pensamientoDeLaLista,
  preguntaEnElChat,
  respuestaDeCortesia,
} from './ocupacion-local.js';
import { avisarDelFallo, enEspera, enfocar, hayPeticionEnCurso, mostrarErrorDe } from './pagina.js';
import { empezarConLasTareas, mostrarPasoTareas } from './paso-tareas.js';
import { presentarPropuesta, retirarPropuesta } from './propuesta-en-conversacion.js';
import { contarFalloAlClasificar, salidasTrasElFallo } from './reparar.js';
import { saludar } from './saludo.js';
import { crearAccionesDeOcupacion, crearConfirmacion, ocupacionMarcada } from './tarjeta-confirmar.js';
import { crearExploracion } from './tarjeta-explorar.js';
import { idiomaDeLasRespuestas } from './traduccion-api.js';

/** @import { Parte, Traducible } from '../textos.js' */
/** @import { Evento, Fase, Grupo } from './flujo-ocupacion.js' */
/** @import { Aviso } from './traduccion-api.js' */
/** @import { Propuesta } from './ocupacion-local.js' */

const MIN_LETRAS_RESPUESTA = 2;
const PENSANDO = traducible('recorrido.pensamiento.pensando');
const BUSCANDO_GRUPO = traducible('recorrido.espera.buscando-grupo');
const BUSCANDO_CLASIFICACION = traducible('recorrido.espera.buscando-clasificacion');
const PREPARANDO_TAREAS = traducible('recorrido.espera.preparando-tareas');
const REINTENTAR = traducible('recorrido.reintentar');
const OTRA_COSA = traducible('recorrido.ocupacion.otra-cosa');
const NINGUNA_BUSCAR = traducible('recorrido.ocupacion.ninguna-buscar');
const CONTAR_CON_PALABRAS = traducible('recorrido.explorar.contar');
const BUSCAR_EN_LA_CLASIFICACION = traducible('recorrido.explorar.buscar');
const NO_TE_HE_ENTENDIDO = traducible('recorrido.local.aclarar.titulo');
const LO_CUENTO = traducible('recorrido.local.lo-cuento.boton');
const LO_TENGO_EN_CUENTA = traducible('recorrido.local.lo-cuento.anadido');
const SUGERENCIA_SECUNDARIA = 'rc-sugerencia-secundaria';
const SALIDA_LOCAL = Object.freeze({ texto: NINGUNA_BUSCAR, accion: buscarDesdeLocal, clase: SUGERENCIA_SECUNDARIA });
const ESCRIBIR_LOCAL = Object.freeze({
  texto: LO_CUENTO,
  accion: escribirLoMio,
  clase: SUGERENCIA_SECUNDARIA,
  conservar: true,
});
/**
 * @param {string} titulo
 * @returns {Traducible}
 */
function miOcupacion(titulo) {
  return traducible('recorrido.persona.mi-ocupacion', { titulo: datoOficial(titulo, tituloDoble) });
}
let flujo = estadoInicial();
let ultimaRespuesta = '';
let alContinuar = () => {};
let local = flujoLocal.estadoInicial();
let huellaLocal = '';
const vueltaDesdeElGrupo = /** @type {WeakMap<Grupo, () => void>} */ (new WeakMap());

function enPreguntasLocales() {
  return flujo.fase === FASES.CLASIFICANDO && local.respuestas.length > 0;
}

function formulario() {
  return porId('form-ocupacion');
}
function botonDeLaBarra() {
  return porId('compositor').querySelector('[type=submit]');
}

/**
 * @param {Evento} evento
 */
function cambiar(evento) {
  const siguiente = avanzar(flujo, evento);
  if (siguiente === flujo) {
    return false;
  }
  flujo = siguiente;
  return true;
}

function modoRespuesta({ bienvenida = false, relato = false } = {}) {
  const suma = flujo.fase === FASES.RESPONDIENDO;
  cambiarModo({
    etiqueta: traducible(bienvenida ? 'recorrido.saludo.pregunta' : 'recorrido.compositor.ocupacion.etiqueta'),
    marcador: traducible(relato ? 'recorrido.compositor.escribir' : 'recorrido.saludo.pregunta'),
    ...(relato && flujo.historial.length ? { volver: PASO_OCUPACION } : {}),
    limite: suma ? MAX_LETRAS_MENSAJE - flujo.texto.length - SEPARADOR_DE_RESPUESTAS.length : MAX_LETRAS_MENSAJE,
    alEnviar: responder,
  });
}

/**
 * @type {Readonly<Partial<Record<Fase, () => void | boolean | Promise<void | boolean>>>>}
 */
const PRESENTAR = Object.freeze({
  [FASES.ESPERANDO]: presentarEscritura,
  [FASES.RESPONDIENDO]: presentarEscritura,
  [FASES.CONFIRMANDO]: presentarConfirmacion,
  [FASES.EXPLORANDO]: presentarExploracion,
  [FASES.RELATANDO]: presentarEscritura,
  [FASES.ELEGIDA]: presentarEleccion,
});

function botonQuePide() {
  return document.activeElement?.closest('form') ? document.activeElement : botonDeLaBarra();
}

/**
 * @template Resultado
 * @param {() => Promise<Resultado>} trabajo
 * @param {Parte} aviso
 * @param {() => void} [reintentar]
 * @param {boolean} [conservar]
 */
function cargar(trabajo, aviso, reintentar = presentarFase, conservar = false) {
  return enEspera({
    boton: botonQuePide(),
    aviso,
    trabajo,
    conservarPensamiento: () => conservar,
    alFallar: (error) => {
      avisarDelFallo(error);
      enfocar(ofrecerSugerencias(salidasTrasElFallo(error, [{ texto: REINTENTAR, accion: reintentar }])));
    },
  });
}

/**
 * @param {Grupo} grupo
 * @param {() => void} [reintentar]
 * @param {boolean} [conservar]
 * @returns {Promise<Grupo | undefined>}
 */
async function completarGrupo(grupo, reintentar, conservar) {
  if (grupo.titulo && grupo.ocupaciones) {
    return grupo;
  }
  const ficha = await cargar(() => fichaDeGrupo(grupo.isco08), BUSCANDO_GRUPO, reintentar, conservar);
  if (!ficha) {
    return undefined;
  }
  const { titulo, ocupaciones, sinTareasOit, referenciasSubgrupo, sinReferencias } = ficha;
  const marcas = { sinTareasOit, referenciasSubgrupo, sinReferencias };
  return { ...grupo, titulo: grupo.titulo || titulo, ocupaciones, ...marcas };
}

/**
 * @param {{ nodos: HTMLElement[], alContinuar?: (() => void) | null }} tarjeta
 */
function mostrarTarjeta({ nodos, alContinuar: continuar = null }) {
  mostrarCompositor(false);
  alContinuar = continuar ?? (() => {});
  const volver = flujo.historial.length || enPreguntasLocales() ? PASO_OCUPACION : null;
  const acciones = crearAccionesDeOcupacion({ volver, continuar: Boolean(continuar) });
  formulario().replaceChildren(...nodos, acciones);
}

/**
 * @param {HTMLElement} foco
 * @param {Grupo} [grupo]
 */
function presentar(foco, grupo = flujo.grupo ?? undefined) {
  const desdePropuesta = flujo.motivo === MOTIVOS_DE_FASE.CLASIFICACION && grupo && vueltaDesdeElGrupo.has(grupo);
  const pensamiento = desdePropuesta ? [pensamientoDeLaLista(() => enfocar(foco))] : [];
  llevarALaVista(decirFaro([...pensamiento, ...mensajeDeFase(flujo, grupo)]), 'start');
  enfocar(foco);
}

/**
 * @param {Evento} evento
 * @param {Parte} dicho
 */
function accion(evento, dicho) {
  if (hayPeticionEnCurso() || !cambiar(evento)) {
    return;
  }
  decirPersona(dicho);
  void presentarFase();
}

/**
 * @param {Grupo} grupo
 */
function continuarConLaOcupacion(grupo) {
  const esco = ocupacionMarcada(formulario());
  if (!esco) {
    /** @type {HTMLInputElement | null} */
    const campo = formulario().querySelector('.rc-opcion:not([hidden]) input, #filtro-ocupaciones');
    mostrarErrorDe(campo, traducible('recorrido.ocupacion.elige-o-ninguna'));
    return enfocar(campo);
  }
  const titulo = grupo.ocupaciones?.find((ocupacion) => ocupacion.esco === esco)?.titulo ?? '';
  accion({ tipo: 'elegirOcupacion', esco }, miOcupacion(titulo));
}

/**
 * @param {Grupo} grupo
 * @returns {string | null}
 */
function elegidaAlVolver(grupo) {
  return flujo.motivo === MOTIVOS_DE_FASE.VOLVER && estado.ocupacion?.isco08 === grupo.isco08
    ? estado.ocupacion.esco
    : null;
}

async function presentarConfirmacion() {
  if (!flujo.grupo) {
    return;
  }
  const grupo = await completarGrupo(flujo.grupo);
  const secundario = flujo.secundario ? ((await completarGrupo(flujo.secundario)) ?? null) : null;
  if (!grupo || (flujo.secundario && !secundario)) {
    return;
  }
  irA(PASO_OCUPACION);
  modoRespuesta();
  const confirmacion = crearConfirmacion({
    grupo,
    secundario,
    elegida: elegidaAlVolver(grupo),
    alSoloGrupo: (dicho) => accion({ tipo: 'soloGrupo' }, dicho),
    alOtraCosa: () => accion({ tipo: 'otraCosa' }, OTRA_COSA),
  });
  const continuar = confirmacion.conOcupaciones ? () => continuarConLaOcupacion(grupo) : null;
  mostrarTarjeta({ nodos: confirmacion.nodos, alContinuar: continuar });
  presentar(confirmacion.foco, grupo);
}

/**
 * @returns {Promise<boolean>}
 */
async function presentarExploracion() {
  const hijos = await cargar(() => gruposHijos(flujo.padre), BUSCANDO_CLASIFICACION);
  if (!hijos) {
    return false;
  }
  irA(PASO_OCUPACION);
  modoRespuesta();
  const exploracion = crearExploracion({
    padre: flujo.padre,
    tituloPadre: flujo.tituloPadre,
    hijos,
    alAbrir: ({ codigo, titulo }) => accion({ tipo: 'abrirGrupo', codigo, titulo }, datoOficial(titulo)),
    alContar: () => accion({ tipo: 'contarConPalabras' }, CONTAR_CON_PALABRAS),
  });
  mostrarTarjeta({ nodos: exploracion.nodos });
  presentar(exploracion.foco);
  return true;
}

function presentarEscritura() {
  irA(PASO_RELATO);
  modoRespuesta({ relato: true });
  decirFaro(mensajeDeFase(flujo));
  enfocarCompositor();
}

async function presentarEleccion() {
  const { eleccion, palabra } = flujo;
  if (!eleccion) {
    return;
  }
  /** @type {HTMLElement | null} */
  let empezado = null;
  const cargados = await cargar(() => {
    empezado = empezarConLasTareas();
    return cargarGruposElegidos(eleccion, palabra);
  }, PREPARANDO_TAREAS);
  if (cargados) {
    mostrarPasoTareas(cargados, { empezado });
  }
}

/**
 * @returns {Promise<boolean>}
 */
async function presentarFase() {
  const presentada = await PRESENTAR[flujo.fase]?.();
  void completarDatosEnIdioma();
  return presentada !== false;
}

/** @returns {void} */
function explorarLaClasificacion() {
  accion({ tipo: 'explorar' }, BUSCAR_EN_LA_CLASIFICACION);
}

/**
 * @param {Aviso[]} avisos
 */
function contarParada(avisos) {
  decirAvisos(avisos, idiomaDeLasRespuestas());
  ofrecerSugerencias([{ texto: BUSCAR_EN_LA_CLASIFICACION, accion: explorarLaClasificacion }]);
  enfocarCompositor();
}

/**
 * @param {string} texto
 */
async function responder(texto) {
  decirPersona(texto);
  if (contarLetras(texto) < MIN_LETRAS_RESPUESTA) {
    decirFaro(traducible('recorrido.ocupacion.cuentame-mas'));
    return enfocarCompositor();
  }
  ultimaRespuesta = texto;
  if (flujo.fase === FASES.CLASIFICANDO) {
    const antes = huellaLocal;
    local = flujoLocal.anadirTexto(local, texto);
    decirFaro(LO_TENGO_EN_CUENTA);
    await pasoLocal(antes);
    return;
  }
  if (cambiar({ tipo: 'responder', texto })) {
    await conversarEnLocal();
  }
}

function conversarEnLocal() {
  huellaLocal = '';
  local =
    flujo.desde?.fase === FASES.RESPONDIENDO
      ? flujoLocal.aclarar(local, ultimaRespuesta)
      : flujoLocal.empezar(local, flujo.texto);
  return pasoLocal();
}

/**
 * @param {string} [antes]
 * @param {() => void} [volverAPropuesta]
 */
async function pasoLocal(antes, volverAPropuesta) {
  retirarPropuesta();
  const enviado = flujo;
  const localEnviado = local;
  const boton = botonQuePide();
  const seVeiaLaBarra = !porId('compositor').hidden;
  mostrarCompositor(false);
  /** @type {unknown[]} */
  const fallos = [];
  const respuesta = await enEspera({
    boton,
    aviso: PENSANDO,
    conservarPensamiento: ({ paso: valor }) => {
      const paso = /** @type {PasoDelMotor & { esco?: string }} */ (valor);
      return (
        ['pregunta', 'propuesta'].includes(paso?.tipo) ||
        Boolean(volverAPropuesta && paso?.tipo === 'decidida' && !paso.esco)
      );
    },
    trabajo: () =>
      pedirPasoLocal(cuerpoLocal(local, idiomaDeLasRespuestas()), {
        senal: senalDeCancelacion(),
      }),
    alFallar: (error) => {
      fallos.push(error);
    },
  });
  if (flujo !== enviado || local !== localEnviado) {
    return;
  }
  if (!respuesta) {
    cambiar({ tipo: 'fallo' });
    mostrarCompositor(seVeiaLaBarra);
    const faseTrasFallo = flujo;
    if (fallos.length) {
      contarFalloAlClasificar(fallos[0], explorarLaClasificacion, () => {
        if (flujo === faseTrasFallo && local === localEnviado && !hayPeticionEnCurso()) {
          flujo = enviado;
          void pasoLocal(antes, volverAPropuesta);
        }
      });
    }
    return;
  }
  seguirConElMotor(/** @type {RespuestaDelMotor} */ (/** @type {unknown} */ (respuesta)), antes, volverAPropuesta);
}

/**
 * @typedef {{ lectura: { cortesia?: string[], sinComprension: boolean }, paso: PasoDelMotor, parada?: unknown }} RespuestaDelMotor
 * @typedef {flujoLocal.PasoVisto} PasoDelMotor
 */

/**
 * @param {RespuestaDelMotor} respuesta
 * @param {string} [antes]
 * @param {() => void} [volverAPropuesta]
 */
function seguirConElMotor(respuesta, antes, volverAPropuesta) {
  if (esAviso(respuesta.parada)) {
    cambiar({ tipo: 'fallo' });
    return contarParada([respuesta.parada]);
  }
  const huella = flujoLocal.huellaDelPaso(respuesta);
  const sinCambios = antes !== undefined && antes !== '' && antes === huella;
  const ir = flujoLocal.destinoDelPaso(local, respuesta, { sinCambios });
  local = ir.estado;
  huellaLocal = ir.destino === 'pregunta' || ir.destino === 'confirmar' ? huella : '';
  if (ir.aviso) {
    decirFaro(traducible(ir.aviso), { tipo: 'nota' });
  }
  return DESTINOS_LOCALES[ir.destino]?.(respuesta, volverAPropuesta);
}

/**
 * @type {Readonly<Record<string, (respuesta: RespuestaDelMotor, volverAPropuesta?: () => void) => unknown>>}
 */
const DESTINOS_LOCALES = Object.freeze({
  cortesia: ({ lectura }) => responderCortesiaLocal(lectura.cortesia ?? []),
  aclarar: () => pedirAclaracion(),
  guiado: () => explorarDesdeLocal(),
  familias: () => explorarDesdeLocal(),
  pregunta: ({ paso }) => presentarPreguntaLocal(/** @type {never} */ (paso)),
  confirmar: ({ paso }) => presentarPropuestaLocal(/** @type {never} */ (paso)),
  decidida: ({ paso }, volverAPropuesta) => decidirLocal(/** @type {never} */ (paso), volverAPropuesta),
});

/**
 * @param {readonly string[]} tipos
 */
function responderCortesiaLocal(tipos) {
  cambiar({ tipo: 'fallo' });
  decirFaro(respuestaDeCortesia(tipos));
  enfocarCompositor();
}

function pedirAclaracion() {
  decirFaro(NO_TE_HE_ENTENDIDO, { tipo: 'nota' });
  if (cambiar({ tipo: 'clasificado', clasificacion: clasificacionAclarar(idiomaDeLasRespuestas()) })) {
    void presentarFase();
  }
}

function explorarDesdeLocal() {
  if (cambiar({ tipo: 'clasificado', clasificacion: clasificacionSinGrupo(idiomaDeLasRespuestas()) })) {
    void presentarFase();
  }
}

function buscarDesdeLocal() {
  if (!hayPeticionEnCurso()) {
    retirarPropuesta();
    decirPersona(NINGUNA_BUSCAR);
    explorarDesdeLocal();
  }
}

function enElChat() {
  irA(PASO_OCUPACION);
  porId('tarjeta-ocupacion').hidden = true;
  modoRespuesta();
  mostrarCompositor(false);
}

function escribirLoMio() {
  cambiarModo({
    etiqueta: traducible('recorrido.local.lo-cuento.etiqueta'),
    marcador: traducible('recorrido.local.lo-cuento.ejemplo'),
    limite: flujoLocal.MAX_LETRAS,
    alEnviar: responder,
  });
  enfocarCompositor();
  llevarALaVista(porId('sugerencias'));
}

/**
 * @returns {import('./conversacion.js').Sugerencia[]}
 */
function volverLocal() {
  return local.respuestas.length
    ? [{ texto: traducible('recorrido.volver'), volver: PASO_OCUPACION, clase: SUGERENCIA_SECUNDARIA }]
    : [];
}

/**
 * @param {Element} mensaje
 * @param {import('./conversacion.js').Sugerencia[]} respuestas
 * @returns {HTMLButtonElement | undefined}
 */
function ofrecerRespuestas(mensaje, respuestas) {
  const primera = ofrecerSugerencias([...respuestas, ...volverLocal()]);
  llevarALaVista(mensaje, 'start');
  enfocar(primera);
  return primera;
}

/**
 * @param {{ pregunta: { id: string, tipo?: string, texto: string, opciones: { id: string }[] } }} paso
 */
function presentarPreguntaLocal({ pregunta }) {
  const enChat = preguntaEnElChat(pregunta, idiomaDeLasRespuestas());
  enElChat();
  const mensaje = decirFaro(enChat.enunciado);
  const opciones = enChat.opciones.map(({ id, dicho, neutra, breve }) => ({
    texto: breve?.ver ?? dicho,
    accion: () => responderLocal(pregunta.id, id, dicho),
    ...(neutra ? { clase: SUGERENCIA_SECUNDARIA } : {}),
    ...(breve ? { nombre: breve.nombre, titulo: breve.entero } : {}),
  }));
  const trabajos = opciones.filter((opcion) => !opcion.clase);
  if (enChat.conSalida && trabajos.length) {
    mensaje.classList.add('rc-pregunta-ocupacion');
    const primera = ofrecerEleccionDeOcupacion(trabajos, [
      ...opciones.filter((opcion) => opcion.clase),
      ESCRIBIR_LOCAL,
      SALIDA_LOCAL,
      ...volverLocal(),
    ]);
    llevarALaVista(mensaje, 'start');
    enfocar(primera);
    return;
  }
  ofrecerRespuestas(mensaje, [...opciones, ESCRIBIR_LOCAL, ...(enChat.conSalida ? [SALIDA_LOCAL] : [])]);
}

/**
 * @param {string} pregunta
 * @param {string} opcion
 * @param {Parte} dicho
 * @param {() => void} [volverAPropuesta]
 */
function responderLocal(pregunta, opcion, dicho, volverAPropuesta) {
  if (hayPeticionEnCurso()) {
    return;
  }
  decirPersona(dicho);
  local = flujoLocal.responder(local, pregunta, opcion);
  void pasoLocal(undefined, volverAPropuesta);
}

/** @param {() => void} recuperar */
function guardarVueltaAPropuesta(recuperar) {
  const faseAnterior = flujo;
  const dialogoAnterior = local;
  const huellaAnterior = huellaLocal;
  const respuestaAnterior = ultimaRespuesta;
  return () => {
    flujo = faseAnterior;
    local = dialogoAnterior;
    huellaLocal = huellaAnterior;
    ultimaRespuesta = respuestaAnterior;
    enElChat();
    ofrecerSugerencias(volverLocal());
    recuperar();
  };
}

/**
 * @param {Propuesta} paso
 */
function presentarPropuestaLocal(paso) {
  enElChat();
  presentarPropuesta(paso, {
    responder: (id, dicho, volver) => responderPropuestaLocal(paso, id, dicho, volver),
    contar: escribirLoMio,
    buscar: buscarDesdeLocal,
    prepararVuelta: guardarVueltaAPropuesta,
  });
  ofrecerSugerencias(volverLocal());
}

/**
 * @param {Propuesta} paso
 * @param {string} id
 * @param {Parte} dicho
 * @param {() => void} [volverAPropuesta]
 */
function responderPropuestaLocal(paso, id, dicho, volverAPropuesta) {
  if (hayPeticionEnCurso()) {
    return;
  }
  retirarPropuesta(id !== 'no');
  if (paso.local) {
    decirPersona(dicho);
    return decidirEnLaPantalla(paso, id);
  }
  return responderLocal(paso.id, id, dicho, volverAPropuesta);
}

/** @param {Propuesta} paso @param {string} id */
function decidirEnLaPantalla(paso, id) {
  const alternativa = paso.alternativas.find((a) => a.id === id);
  const elegida = alternativa?.hipotesis ?? paso.mejor;
  return decidirLocal({ grupo: elegida.grupo, ...(elegida.ocupacion ? { esco: elegida.ocupacion.esco } : {}) });
}

/**
 * @param {{ grupo: string, esco?: string }} decision
 * @param {() => void} [volverAPropuesta]
 */
async function decidirLocal({ grupo: isco08, esco }, volverAPropuesta) {
  const enviado = flujo;
  const reintentar = () => {
    if (flujo === enviado && !hayPeticionEnCurso()) {
      void decidirLocal({ grupo: isco08, ...(esco ? { esco } : {}) }, volverAPropuesta);
    }
  };
  const grupo = await completarGrupo(grupoPorDescribir(isco08), reintentar, !esco && Boolean(volverAPropuesta));
  if (!grupo || flujo !== enviado) {
    return;
  }
  const confirmada = clasificacionConfirmada(/** @type {never} */ (grupo), idiomaDeLasRespuestas());
  if (!cambiar({ tipo: 'clasificado', clasificacion: confirmada })) {
    return;
  }
  if (esco && grupo.ocupaciones?.some((ocupacion) => ocupacion.esco === esco)) {
    cambiar({ tipo: 'elegirOcupacion', esco });
  } else if (volverAPropuesta) {
    vueltaDesdeElGrupo.set(grupo, volverAPropuesta);
  }
  await presentarFase();
}

/**
 * @returns {void}
 */
export function volverEnOcupacion() {
  if (flujo.fase === FASES.CONFIRMANDO && flujo.grupo) {
    const volverAPropuesta = vueltaDesdeElGrupo.get(flujo.grupo);
    if (volverAPropuesta) {
      return volverAPropuesta();
    }
  }
  if (enPreguntasLocales()) {
    local = flujoLocal.deshacer(local);
    void pasoLocal();
    return;
  }
  if (cambiar({ tipo: 'volver' })) {
    void presentarFase();
  } else {
    enfocarCompositor();
  }
}

export function empezarConversacion() {
  flujo = estadoInicial();
  local = flujoLocal.estadoInicial();
  huellaLocal = '';
  retirarPropuesta();
  ultimaRespuesta = '';
  irA(PASO_RELATO);
  modoRespuesta({ bienvenida: true });
  saludar();
}

/**
 * @returns {void}
 */
export function iniciarPasoOcupacion() {
  formulario().addEventListener('submit', (evento) => {
    evento.preventDefault();
    if (!hayPeticionEnCurso()) {
      alContinuar();
    }
  });
}
