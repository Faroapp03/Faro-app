import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { inicioDelTramo, MEDIDAS, medirTramo } from '../marcas-de-tiempo.js';
import { conVersiones, traducible } from '../textos.js';
import { nombreAccesible, tituloDoble, tituloEnUnaFrase, tituloParaVer } from '../titulo-breve.js';
import { vistaDePregunta } from './contrato-preguntas.js';
import { crearPensamientoEnCurso, empezarAPensar } from './conversacion.js';
import { pedirMientrasSePrepara } from './espera-del-motor.js';
import { pedir } from './motor.js';
import {
  alCopiarseElPaquete,
  anotarReintento,
  mostrarLaPreparacion,
  motorPreparado,
  terminarLaPreparacion,
} from './preparacion.js';
import { textoDelMotor } from './traduccion-api.js';

/** @import { Idioma, Parte } from '../textos.js' */
/** @import { Clasificacion, GrupoClasificado } from './traduccion-api.js' */

const ALTERNATIVAS_VISIBLES = 2;
const PASOS_ANTES_DE_CONCLUIR = 4;
const ESPERA_ANTES_DEL_AVISO_MS = 350;
const ANALIZAR = traducible('recorrido.pensamiento.paso.analizar');
const COMPARACION_REDUCIDA = traducible('recorrido.local.comparacion-reducida');

/**
 * @typedef {{ lugar?: string, sectores?: string[], correcciones?: { de: string, a: string }[],
 *   conVectores?: boolean, conClasificador?: boolean }} Lectura
 * @typedef {{ lectura: Lectura | null, pensamiento: HTMLElement }} PasoPedido
 * @type {PasoPedido | null}
 */
let ultimoPaso = null;

/**
 * @typedef {{ es: string, ca?: string }} Versiones
 */
/**
 * @typedef {{ grupo: string, tituloGrupo: Versiones, ocupacion?: { esco: string, titulo: Versiones } }} Hipotesis
 */
/**
 * @typedef {{ tipo: 'propuesta', id: string, local?: boolean, mejor: Hipotesis,
 *   opciones: { id: string, texto: string }[], alternativas: { id: string, hipotesis: Hipotesis }[] }} Propuesta
 */

/**
 * @param {PasoPedido} paso
 * @param {(pensamiento: HTMLElement) => unknown} alPreparar
 */
function seguirLaPreparacionDelPaso(paso, alPreparar) {
  let avisado = false;
  let retirarPreparacion = () => {};
  const avisar = () => {
    if (!avisado && ultimoPaso === paso && !motorPreparado()) {
      avisado = true;
      const retirar = alPreparar(paso.pensamiento);
      if (typeof retirar === 'function') {
        retirarPreparacion = () => retirar();
      }
    }
  };
  const dejarDeEsperar = alCopiarseElPaquete(avisar);
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let avisoPendiente;
  const alEsperarLaCopia = () => {
    avisoPendiente ??= setTimeout(avisar, ESPERA_ANTES_DEL_AVISO_MS);
  };
  const dejarElAvisoPendiente = () => {
    clearTimeout(avisoPendiente);
    avisoPendiente = undefined;
  };
  const alReintentar = () => {
    avisar();
    anotarReintento();
  };
  return {
    avisos: { alEsperarLaCopia, alTenerLaCopia: dejarElAvisoPendiente, alReintentar },
    parar() {
      dejarElAvisoPendiente();
      dejarDeEsperar();
      retirarPreparacion();
    },
  };
}

