import { crear } from './dom.js';
import { escribir } from './idioma.js';
import { traducible } from './textos.js';

/**
 * @typedef {{ clave: string, porque: string, correcta: boolean }} OpcionDelResultado
 * @typedef {{ enunciado: string, opciones: OpcionDelResultado[], repaso: string, repasoTexto: string }} PreguntaDelResultado
 * @typedef {{ preguntas: PreguntaDelResultado[], resultados: boolean[], elegidas: OpcionDelResultado[] }} Partida
 */
/**
 * @typedef {Object} PiezasDelResultado
 * @property {HTMLElement} elemento
 * @property {ReturnType<typeof crearAnillo>} anillo
 * @property {HTMLElement} titular
 * @property {HTMLElement} cifra
 * @property {HTMLElement} valoracion
 * @property {HTMLElement} cifras
 * @property {HTMLElement} partes
 * @property {HTMLElement} lista
 * @property {HTMLElement} resumen
 * @property {HTMLDetailsElement} revision
 */

const CIEN = 100;
const NIVELES = Object.freeze({ alto: 0.75, medio: 0.5 });
const ANILLO = Object.freeze({ lado: 42, radio: 15.9 });
const SVG = 'http://www.w3.org/2000/svg';
const DURACION_DEL_CONTEO = 900;
const FRENADA = 3;
const CONFETI = Object.freeze({
  piezas: 18,
  distancia: 96,
  alcances: Object.freeze(Object.values({ corto: 0.7, medio: 0.85, largo: 1 })),
  colores: Object.freeze(['--dato-cataluna', '--dato-ue', '--dato-mujeres', '--color-acierto']),
});
const VUELTA = 360;
const CLAVES = Object.freeze({
  titulo: 'entender-ia.desafio.resultado.titulo',
  resultado: 'entender-ia.desafio.resultado',
  deTotal: 'entender-ia.desafio.de-total',
  aciertos: 'entender-ia.desafio.cifras.aciertos',
  fallos: 'entender-ia.desafio.cifras.fallos',
  porcentaje: 'entender-ia.desafio.cifras.porcentaje',
  partes: 'entender-ia.desafio.partes',
  repasar: 'entender-ia.desafio.repasar-parte',
  revision: 'entender-ia.desafio.revision',
  cuentaUna: 'entender-ia.desafio.cuenta.una',
  cuentaVarias: 'entender-ia.desafio.cuenta.varias',
  tuya: 'entender-ia.desafio.marca.tuya',
  correcta: 'entender-ia.desafio.marca.correcta',
  repetir: 'entender-ia.desafio.repetir',
});
const TEXTOS_DEL_NIVEL = Object.freeze({
  pleno: { titular: 'entender-ia.desafio.titular.pleno', valoracion: 'entender-ia.desafio.todas' },
  alto: { titular: 'entender-ia.desafio.titular.alto', valoracion: 'entender-ia.desafio.bien' },
  medio: { titular: 'entender-ia.desafio.titular.medio', valoracion: 'entender-ia.desafio.repasar' },
  bajo: { titular: 'entender-ia.desafio.titular.bajo', valoracion: 'entender-ia.desafio.repasar' },
});

const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** @param {number} aciertos @param {number} total @returns {keyof typeof TEXTOS_DEL_NIVEL} */
function nivelDe(aciertos, total) {
  if (aciertos === total) {
    return 'pleno';
  }
  if (aciertos >= total * NIVELES.alto) {
    return 'alto';
  }
  return aciertos >= total * NIVELES.medio ? 'medio' : 'bajo';
}

function crearAnillo() {
  const { lado, radio } = ANILLO;
  const dibujo = document.createElementNS(SVG, 'svg');
  dibujo.setAttribute('viewBox', `0 0 ${lado} ${lado}`);
  const circulo = (/** @type {string} */ clase) => {
    const c = document.createElementNS(SVG, 'circle');
    for (const [nombre, valor] of Object.entries({
      class: clase,
      cx: lado / 2,
      cy: lado / 2,
      r: radio,
      pathLength: CIEN,
    })) {
      c.setAttribute(nombre, String(valor));
    }
    return c;
  };
  const parte = circulo('desafio-anillo-parte');
  dibujo.append(circulo('desafio-anillo-pista'), parte);
  const numero = crear('strong', { className: 'desafio-anillo-numero', textContent: '0' });
  const de = crear('span', { className: 'desafio-anillo-de' });
  const salva = crear('span', { className: 'desafio-confeti' });
  const figura = crear(
    'div',
    { className: 'desafio-anillo' },
    dibujo,
    crear('span', { className: 'desafio-anillo-centro' }, numero, de),
    salva,
  );
  figura.setAttribute('aria-hidden', 'true');
  return { figura, parte, numero, de, salva };
}

