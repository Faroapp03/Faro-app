import { texto } from '../scripts/textos.js';
import { lineaCsv } from './archivos-piloto.js';
import { fechaPanel } from './fechas-panel.js';

/** @typedef {import('../../src/administracion/administradores.ts').Administrador} Administrador */
/**
 * @typedef {object} ListaAdministradores
 * @property {Administrador[]} administradores
 * @property {number} maximo
 * @property {{estado:'configurada'}|{estado:'sin-configurar',falta:string[]}} sincronizacion
 * @property {'correcta'|'fallida'} [cloudflare]
 */
/** @typedef {(ruta: string, cuerpo: object) => Promise<{estado: number, cuerpo: unknown}>} PedirPanel */
/**
 * @typedef {object} OpcionesAdministradores
 * @property {PedirPanel} pedir
 * @property {string | null} [correoPropio]
 */

const RUTA = 'administradores';
const ERRORES_CONOCIDOS = new Set([
  'correo_no_valido',
  'administrador_duplicado',
  'lista_llena',
  'alta_propia_primero',
  'administrador_no_encontrado',
  'ultimo_activo',
  'cloudflare_no_disponible',
  'cloudflare_sin_configurar',
  'sesion_inactiva',
  'sesion_sustituida',
  'no_es_administrador',
  'segundo_factor_requerido',
]);
const ESTADO_CORRECTO = 200;

/** @param {string} etiqueta @param {string} clase @param {string} [contenido] */
function pieza(etiqueta, clase, contenido) {
  const elemento = document.createElement(etiqueta);
  elemento.className = clase;
  if (contenido !== undefined) {
    elemento.textContent = contenido;
  }
  return elemento;
}
/** @param {string} clave @param {Record<string, string|number>} [valores] */
function t(clave, valores) {
  return texto(`panel.administradores.${clave}`, valores);
}
/** @param {unknown} cuerpo */
export function claveDeError(cuerpo) {
  const codigo =
    cuerpo !== null && typeof cuerpo === 'object' && 'error' in cuerpo && typeof cuerpo.error === 'string'
      ? cuerpo.error
      : '';
  return ERRORES_CONOCIDOS.has(codigo) ? `error.${codigo}` : 'error.no_disponible';
}
/** @param {Administrador['estado']} estado */
function estadoVisible(estado) {
  const marca = pieza('span', `administradores-estado administradores-estado-${estado}`);
  const icono = pieza('span', `administradores-icono administradores-icono-${estado}`);
  icono.setAttribute('aria-hidden', 'true');
  marca.append(icono, pieza('span', 'administradores-estado-texto', t(`estado.${estado}`)));
  return marca;
}
/** @param {Administrador} fila */
function anadido(fila) {
  const quien = fila.anadidoPor === null ? t('anadido.instalacion') : t('anadido.por', { correo: fila.anadidoPor });
  return `${fechaPanel(fila.anadidoEn)} · ${quien}`;
}
/** @param {Administrador} fila */
function ultimaEntrada(fila) {
  if (fila.ultimaEntrada === null) {
    return t('entrada.nunca');
  }
  const fecha = fechaPanel(fila.ultimaEntrada);
  if (fila.segundoFactor === null) {
    return `${fecha} · ${t('entrada.factor-desconocido')}`;
  }
  const factor = fila.segundoFactor ? t('entrada.con-segundo-factor') : t('entrada.sin-segundo-factor');
  return `${fecha} · ${factor}`;
}
/** @param {string} clase @param {string} accion @param {string} clave @param {string} correo */
function boton(clase, accion, clave, correo) {
  const elemento = pieza('button', clase, t(clave));
  elemento.setAttribute('type', 'button');
  elemento.setAttribute('data-accion', accion);
  elemento.setAttribute('data-correo', correo);
  elemento.setAttribute('aria-label', t(`${clave}-a`, { correo }));
  return elemento;
}
/** @param {HTMLElement} fila @param {string} clase @param {string | Node} contenido */
function celda(fila, clase, contenido) {
  const elemento = pieza('td', `administradores-celda administradores-celda-${clase}`);
  elemento.append(contenido);
  fila.append(elemento);
}
/** @param {Administrador} fila @param {string | null} propio */
function filaDe(fila, propio) {
  const linea = pieza('tr', `administradores-fila administradores-fila-${fila.estado}`);
  linea.setAttribute('data-correo', fila.correo);
  linea.setAttribute('data-estado', fila.estado);
  const usuario = pieza('span', 'administradores-correo', fila.correo);
  if (fila.correo === propio) {
    usuario.append(pieza('span', 'administradores-propio', ` · ${t('tu')}`));
  }
  celda(linea, 'usuario', usuario);
  celda(linea, 'estado', estadoVisible(fila.estado));
  celda(linea, 'anadido', anadido(fila));
  celda(linea, 'entrada', ultimaEntrada(fila));
  const accion =
    fila.estado === 'retirada-pendiente'
      ? boton('administradores-reintentar', 'reintentar', 'reintentar', fila.correo)
      : boton('administradores-retirar', 'retirar', 'retirar', fila.correo);
  celda(linea, 'accion', accion);
  return linea;
}
/** @param {Administrador[]} filas @param {string | null} propio */
function tabla(filas, propio) {
  const elemento = pieza('table', 'administradores-tabla');
  const cabecera = pieza('tr', 'administradores-cabecera');
  for (const clave of ['usuario', 'estado', 'anadido', 'entrada', 'accion']) {
    const columna = pieza('th', `administradores-columna administradores-columna-${clave}`, t(`columna.${clave}`));
    columna.setAttribute('scope', 'col');
    cabecera.append(columna);
  }
  const encabezado = pieza('thead', 'administradores-encabezado');
  encabezado.append(cabecera);
  const cuerpo = pieza('tbody', 'administradores-filas');
  for (const fila of filas) {
    cuerpo.append(filaDe(fila, propio));
  }
  elemento.append(encabezado, cuerpo);
  return elemento;
}
/**
 * @param {ListaAdministradores} lista
 */