/**
 * @param {Record<string, unknown>} cuerpo
 * @param {{ alPreparar?: (pensamiento: HTMLElement) => unknown, esperar?: (ms: number, senal: AbortSignal) => Promise<unknown>,
 *   senal?: AbortSignal }} [opciones]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function pedirPasoLocal(cuerpo, { alPreparar = mostrarLaPreparacion, esperar, senal } = {}) {
  /** @type {PasoPedido} */
  const paso = {
    lectura: null,
    pensamiento: empezarAPensar(ANALIZAR, { animarPrimerPaso: false }),
  };
  ultimoPaso = paso;
  const seguimiento = seguirLaPreparacionDelPaso(paso, alPreparar);
  const inicio = inicioDelTramo();
  try {
    const { respuesta, intentos } = await pedirMientrasSePrepara('paso', cuerpo, {
      ...seguimiento.avisos,
      ...(esperar ? { esperar } : {}),
      ...(senal ? { senal } : {}),
    });
    paso.lectura = typeof respuesta?.lectura === 'object' ? /** @type {Lectura | null} */ (respuesta.lectura) : null;
    await cargarTitulosDeLaPregunta(respuesta);
    if (ultimoPaso === paso && !senal?.aborted) {
      terminarLaPreparacion();
    }
    medirTramo(MEDIDAS.paso, inicio, { intentos });
    return respuesta;
  } finally {
    seguimiento.parar();
  }
}

const GRUPO_CON_OCUPACIONES = /^\d{4}$/;
const JUNTOS = '+';
const PUNTO_ESCO = '.';
const O = ' o ';
const TITULOS_POR_OPCION = 2;
const MAX_GRUPOS_POR_PREGUNTA = 10;

/**
 * @typedef {{ esco: string, titulo: Versiones }} OcupacionConTitulo
 * @type {Map<string, OcupacionConTitulo[]>}
 */
const ocupacionesDeGrupo = new Map();

/**
 * @param {{ tipo?: string, opciones?: { id: string }[] }} pregunta
 * @returns {string[]}
 */
function gruposDeLaPregunta(pregunta) {
  const ids = (pregunta.opciones ?? []).map((opcion) => String(opcion.id));
  const grupos =
    pregunta.tipo === 'ocupacion'
      ? ids.map((id) => id.split(PUNTO_ESCO)[0] ?? '')
      : ids.flatMap((id) => id.split(JUNTOS));
  return [...new Set(grupos.filter((grupo) => GRUPO_CON_OCUPACIONES.test(grupo)))].slice(0, MAX_GRUPOS_POR_PREGUNTA);
}

/**
 * @param {string} grupo
 * @returns {Promise<void>}
 */
async function cargarOcupacionesDe(grupo) {
  if (ocupacionesDeGrupo.has(grupo)) {
    return;
  }
  try {
    const ficha = await pedir('resultado', { grupo, texto: '' });
    const lista = Array.isArray(ficha.ocupacionesDelGrupo) ? ficha.ocupacionesDelGrupo : [];
    ocupacionesDeGrupo.set(
      grupo,
      lista.filter((o) => typeof o?.esco === 'string' && typeof o?.titulo?.es === 'string' && o.titulo.es.length > 0),
    );
  } catch {}
}

/**
 * @param {Record<string, unknown>} respuesta
 * @returns {Promise<void>}
 */
async function cargarTitulosDeLaPregunta(respuesta) {
  const paso = /** @type {{ tipo?: string, pregunta?: { tipo?: string, opciones?: { id: string }[] } } | undefined} */ (
    respuesta?.paso
  );
  const pregunta = paso?.tipo === 'pregunta' ? paso.pregunta : undefined;
  if (!pregunta || !PREGUNTAS_DE_TRABAJOS.has(pregunta.tipo ?? '')) {
    return;
  }
  await Promise.all(gruposDeLaPregunta(pregunta).map(cargarOcupacionesDe));
}

/** @param {string} texto @param {Idioma} idioma */
function conMayusculaInicial(texto, idioma) {
  return texto.charAt(0).toLocaleUpperCase(idioma) + texto.slice(1);
}

/** @param {string} texto @param {Idioma} idioma */
function conMinusculaInicial(texto, idioma) {
  return texto.charAt(0).toLocaleLowerCase(idioma) + texto.slice(1);
}

function version(/** @type {OcupacionConTitulo} */ o, /** @type {Idioma} */ idioma) {
  return idioma === 'ca' ? o.titulo.ca || o.titulo.es : o.titulo.es;
}