/** @param {HTMLElement} elemento @param {number} hasta */
function contar(elemento, hasta) {
  if (sinMovimiento()) {
    elemento.textContent = String(hasta);
    return;
  }
  const inicio = performance.now();
  const paso = (/** @type {number} */ ahora) => {
    const avance = Math.min(1, (ahora - inicio) / DURACION_DEL_CONTEO);
    elemento.textContent = String(Math.round(hasta * (1 - (1 - avance) ** FRENADA)));
    if (avance < 1) {
      requestAnimationFrame(paso);
    }
  };
  requestAnimationFrame(paso);
}

/** @param {HTMLElement} salva */
function lanzarConfeti(salva) {
  const { piezas, distancia, alcances, colores } = CONFETI;
  salva.replaceChildren(
    ...Array.from({ length: piezas }, (_, i) => {
      const angulo = (i / piezas) * 2 * Math.PI;
      const lejos = distancia * (alcances[i % alcances.length] ?? 1);
      const pieza = crear('span');
      pieza.style.setProperty('--dx', `${Math.cos(angulo) * lejos}px`);
      pieza.style.setProperty('--dy', `${Math.sin(angulo) * lejos}px`);
      pieza.style.setProperty('--giro', `${(i * VUELTA) / piezas}deg`);
      pieza.style.setProperty('--color', `var(${colores[i % colores.length]})`);
      return pieza;
    }),
  );
}

/** @param {string} numero @param {string} clave @param {string} clase */
function cifraDe(numero, clave, clase) {
  return crear(
    'li',
    { className: clase },
    crear('strong', { textContent: numero }),
    escribir(crear('span'), traducible(clave)),
  );
}

/**
 * @param {Partida} partida
 * @returns {HTMLElement[]}
 */
function filasPorParte({ preguntas, resultados }) {
  /** @type {Map<string, { texto: string, resultados: boolean[] }>} */
  const partes = new Map();
  preguntas.forEach(({ repaso, repasoTexto }, i) => {
    const parte = partes.get(repaso) ?? { texto: repasoTexto, resultados: [] };
    parte.resultados.push(resultados[i] ?? false);
    partes.set(repaso, parte);
  });
  return [...partes].map(([id, { texto, resultados: suyos }]) => {
    const aciertos = suyos.filter(Boolean).length;
    const puntos = crear(
      'span',
      { className: 'desafio-puntos' },
      ...suyos.map((bien) => crear('span', { className: bien ? 'es-acierto' : 'es-fallo' })),
    );
    puntos.setAttribute('aria-hidden', 'true');
    const final =
      aciertos < suyos.length
        ? escribir(crear('a', { className: 'desafio-repasar', href: `#${id}` }), traducible(CLAVES.repasar))
        : crear('span', { className: 'desafio-parte-bien', textContent: '✓' });
    return crear(
      'li',
      {},
      escribir(crear('a', { className: 'desafio-parte-nombre', href: `#${id}` }), traducible(texto)),
      puntos,
      escribir(
        crear('span', { className: 'desafio-parte-cuenta' }),
        traducible(CLAVES.resultado, { aciertos, total: suyos.length }),
      ),
      final,
    );
  });
}

/**
 * @param {Partida} partida
 * @returns {HTMLElement[]}
 */
function falladas({ preguntas, resultados, elegidas }) {
  return preguntas.flatMap((pregunta, i) => {
    const elegida = elegidas[i];
    const correcta = pregunta.opciones.find((opcion) => opcion.correcta);
    if (resultados[i] || !elegida || !correcta) {
      return [];
    }
    const linea = (/** @type {string} */ rotulo, /** @type {string} */ clave, /** @type {string} */ clase) =>
      crear(
        'p',
        { className: clase },
        crear('strong', {}, escribir(crear('span'), traducible(rotulo)), ':'),
        ' ',
        escribir(crear('span'), traducible(clave)),
      );
    return [
      crear(
        'li',
        {},
        escribir(crear('p', { className: 'desafio-revision-enunciado' }), traducible(pregunta.enunciado)),
        linea(CLAVES.tuya, elegida.clave, 'es-tuya'),
        linea(CLAVES.correcta, correcta.clave, 'es-buena'),
        escribir(crear('p', { className: 'desafio-revision-porque' }), traducible(correcta.porque)),
      ),
    ];
  });
}