export function avisosDeLista(lista) {
  const resultado = [];
  if (lista.administradores.length === 0) {
    resultado.push(pieza('p', 'administradores-aviso administradores-aviso-vacia', t('aviso.vacia')));
  }
  if (lista.sincronizacion.estado === 'sin-configurar') {
    resultado.push(pieza('p', 'administradores-aviso administradores-aviso-sin-configurar', t('aviso.sin-configurar')));
  }
  for (const fila of lista.administradores.filter((candidata) => candidata.estado === 'retirada-pendiente')) {
    const aviso = pieza(
      'p',
      'administradores-aviso administradores-atencion',
      t('aviso.retirada-pendiente', { correo: fila.correo }),
    );
    aviso.setAttribute('data-requiere-atencion', 'si');
    resultado.push(aviso);
  }
  return resultado;
}
function formulario() {
  const seccion = pieza('section', 'administradores-alta');
  seccion.append(pieza('h3', 'administradores-alta-titulo', t('alta.titulo')));
  const etiqueta = pieza('label', 'administradores-alta-etiqueta', t('alta.correo'));
  const campo = pieza('input', 'administradores-alta-correo');
  campo.setAttribute('type', 'email');
  campo.setAttribute('autocomplete', 'off');
  campo.setAttribute('placeholder', t('alta.ejemplo'));
  etiqueta.append(campo);
  const enviar = pieza('button', 'administradores-alta-enviar', t('alta.enviar'));
  enviar.setAttribute('type', 'button');
  enviar.setAttribute('data-accion', 'anadir');
  seccion.append(etiqueta, pieza('p', 'administradores-alta-ayuda', t('alta.ayuda')), enviar);
  return { seccion, campo, enviar };
}
/**
 * @param {ListaAdministradores} lista
 */