/**
 * @param {string} titulo
 */
function comoLoEscribeElMotor(titulo) {
  const [masculino = titulo, femenino] = titulo.split('/');
  return femenino ? `${masculino.trim()}${O}${femenino.trim()}` : titulo;
}

/**
 * @param {string} resto
 * @param {OcupacionConTitulo[]} candidatas
 * @param {Idioma} idioma
 * @param {number} quedan
 * @returns {OcupacionConTitulo[] | null}
 */
function ocupacionesQueDan(resto, candidatas, idioma, quedan) {
  for (const o of candidatas) {
    const escrito = comoLoEscribeElMotor(version(o, idioma));
    if (escrito === resto) {
      return [o];
    }
    if (quedan > 1 && resto.startsWith(`${escrito}${O}`)) {
      const siguen = ocupacionesQueDan(resto.slice(escrito.length + O.length), candidatas, idioma, quedan - 1);
      if (siguen) {
        return [o, ...siguen];
      }
    }
  }
  return null;
}

/**
 * @param {{ tipo?: string }} pregunta
 * @param {{ id: string, texto: string }} opcion
 * @param {Idioma} idioma
 * @returns {{ ver: Parte, nombre: string, entero: string } | null}
 */
function opcionBreve(pregunta, opcion, idioma) {
  const porOcupacion = pregunta.tipo === 'ocupacion';
  const grupos = porOcupacion ? [opcion.id.split(PUNTO_ESCO)[0] ?? ''] : opcion.id.split(JUNTOS);
  const candidatas = grupos
    .flatMap((grupo) => ocupacionesDeGrupo.get(grupo) ?? [])
    .filter((o) => !porOcupacion || o.esco === opcion.id);
  if (!candidatas.length || !opcion.texto) {
    return null;
  }
  const resto = conMinusculaInicial(opcion.texto, idioma);
  const halladas =
    ocupacionesQueDan(resto, candidatas, idioma, porOcupacion ? 1 : TITULOS_POR_OPCION) ??
    ocupacionesQueDan(opcion.texto, candidatas, idioma, porOcupacion ? 1 : TITULOS_POR_OPCION);
  if (!halladas) {
    return null;
  }
  const visto = halladas
    .map((o, i) => (i === 0 ? tituloParaVer(version(o, idioma), idioma) : tituloEnUnaFrase(version(o, idioma), idioma)))
    .join(O);
  if (visto === opcion.texto) {
    return null;
  }
  return {
    ver: textoDelMotor(visto, idioma),
    nombre: `${visto} (${conMinusculaInicial(opcion.texto, idioma)})`,
    entero: conMayusculaInicial(opcion.texto, idioma),
  };
}

/** @param {unknown} valor @returns {valor is { tipo: string, texto: string }} */
export function esAviso(valor) {
  return typeof valor === 'object' && valor !== null && 'tipo' in valor && typeof valor.tipo === 'string';
}

/**
 * @param {Versiones} v
 * @param {((version: string, idioma: Idioma) => string) | null} [forma]
 * @returns {Parte}
 */
function dato(v, forma = null) {
  return conVersiones({ es: v.es, ca: v.ca || v.es }, forma);
}

/**
 * @param {Hipotesis} h
 * @returns {Parte}
 */
function tituloDe(h) {
  return h.ocupacion ? dato(h.ocupacion.titulo, tituloDoble) : dato(h.tituloGrupo);
}

const PREGUNTAS_DE_TRABAJOS = new Set(['grupo', 'area', 'ocupacion']);

/**
 * @param {{ id: string, tipo?: string, texto: string, opciones: { id: string, texto?: string }[] }} pregunta
 * @param {Idioma} idioma
 * @returns {{ enunciado: (Parte | Node)[], opciones: { id: string, dicho: Parte, neutra: boolean,
 *   breve: { ver: Parte, nombre: string, entero: string } | null }[], conSalida: boolean }}
 */