/**
 * @returns {{ elemento: HTMLElement, repetir: HTMLButtonElement, pintar: (partida: Partida) => void }}
 */
export function crearResultado() {
  const anillo = crearAnillo();
  const titulo = escribir(crear('h3', { className: 'desafio-resultado-titulo' }), traducible(CLAVES.titulo));
  const titular = crear('p', { className: 'desafio-titular' });
  const cifra = crear('p', { className: 'solo-lectores' });
  const valoracion = crear('p', { className: 'desafio-valoracion' });
  const cifras = crear('ul', { className: 'desafio-cifras' });
  const partesTitulo = escribir(crear('p', { className: 'desafio-partes-titulo' }), traducible(CLAVES.partes));
  const partes = crear('ul', { className: 'desafio-partes' });
  const resumen = crear('summary');
  const lista = crear('ol');
  const revision = crear('details', { className: 'desafio-revision' }, resumen, lista);
  const repetir = escribir(crear('button', { type: 'button', className: 'boton-accion' }), traducible(CLAVES.repetir));
  const cabeza = crear(
    'div',
    { className: 'desafio-resultado-cabeza' },
    anillo.figura,
    crear('div', { className: 'desafio-resultado-texto' }, titulo, titular, cifra, valoracion, cifras),
  );
  const elemento = crear(
    'div',
    { className: 'desafio-resultado', hidden: true, tabIndex: -1 },
    cabeza,
    partesTitulo,
    partes,
    revision,
    repetir,
  );

  const piezas = { elemento, anillo, titular, cifra, valoracion, cifras, partes, lista, resumen, revision };
  return { elemento, repetir, pintar: (/** @type {Partida} */ partida) => pintarResultado(piezas, partida) };
}

/**
 * @param {PiezasDelResultado} piezas
 * @param {Partida} partida
 */
function pintarResultado(piezas, partida) {
  const { elemento, anillo, titular, cifra, valoracion, cifras, partes, lista, resumen, revision } = piezas;
  const total = partida.preguntas.length;
  const aciertos = partida.resultados.filter(Boolean).length;
  const fallos = total - aciertos;
  const nivel = nivelDe(aciertos, total);
  elemento.classList.toggle('es-pleno', nivel === 'pleno');
  escribir(titular, traducible(TEXTOS_DEL_NIVEL[nivel].titular));
  escribir(valoracion, traducible(TEXTOS_DEL_NIVEL[nivel].valoracion));
  escribir(cifra, traducible(CLAVES.resultado, { aciertos, total }));
  escribir(anillo.de, traducible(CLAVES.deTotal, { total }));
  cifras.replaceChildren(
    cifraDe(String(aciertos), CLAVES.aciertos, 'es-acierto'),
    cifraDe(String(fallos), CLAVES.fallos, 'es-fallo'),
    cifraDe(`${Math.round((aciertos / total) * CIEN)} %`, CLAVES.porcentaje, 'es-porcentaje'),
  );
  partes.replaceChildren(...filasPorParte(partida));
  const filas = falladas(partida);
  lista.replaceChildren(...filas);
  resumen.replaceChildren(
    escribir(crear('span'), traducible(CLAVES.revision)),
    ' ',
    escribir(crear('span'), traducible(fallos === 1 ? CLAVES.cuentaUna : CLAVES.cuentaVarias, { n: fallos })),
  );
  revision.open = false;
  revision.hidden = filas.length === 0;
  const parte = (aciertos / total) * CIEN;
  anillo.parte.setAttribute('stroke-dasharray', `0 ${CIEN}`);
  anillo.numero.textContent = '0';
  anillo.salva.replaceChildren();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => anillo.parte.setAttribute('stroke-dasharray', `${parte} ${CIEN - parte}`));
    contar(anillo.numero, aciertos);
    if (nivel === 'pleno' && !sinMovimiento()) {
      lanzarConfeti(anillo.salva);
    }
  });
}
