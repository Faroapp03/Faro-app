import './sitio.js';
import { enlaceDeCorreo } from './contacto.js';
import { CONTACTO_PUBLICO } from './contacto-publico.js';
import { comprobarIdioma, comprobarTodo, entornoDelNavegador } from './doctor/comprobaciones.js';
import { crear, porId } from './dom.js';
import { conArticulo, fechaLargaConHora, partesLocales } from './fechas.js';
import { alCambiarIdioma } from './idioma.js';
import { idiomaActual, texto } from './textos.js';

/** @import { Resultado } from './doctor/comprobaciones.js' */

const lista = porId('doctor-lista', HTMLUListElement);
const estado = porId('doctor-estado');
const resultadoSeccion = porId('doctor-resultado');
const fecha = porId('doctor-fecha');
const version = porId('doctor-version');
const navegador = porId('doctor-navegador');
const textoInforme = porId('doctor-texto');
const repetir = porId('doctor-repetir', HTMLButtonElement);
const descargar = porId('doctor-pdf', HTMLButtonElement);
const correo = porId('doctor-correo', HTMLAnchorElement);
const ayudaCorreo = porId('doctor-correo-ayuda');

/**
 * @type {{ cuando: Date, version: string | null, resultados: Resultado[] } | null}
 */
let ultima = null;

/**
 * @param {Date} cuando
 * @returns {string}
 */
function fechaEscrita(cuando) {
  return fechaLargaConHora(partesLocales(cuando), idiomaActual() === 'ca' ? 'ca' : 'es');
}

/** @param {Resultado} comprobado */
function textosDe(comprobado) {
  return {
    nombre: texto(`doctor.${comprobado.id}.nombre`),
    semaforo: texto(`doctor.semaforo.${comprobado.semaforo}`),
    detalle: texto(`doctor.${comprobado.id}.${comprobado.caso}.detalle`, comprobado.valores),
    accion: texto(`doctor.${comprobado.id}.${comprobado.caso}.accion`, comprobado.valores),
  };
}

/**
 * @param {Resultado} comprobado
 */
function fila(comprobado) {
  const { nombre, semaforo, detalle, accion } = textosDe(comprobado);
  return crear(
    'li',
    { className: `doctor-fila doctor-${comprobado.semaforo}` },
    crear('span', { className: 'doctor-marca' }),
    crear('p', { className: 'doctor-semaforo', textContent: semaforo }),
    crear('h3', { textContent: nombre }),
    crear('p', { textContent: detalle }),
    crear('p', { className: 'doctor-accion', textContent: `${texto('doctor.que-hacer')} ${accion}` }),
  );
}

function informeEnTexto() {
  if (!ultima) {
    return '';
  }
  const lineas = [
    texto('doctor.informe.cabecera'),
    `${texto('doctor.fecha')} ${fechaEscrita(ultima.cuando)}`,
    `${texto('doctor.version')} ${ultima.version ?? texto('doctor.version.desconocida')}`,
    `${texto('doctor.navegador')} ${navigator.userAgent}`,
    '',
  ];
  for (const comprobado of ultima.resultados) {
    const { nombre, semaforo, detalle, accion } = textosDe(comprobado);
    lineas.push(`[${semaforo}] ${nombre}: ${detalle}`, `  ${texto('doctor.que-hacer')} ${accion}`);
  }
  return lineas.join('\n');
}

function pintar() {
  if (!ultima) {
    return;
  }
  ultima.resultados = ultima.resultados.map((comprobado) =>
    comprobado.id === 'idioma' ? comprobarIdioma(idiomaActual(), navigator.language) : comprobado,
  );
  const { resultados } = ultima;
  const cuantos = (/** @type {string} */ semaforo) =>
    String(resultados.filter((comprobado) => comprobado.semaforo === semaforo).length);
  estado.textContent = texto('doctor.estado.hecho', {
    bien: cuantos('bien'),
    atencion: cuantos('atencion'),
    fallo: cuantos('fallo'),
  });
  fecha.textContent = fechaEscrita(ultima.cuando);
  version.textContent = ultima.version ?? texto('doctor.version.desconocida');
  navegador.textContent = navigator.userAgent;
  lista.replaceChildren(...resultados.map(fila));
  const informe = informeEnTexto();
  textoInforme.textContent = informe;
  correo.hidden = !CONTACTO_PUBLICO.correo;
  ayudaCorreo.hidden = !CONTACTO_PUBLICO.correo;
  if (CONTACTO_PUBLICO.correo) {
    const idioma = idiomaActual() === 'ca' ? 'ca' : 'es';
    const dia = partesLocales(ultima.cuando).dia;
    const asunto = texto('doctor.correo.asunto', {
      fecha: conArticulo(fechaEscrita(ultima.cuando), dia, idioma, 'de'),
    });
    const cuerpo = `${informe}\n\n${texto('doctor.correo.adjunto')}`;
    correo.href = enlaceDeCorreo(CONTACTO_PUBLICO.correo, { asunto, cuerpo }) ?? '';
  } else {
    correo.removeAttribute('href');
  }
  resultadoSeccion.hidden = false;
}

/** @param {Date} cuando */
function diaDeArchivo(cuando) {
  return [cuando.getFullYear(), cuando.getMonth() + 1, cuando.getDate()]
    .map((numero) => String(numero).padStart(2, '0'))
    .join('-');
}

function descargarPdf() {
  const titulo = document.title;
  document.title = texto('doctor.pdf.archivo', { fecha: diaDeArchivo(ultima?.cuando ?? new Date()) });
  globalThis.addEventListener(
    'afterprint',
    () => {
      document.title = titulo;
    },
    { once: true },
  );
  globalThis.print();
}

/**
 * @returns {Promise<void>}
 */
async function comprobar() {
  repetir.disabled = true;
  estado.textContent = texto('doctor.estado.comprobando');
  try {
    const hecho = await comprobarTodo(entornoDelNavegador(), idiomaActual());
    ultima = { cuando: new Date(), ...hecho };
    pintar();
  } finally {
    repetir.disabled = false;
  }
}

repetir.addEventListener('click', comprobar);
descargar.addEventListener('click', descargarPdf);
alCambiarIdioma(pintar);
void comprobar();