export function preguntaEnElChat(pregunta, idioma) {
  const vista = vistaDePregunta(/** @type {never} */ (pregunta), idioma);
  const deTrabajos = PREGUNTAS_DE_TRABAJOS.has(pregunta.tipo ?? '');
  const delMotor = new Map(pregunta.opciones.map((opcion) => [opcion.id, opcion.texto ?? '']));
  const enunciado = textoDelMotor(vista.texto, idioma);
  const pensamiento = pensamientoDelPaso(traducible('recorrido.pensamiento.paso.preguntar'));
  return {
    enunciado: deTrabajos ? [enunciado, ...pensamiento] : [...pensamiento, enunciado],
    opciones: vista.opciones.map((opcion) => ({
      id: opcion.id,
      dicho: textoDelMotor(opcion.texto, idioma),
      neutra: opcion.neutra,
      breve:
        deTrabajos && !opcion.neutra
          ? opcionBreve(pregunta, { id: opcion.id, texto: delMotor.get(opcion.id) ?? '' }, idioma)
          : null,
    })),
    conSalida: deTrabajos,
  };
}

/**
 * @param {HTMLElement} elemento
 */
function soloVisible(elemento) {
  elemento.setAttribute('aria-hidden', 'true');
  return elemento;
}

/**
 * @param {string} version
 * @param {Idioma} idioma
 */
function enteroSiSeAcorta(version, idioma) {
  const entero = tituloDoble(version, idioma);
  return tituloParaVer(version, idioma) === entero ? '' : entero;
}

/**
 * @param {Parte} conclusion
 * @returns {Node[]}
 */
function pensamientoDelPaso(conclusion) {
  const { lectura, pensamiento } = ultimoPaso ?? { lectura: null, pensamiento: null };
  if (!lectura) {
    return [];
  }
  /** @type {Parte[]} */
  const pasos = [ANALIZAR];
  if (lectura.correcciones?.length) {
    pasos.push(traducible('recorrido.pensamiento.paso.corregir'));
  }
  pasos.push(traducible('recorrido.pensamiento.paso.comparar'));
  if (lectura.conVectores) {
    pasos.push(traducible('recorrido.pensamiento.paso.significado'));
  }
  if (lectura.conClasificador) {
    pasos.push(traducible('recorrido.pensamiento.paso.clasificador'));
  }
  if (pasos.length > PASOS_ANTES_DE_CONCLUIR && lectura.correcciones?.length) {
    pasos.splice(1, 1);
  }
  return [crearPensamientoEnCurso([...pasos, conclusion], { empezado: pensamiento })];
}

/** @param {() => void} alAparecer */
export function pensamientoDeLaLista(alAparecer) {
  return crearPensamientoEnCurso(
    [traducible('recorrido.pensamiento.paso.analizar'), traducible('recorrido.pensamiento.paso.reunir-ocupaciones')],
    { empezado: ultimoPaso?.pensamiento ?? null, alAparecer },
  );
}

/**
 * @returns {boolean}
 */
function comparacionReducida() {
  const lectura = ultimoPaso?.lectura;
  return lectura?.conVectores === false || lectura?.conClasificador === false;
}

let propuestasPintadas = 0;
const TARJETA_DE_AVANCE = 'rc-opcion rc-opcion-de-avance';

/**
 * @typedef {{ responder: (id: string, dicho: Parte) => void }} AccionesDePropuesta
 */

/** @param {Hipotesis} h */
function dichoAlElegir(h) {
  return traducible(h.ocupacion ? 'recorrido.persona.mi-ocupacion' : 'recorrido.ocupacion.dicho-grupo', {
    titulo: tituloDe(h),
  });
}

/** @param {Hipotesis} h */
function tituloVisto(h) {
  return h.ocupacion ? dato(h.ocupacion.titulo, tituloParaVer) : dato(h.tituloGrupo);
}

/**
 * @param {Hipotesis} h
 * @param {{ valor: string, nombre: string, clave: string, principal: boolean }} datos
 * @returns {{ opcion: HTMLLabelElement, casilla: HTMLInputElement }}
 */