export function resumenDeLista(lista) {
  const total = lista.administradores.length;
  const pendientes = lista.administradores.filter((fila) => fila.estado === 'pendiente').length;
  const contar = (/** @type {string} */ clave, /** @type {number} */ cantidad) =>
    t(`${clave}.${cantidad === 1 ? 'uno' : 'varios'}`, { cantidad });
  return `${contar('resumen.total', total)} · ${contar('resumen.pendientes', pendientes)}`;
}
/**
 * @param {ListaAdministradores} lista
 */
export function csvDeLista(lista) {
  const columnas = ['usuario', 'estado', 'anadido-por', 'fecha', 'entrada', 'segundo-factor'].map((clave) =>
    t(`csv.${clave}`),
  );
  const factor = (/** @type {boolean|null} */ valor) => (valor === null ? '' : t(valor ? 'csv.si' : 'csv.no'));
  const filas = lista.administradores.map((fila) => [
    fila.correo,
    t(`estado.${fila.estado}`),
    fila.anadidoPor ?? t('anadido.instalacion'),
    fechaPanel(fila.anadidoEn),
    fila.ultimaEntrada === null ? '' : fechaPanel(fila.ultimaEntrada),
    factor(fila.segundoFactor),
  ]);
  return `\uFEFF${[columnas, ...filas].map(lineaCsv).join('\r\n')}\r\n`;
}
/** @param {string} accion @param {{estado:number, cuerpo:unknown}} respuesta */
function mensajeDe(accion, respuesta) {
  if (respuesta.estado !== ESTADO_CORRECTO) {
    return { clave: claveDeError(respuesta.cuerpo), bien: false };
  }
  const lista = /** @type {ListaAdministradores} */ (respuesta.cuerpo);
  if (lista.cloudflare === 'fallida') {
    return { clave: 'hecho.retirada-pendiente', bien: false };
  }
  return { clave: `hecho.${accion}`, bien: true };
}

function cabecera() {
  const cabeza = pieza('header', 'administradores-cabeza');
  cabeza.append(
    pieza('h2', 'administradores-titulo', t('titulo')),
    pieza('p', 'administradores-explicacion', t('explicacion')),
  );
  return cabeza;
}
/** @typedef {(accion: 'retirar'|'reintentar', correo: string) => Promise<boolean>} CambiarFila */

/**
 * @param {HTMLElement} linea
 */
function preguntaDeRetirada(linea) {
  const clave = linea.getAttribute('data-estado') === 'pendiente' ? 'invitacion' : 'administrador';
  return t(`confirmar.${clave}`, { correo: linea.getAttribute('data-correo') ?? '' });
}
/**
 * @param {HTMLElement} linea
 * @param {HTMLElement} retirar
 * @param {CambiarFila} cambiar
 */
function confirmarEnFila(linea, retirar, cambiar) {
  const correo = linea.getAttribute('data-correo') ?? '';
  const celdas = [...linea.children];
  const pregunta = pieza('span', 'administradores-confirmacion-pregunta', preguntaDeRetirada(linea));
  const confirmar = boton('administradores-confirmar-retirada', 'confirmar', 'confirmar', correo);
  const cancelar = boton('administradores-cancelar-retirada', 'cancelar', 'cancelar', correo);
  const botones = pieza('span', 'administradores-confirmacion-botones');
  botones.append(confirmar, cancelar);
  const grupo = pieza('div', 'administradores-confirmacion');
  grupo.setAttribute('role', 'group');
  grupo.setAttribute('aria-label', pregunta.textContent ?? '');
  grupo.append(pregunta, botones);
  const celdaGrupo = pieza('td', 'administradores-celda administradores-celda-confirmacion');
  celdaGrupo.setAttribute('colspan', String(celdas.length));
  celdaGrupo.append(grupo);
  const volver = () => {
    linea.replaceChildren(...celdas);
    retirar.focus();
  };
  cancelar.addEventListener('click', volver);
  grupo.addEventListener('keydown', (evento) => {
    if (/** @type {KeyboardEvent} */ (evento).key === 'Escape') {
      volver();
    }
  });
  let enviada = false;
  confirmar.addEventListener('click', async () => {
    if (enviada) {
      return;
    }
    enviada = true;
    confirmar.setAttribute('disabled', '');
    if (!(await cambiar('retirar', correo))) {
      volver();
    }
  });
  linea.replaceChildren(celdaGrupo);
  cancelar.focus();
}
/**
 * @param {HTMLElement} listado
 * @param {CambiarFila} cambiar
 */
