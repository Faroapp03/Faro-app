import { crear } from '../dom.js';
import { escribir, escribirAtributo } from '../idioma.js';
import { resolver, traducible } from '../textos.js';
import { nombreAccesible, tituloParaVer } from '../titulo-breve.js';
import { datoOficial } from './datos-traducidos.js';
import { contienePalabra, formatearNumero, ordenarPorTitulo } from './formato.js';
import { anunciar } from './pagina.js';

/** @import { Parte, Traducible } from '../textos.js' */
/** @import { Grupo } from './flujo-ocupacion.js' */
/** @import { OcupacionEsco } from './traduccion-api.js' */

const MAX_SIN_FILTRO = 15;
const NOMBRE_DE_LA_OPCION = 'ocupacion';
const SIN_TAREAS = traducible('recorrido.confirmar.sin-tareas');
const CON_SUBGRUPO = traducible('recorrido.confirmar.con-subgrupo');
const SIN_REFERENCIAS = traducible('recorrido.confirmar.sin-referencias');
const OTRA_COSA = traducible('recorrido.ocupacion.otra-cosa');

/**
 * @typedef {Object} DatosDeConfirmar
 * @property {Grupo} grupo
 * @property {Grupo | null} secundario
 * @property {string | null} [elegida]
 * @property {(rotulo: Traducible) => void} alSoloGrupo
 * @property {() => void} alOtraCosa
 */

/**
 * @param {Grupo} grupo
 */
function crearTituloOficial(grupo) {
  return crear(
    'p',
    { className: 'rc-grupo-oficial' },
    escribir(crear('span'), datoOficial(grupo.titulo)),
    crear('span', { className: 'rc-codigo-isco', textContent: grupo.isco08 }),
  );
}

/**
 * @param {OcupacionEsco} ocupacion
 * @param {boolean} elegida
 * @returns {{ opcion: HTMLLabelElement, casilla: HTMLInputElement }}
 */
function crearOpcion(ocupacion, elegida) {
  const casilla = crear('input', { type: 'radio', name: NOMBRE_DE_LA_OPCION, value: ocupacion.esco, checked: elegida });
  escribirAtributo(casilla, 'aria-label', datoOficial(ocupacion.titulo, nombreAccesible));
  const visto = escribir(crear('strong'), datoOficial(ocupacion.titulo, tituloParaVer));
  visto.setAttribute('aria-hidden', 'true');
  const codigo = crear('small', { className: 'rc-codigo', textContent: `ESCO ${ocupacion.esco}` });
  return { opcion: crear('label', { className: 'rc-opcion' }, casilla, visto, codigo), casilla };
}

/**
 * @param {{ opcion: HTMLElement, titulo: string }} entrada
 */
function textoDelFiltro({ opcion, titulo }) {
  return `${resolver(datoOficial(titulo))} ${opcion.textContent}`;
}

/**
 * @param {string} palabra
 * @param {{ opcion: HTMLElement, titulo: string }[]} entradas
 * @param {HTMLElement} sinResultados
 */
function filtrar(palabra, entradas, sinResultados) {
  for (const entrada of entradas) {
    entrada.opcion.hidden = !contienePalabra(textoDelFiltro(entrada), palabra);
  }
  const visibles = entradas.filter((entrada) => !entrada.opcion.hidden).length;
  sinResultados.hidden = visibles > 0;
  escribir(sinResultados, traducible('recorrido.confirmar.sin-resultados', { palabra: palabra.trim() }));
  anunciar(
    visibles === 1
      ? traducible('recorrido.confirmar.queda-una')
      : traducible('recorrido.confirmar.quedan', { numero: formatearNumero(visibles) }),
  );
}

/**
 * @param {{ opcion: HTMLElement, titulo: string }[]} entradas
 */
function crearFiltro(entradas) {
  const campo = crear('input', { type: 'search', id: 'filtro-ocupaciones', autocomplete: 'off' });
  const sinResultados = crear('p', { className: 'rc-vacio' });
  sinResultados.hidden = true;
  campo.addEventListener('input', () => filtrar(campo.value, entradas, sinResultados));
  campo.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') {
      evento.preventDefault();
    }
  });
  const etiqueta = escribir(
    crear('label', { className: 'rc-campo', htmlFor: 'filtro-ocupaciones' }),
    traducible('recorrido.confirmar.filtro'),
  );
  return { filtro: crear('div', { className: 'rc-filtro' }, etiqueta, campo), campo, sinResultados };
}