function tarjetaDeOcupacion(h, { valor, nombre, clave, principal }) {
  const casilla = crear('input', { type: 'radio', name: nombre, value: valor, checked: principal });
  casilla.className = 'rc-eleccion-casilla';
  escribirAtributo(
    casilla,
    'aria-label',
    h.ocupacion ? dato(h.ocupacion.titulo, nombreAccesible) : dato(h.tituloGrupo),
  );
  const visto = soloVisible(escribir(crear('strong', { className: 'rc-eleccion-titulo' }), tituloVisto(h)));
  const detalle = crear('small', { className: 'rc-eleccion-detalle', id: `${clave}-detalle` });
  /** @type {Node[]} */
  const cuerpo = [visto];
  if (h.ocupacion) {
    escribirAtributo(visto, 'title', dato(h.ocupacion.titulo, tituloDoble));
    cuerpo.push(
      soloVisible(
        escribir(crear('small', { className: 'rc-eleccion-entero' }), dato(h.ocupacion.titulo, enteroSiSeAcorta)),
      ),
    );
    detalle.append(crear('span', { className: 'rc-codigo', textContent: `ESCO ${h.ocupacion.esco}` }));
  }
  const grupo = traducible('recorrido.local.grupo-oficial', { grupo: dato(h.tituloGrupo), codigo: h.grupo });
  detalle.append(escribir(crear('span'), grupo));
  cuerpo.push(detalle);
  casilla.setAttribute('aria-describedby', detalle.id);
  const opcion = crear(
    'label',
    { className: 'rc-eleccion-opcion' },
    casilla,
    crear('span', { className: 'rc-eleccion-cuerpo' }, ...cuerpo),
  );
  return { opcion, casilla };
}

/** @param {string} clase @param {Parte} rotulo @param {() => void} alPulsar */
function botonDePropuesta(clase, rotulo, alPulsar) {
  const boton = escribir(crear('button', { type: 'button', className: clase }), rotulo);
  boton.addEventListener('click', alPulsar);
  return boton;
}

/**
 * @param {Propuesta} paso
 * @param {{ id: string, hipotesis: Hipotesis }[]} alternativas
 * @param {AccionesDePropuesta} acciones
 * @returns {{ bloque: HTMLElement, foco: HTMLInputElement, controles: (HTMLInputElement | HTMLButtonElement)[] }}
 */
function eleccionDePropuesta(paso, alternativas, acciones) {
  propuestasPintadas += 1;
  const nombre = `rc-propuesta-${propuestasPintadas}`;
  const principal = { id: 'si', hipotesis: paso.mejor };
  const posibles = [principal, ...alternativas];
  const tarjetas = posibles.map(({ id, hipotesis }, indice) =>
    tarjetaDeOcupacion(hipotesis, { valor: id, nombre, clave: `${nombre}-${indice}`, principal: indice === 0 }),
  );
  const laPrincipal = /** @type {HTMLInputElement} */ (tarjetas[0]?.casilla);
  const casillas = tarjetas.map(({ casilla }) => casilla);
  const grupo = crear(
    'fieldset',
    { className: 'rc-eleccion' },
    escribir(crear('legend', { className: 'solo-lectores' }), traducible('recorrido.ocupacion.leyenda')),
    crear('div', { className: 'rc-eleccion-opciones' }, ...tarjetas.map(({ opcion }) => opcion)),
  );
  const continuar = botonDePropuesta('rc-boton-principal', traducible('recorrido.continuar'), () => {
    const elegida = posibles[casillas.findIndex((casilla) => casilla.checked)] ?? principal;
    acciones.responder(elegida.id, dichoAlElegir(elegida.hipotesis));
  });
  const parecida = paso.opciones.some((opcion) => opcion.id === 'parecida')
    ? [
        botonDePropuesta(
          TARJETA_DE_AVANCE,
          traducible('recorrido.ocupacion.parecida', { titulo: tituloVisto(paso.mejor) }),
          () =>
            acciones.responder(
              'parecida',
              traducible('recorrido.ocupacion.dicho-parecida', { titulo: tituloDe(paso.mejor) }),
            ),
        ),
      ]
    : [];
  const ninguna = traducible('recorrido.ocupacion.ninguna');
  const rechazar = botonDePropuesta(TARJETA_DE_AVANCE, ninguna, () => acciones.responder('ninguna', ninguna));
  const bloque = crear(
    'div',
    { className: 'rc-eleccion-bloque' },
    grupo,
    crear('div', { className: 'rc-eleccion-acciones' }, continuar),
    crear('div', { className: 'rc-opciones rc-eleccion-salidas' }, ...parecida, rechazar),
  );
  return { bloque, foco: laPrincipal, controles: [...casillas, continuar, ...parecida, rechazar] };
}