function escucharFilas(listado, cambiar) {
  for (const retirar of listado.querySelectorAll('.administradores-retirar')) {
    const linea = /** @type {HTMLElement} */ (retirar.closest('.administradores-fila'));
    retirar.addEventListener('click', () => confirmarEnFila(linea, /** @type {HTMLElement} */ (retirar), cambiar));
  }
  for (const reintentar of listado.querySelectorAll('.administradores-reintentar')) {
    reintentar.addEventListener(
      'click',
      () => void cambiar('reintentar', reintentar.getAttribute('data-correo') ?? ''),
    );
  }
}
/**
 * @param {HTMLElement} contenedor
 * @param {OpcionesAdministradores} opciones
 */
export function montarAdministradores(contenedor, opciones) {
  const propio = opciones.correoPropio ?? null;
  const estado = pieza('p', 'administradores-mensaje');
  estado.setAttribute('role', 'status');
  /** @param {ListaAdministradores} lista */
  function pintar(lista) {
    const { seccion, campo, enviar } = formulario();
    enviar.addEventListener(
      'click',
      () => void cambiar('anadir', String(/** @type {HTMLInputElement} */ (campo).value ?? '').trim()),
    );
    const listado = tabla(lista.administradores, propio);
    escucharFilas(listado, cambiar);
    const pie = pieza('p', 'administradores-pie', t('pie'));
    contenedor.replaceChildren(cabecera(), ...avisosDeLista(lista), estado, listado, pie, seccion);
  }
  /** @param {string} clave @param {boolean} bien */
  function avisar(clave, bien) {
    estado.textContent = t(clave);
    estado.setAttribute('data-resultado', bien ? 'bien' : 'atencion');
  }
  /**
   * @returns {Promise<boolean>}
   */
  async function actualizar() {
    const respuesta = await opciones.pedir(`${RUTA}/leer`, {});
    if (respuesta.estado !== ESTADO_CORRECTO) {
      const clave = claveDeError(respuesta.cuerpo);
      const releer = pieza('button', 'administradores-releer', t('releer'));
      releer.setAttribute('type', 'button');
      releer.addEventListener('click', () => void actualizar());
      const pie = pieza('p', 'administradores-pie');
      pie.append(releer);
      contenedor.replaceChildren(estado, pie);
      avisar(clave === 'error.no_disponible' ? 'error.lectura' : clave, false);
      return false;
    }
    pintar(/** @type {ListaAdministradores} */ (respuesta.cuerpo));
    return true;
  }
  /**
   * @param {'anadir'|'retirar'|'reintentar'} accion
   * @param {string} correo
   * @returns {Promise<boolean>}
   */
  async function cambiar(accion, correo) {
    const respuesta = await opciones.pedir(`${RUTA}/${accion}`, { correo });
    const pintada = respuesta.estado === ESTADO_CORRECTO;
    if (pintada) {
      pintar(/** @type {ListaAdministradores} */ (respuesta.cuerpo));
    }
    const { clave, bien } = mensajeDe(accion, respuesta);
    avisar(clave, bien);
    return pintada;
  }
  return { actualizar, cambiar };
}

/**
 * @param {HTMLElement} contenedor
 * @param {unknown} cuerpo
 */
export function pintarSinPermiso(contenedor, cuerpo) {
  const clave = claveDeError(cuerpo);
  const seccion = pieza('section', 'administradores-sin-permiso');
  seccion.append(
    pieza('h1', 'administradores-sin-permiso-titulo', t('sin-permiso.titulo')),
    pieza('p', 'administradores-sin-permiso-texto', t(clave)),
  );
  contenedor.replaceChildren(seccion);
}