/**
 * @param {OcupacionEsco[]} ocupaciones
 * @param {string | null} elegida
 * @returns {{ nodos: HTMLElement[], foco: HTMLElement | null }}
 */
function crearEleccion(ocupaciones, elegida) {
  const enOrden = ordenarPorTitulo(ocupaciones, (ocupacion) => resolver(datoOficial(ocupacion.titulo)));
  const entradas = enOrden.map((ocupacion) => ({
    ...crearOpcion(ocupacion, ocupacion.esco === elegida),
    titulo: ocupacion.titulo,
  }));
  const opciones = crear('div', { className: 'rc-opciones' }, ...entradas.map(({ opcion }) => opcion));
  const grupo = crear(
    'fieldset',
    { className: 'rc-grupo' },
    escribir(crear('legend', { className: 'solo-lectores' }), traducible('recorrido.confirmar.leyenda')),
    opciones,
  );
  const primera = (entradas.find(({ casilla }) => casilla.checked) ?? entradas[0])?.casilla ?? null;
  if (ocupaciones.length <= MAX_SIN_FILTRO) {
    return { nodos: [grupo], foco: primera };
  }
  const { filtro, campo, sinResultados } = crearFiltro(entradas);
  return { nodos: [filtro, grupo, sinResultados], foco: campo };
}

/**
 * @param {Parte} rotulo
 * @param {() => void} alPulsar
 */
function crearBoton(rotulo, alPulsar) {
  const boton = escribir(crear('button', { type: 'button', className: 'rc-respuesta-en-fila' }), rotulo);
  boton.addEventListener('click', alPulsar);
  return boton;
}

/**
 * @param {Grupo} grupo
 */
function notaSinTareas(grupo) {
  if (grupo.sinReferencias) {
    return SIN_REFERENCIAS;
  }
  return grupo.referenciasSubgrupo ? CON_SUBGRUPO : SIN_TAREAS;
}

/**
 * @param {Grupo} grupo
 * @param {Grupo | null} secundario
 */
function crearNotas(grupo, secundario) {
  const notas = [];
  if (secundario) {
    const tambien = traducible('recorrido.confirmar.tambien', { titulo: datoOficial(secundario.titulo) });
    notas.push(escribir(crear('p', { className: 'rc-nota' }), tambien));
  }
  if (grupo.sinTareasOit) {
    notas.push(escribir(crear('p', { className: 'rc-nota' }), notaSinTareas(grupo)));
  }
  return notas;
}

/**
 * @param {HTMLElement} formulario
 * @returns {string | null}
 */
export function ocupacionMarcada(formulario) {
  const marcada = formulario.querySelector(`input[name="${NOMBRE_DE_LA_OPCION}"]:checked`);
  return marcada instanceof HTMLInputElement ? marcada.value : null;
}

/** @param {{ volver: number | null, continuar: boolean }} opciones */
export function crearAccionesDeOcupacion({ volver, continuar }) {
  const acciones = crear('div', { className: 'rc-acciones' });
  if (volver !== null) {
    const boton = crear('button', { type: 'button', className: 'rc-boton-secundario' });
    boton.dataset.volver = String(volver);
    acciones.append(escribir(boton, traducible('recorrido.volver')));
  }
  if (continuar) {
    const boton = crear('button', { type: 'submit', className: 'rc-boton-principal' });
    acciones.append(escribir(boton, traducible('recorrido.continuar')));
  }
  return acciones;
}

/**
 * @param {DatosDeConfirmar} datos
 * @returns {{ nodos: HTMLElement[], foco: HTMLElement, conOcupaciones: boolean }}
 */
export function crearConfirmacion({ grupo, secundario, elegida = null, alSoloGrupo, alOtraCosa }) {
  const ocupaciones = grupo.ocupaciones ?? [];
  const soloGrupo = traducible(
    ocupaciones.length ? 'recorrido.confirmar.ninguna-pero-tipo' : 'recorrido.confirmar.si-es-este',
  );
  const botonSoloGrupo = crearBoton(soloGrupo, () => alSoloGrupo(soloGrupo));
  const eleccion = ocupaciones.length ? crearEleccion(ocupaciones, elegida) : { nodos: [], foco: botonSoloGrupo };
  const nodos = [
    crearTituloOficial(grupo),
    ...crearNotas(grupo, secundario),
    ...eleccion.nodos,
    crear('div', { className: 'rc-respuestas-en-filas' }, botonSoloGrupo, crearBoton(OTRA_COSA, alOtraCosa)),
  ];
  return { nodos, foco: eleccion.foco ?? botonSoloGrupo, conOcupaciones: ocupaciones.length > 0 };
}