/**
 * @param {Propuesta} paso
 * @param {AccionesDePropuesta} acciones
 * @returns {{ partes: (Parte | Node)[], foco: HTMLInputElement, controles: (HTMLInputElement | HTMLButtonElement)[] }}
 */
export function propuestaEnElChat(paso, acciones) {
  const alternativas = paso.alternativas.slice(0, ALTERNATIVAS_VISIBLES);
  const eleccion = eleccionDePropuesta(paso, alternativas, acciones);
  /** @type {(Parte | Node)[]} */
  const partes = [
    ...pensamientoDelPaso(
      alternativas.length
        ? traducible('recorrido.pensamiento.paso.ordenar', { numero: String(alternativas.length + 1) })
        : traducible('recorrido.pensamiento.paso.elegir'),
    ),
    traducible(alternativas.length ? 'recorrido.ocupacion.propuesta-varias' : 'recorrido.ocupacion.propuesta-una'),
    ...(comparacionReducida() ? [COMPARACION_REDUCIDA] : []),
    eleccion.bloque,
  ];
  return { partes, foco: eleccion.foco, controles: eleccion.controles };
}

/**
 * @param {string} isco08
 */
export function grupoPorDescribir(isco08) {
  return {
    isco08,
    titulo: '',
    cita: '',
    ocupaciones: null,
    sinTareasOit: false,
    referenciasSubgrupo: false,
    sinReferencias: false,
  };
}

/**
 * @param {Idioma} idioma
 * @param {Partial<Clasificacion>} decision
 * @returns {Clasificacion}
 */
function clasificacion(idioma, decision) {
  return { idioma, avisos: [], decision: 'explorar', grupos: [], pregunta: null, candidatas: [], ...decision };
}

/** @param {GrupoClasificado} grupo @param {Idioma} idioma */
export function clasificacionConfirmada(grupo, idioma) {
  return clasificacion(idioma, { decision: 'confirmar', grupos: [grupo] });
}

/** @param {Idioma} idioma */
export function clasificacionSinGrupo(idioma) {
  return clasificacion(idioma, {});
}

/**
 * @param {Idioma} idioma
 */
export function clasificacionAclarar(idioma) {
  const texto = traducible('recorrido.local.aclarar.texto');
  return clasificacion(idioma, { decision: 'preguntar', pregunta: { texto, opciones: null, idioma } });
}

const RESPUESTA_DE_CORTESIA = Object.freeze({
  sobre_faro: 'recorrido.local.cortesia.sobre-faro',
  despedida: 'recorrido.local.cortesia.despedida',
  gracias: 'recorrido.local.cortesia.gracias',
  como_estas: 'recorrido.local.cortesia.como-estas',
  saludo: 'recorrido.local.cortesia.saludo',
});

/** @param {readonly string[]} tipos */
export function respuestaDeCortesia(tipos) {
  const tipo = /** @type {keyof typeof RESPUESTA_DE_CORTESIA} */ (
    Object.keys(RESPUESTA_DE_CORTESIA).find((x) => tipos.includes(x)) ?? 'saludo'
  );
  return traducible(RESPUESTA_DE_CORTESIA[tipo]);
}
