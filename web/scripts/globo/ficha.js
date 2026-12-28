import { CODIGO_DE_LA_UE, CODIGO_PROPIO, ESCALAS, esComparable, escalaPara } from '../datos-globales/capitulos.js';
import { distanciaEscrita, numeroEscrito, porcentajeEscrito } from '../datos-globales/cifras.js';
import { barrasConEscala, filaDeComparacion } from '../datos-globales/clasificacion.js';
import { grafico, lineas } from '../datos-globales/dibujo.js';
import { conTexto } from '../datos-globales/ficha.js';
import { bandera } from '../datos-globales/graficos.js';
import { parrafo } from '../datos-globales/seccion.js';
import { anilloConCifra } from '../datos-globales/tarjetas-informe.js';
import { crear } from '../dom.js';
import { escribir } from '../idioma.js';
import { conVersiones, traducible } from '../textos.js';
import { bloquesDeIa } from './datos.js';
import { contenidoDeLaExposicion } from './exposicion.js';

/**
 * @import { DatosGlobales, Territorio, Valor } from '../datos-globales/datos.js'
 * @import { Bloque } from './datos.js'
 * @import { Parte, Traducible } from '../textos.js'
 */

const TITULOS = Object.freeze(['h2', 'h3', 'h4', 'h5', 'h6']);
const ID_DEL_TITULO = 'globo-ficha-titulo';
const NUMERO_DE_GRUPOS = 9;
const GRUPOS = Object.freeze(Array.from({ length: NUMERO_DE_GRUPOS }, (_, indice) => indice + 1));
const BLOQUES_QUE_PUEDEN_FALTAR = Object.freeze(/** @type {const} */ (['personas', 'genero', 'trabajo', 'exposicion']));
/** @param {number} valor */
function deCada100(valor) {
  return numeroEscrito(valor, 0);
}

let senal = /** @type {AbortSignal | undefined} */ (undefined);

/** @param {(ancho: number) => SVGElement} dibujar */
function dibujo(dibujar) {
  return grafico(dibujar, senal ? { signal: senal } : {});
}

const ESCALA_DEL_EMPLEO = Object.freeze({ maximo: 30, paso: 10 });

/**
 * @param {Territorio} territorio
 * @returns {import('../datos-globales/dibujo.js').Papel}
 */
function papelDe({ codigo }) {
  if (codigo === CODIGO_PROPIO) {
    return 'cat';
  }
  return codigo === CODIGO_DE_LA_UE ? 'ue' : 'resto';
}

/** @param {{ fuente: string, tabla: string | null }} indicador */
function fuenteDe({ fuente, tabla }) {
  return tabla ? `${fuente} (${tabla})` : fuente;
}

/**
 * @param {{ titulo: Parte, anio: Parte, nodo: HTMLElement, alternativa?: Parte[], frase: Parte, fuente: string, notas?: Parte[] }} partes
 */
function figuraDeLaFicha({ titulo, anio, nodo, alternativa = [], frase, fuente, notas = [] }) {
  return crear(
    'figure',
    { className: 'dg-figura globo-figura' },
    crear(
      'div',
      { className: 'dg-figura-cabeza' },
      conTexto('p', { className: 'dg-figura-titulo' }, titulo),
      conTexto('p', { className: 'dg-figura-sub' }, anio),
    ),
    nodo,
    ...(alternativa.length ? [parrafo('solo-lectores', alternativa)] : []),
    crear(
      'figcaption',
      { className: 'dg-figura-pie' },
      conTexto('p', { className: 'dg-clave-texto' }, frase),
      conTexto('p', { className: 'globo-fuente' }, traducible('datos-globales.fuente', { fuente })),
      ...notas.map((nota) => conTexto('p', { className: 'globo-dato-nota' }, nota)),
    ),
  );
}

/**
 * @param {{nombre: Parte, valor: number | null}[]} filas
 * @param {{maximo: number, paso: number}} base
 */
function barrasDeLaFicha(filas, base) {
  const { maximo } = escalaPara(
    base,
    filas.flatMap(({ valor }) => (valor === null ? [] : [valor])),
  );
  const lista = crear(
    'ul',
    { className: 'dg-comparacion-barras' },
    ...filas.map(({ nombre, valor }) => filaDeComparacion(nombre, valor, porcentajeEscrito, maximo)),
  );
  return barrasConEscala(lista, maximo, 'porcentaje');
}

/** @param {string} etiqueta @param {Traducible} titulo @param {HTMLElement[]} contenido */
function tarjeta(etiqueta, titulo, contenido) {
  const ficha = crear(
    'article',
    { className: 'globo-dato' },
    conTexto(/** @type {'h4'} */ (etiqueta), { className: 'globo-dato-titulo' }, titulo),
    ...contenido,
  );
  ficha.dataset.tema = titulo.clave.replace(/^globo\.ficha\./u, '').replace(/\.titulo$/u, '');
  return ficha;
}

/**
 * @param {Bloque} bloque
 * @param {string} clave
 * @param {import('../textos.js').Valores} [valores]
 */
function textoDe(bloque, clave, valores = {}) {
  return traducible(`globo.ficha.${bloque.clave}.${clave}`, valores);
}

/**
 * @param {{ titulo: Parte, papel: import('../datos-globales/dibujo.js').Papel, nombre: Parte,
 *   puntos: { anio: number, valor: number }[], ocultos: number[], base: { maximo: number, paso: number }, fuente: string,
 *   notas: Parte[], frase: Parte }} linea
 */
function figuraDeLinea({ titulo, papel, nombre, puntos, ocultos, base, fuente, notas, frase }) {
  const primero = /** @type {{ anio: number }} */ (puntos[0]);
  const ultimo = /** @type {{ anio: number }} */ (puntos.at(-1));
  const escala = escalaPara(
    base,
    puntos.map(({ valor }) => valor),
  );
  const series = [{ papel, nombre, puntos, ocultos, protagonista: true }];
  return figuraDeLaFicha({
    titulo,
    anio: traducible('globo.ficha.anios-grafico', { desde: String(primero.anio), hasta: String(ultimo.anio) }),
    nodo: dibujo(lineas({ series, desde: primero.anio, hasta: ultimo.anio, escala, compacta: true })).nodo,
    alternativa: [
      traducible('datos-globales.alternativa.cifra', {
        territorio: nombre,
        cifra: puntos.map(({ anio, valor }) => `${anio}, ${numeroEscrito(valor)}`).join('; '),
      }),
    ],
    fuente,
    notas,
    frase,
  });
}

/**
 * @param {import('./datos.js').BloqueDeSerie} bloque
 * @param {Territorio} territorio
 * @param {string} etiqueta
 */
function deSerie(bloque, territorio, etiqueta) {
  const { serie, indicador } = bloque;
  const ultima = /** @type {Valor} */ (serie.at(-1));
  const titulo = bloque.clave === 'nacional-personas' ? conVersiones(indicador.nombre) : textoDe(bloque, 'grafico');
  const puntos = serie.filter(esComparable).map(({ anio, valor }) => ({ anio, valor }));
  const ocultos = serie.filter((valor) => !esComparable(valor)).map(({ anio }) => anio);
  const [primero] = puntos;
  const papel = papelDe(territorio);
  const base = bloque.clave === 'empresas' ? ESCALAS.empresas : ESCALAS.personas;
  const notas = ocultos.length ? [traducible('globo.ficha.no-comparable', { anios: ocultos.join(', ') })] : [];
  const fuente = fuenteDe(indicador);
  const nombre = conVersiones(territorio.nombre);
  const frase = textoDe(bloque, 'frase', { n: deCada100(ultima.valor), anio: String(ultima.anio) });
  const grafica =
    primero && puntos.length > 1
      ? figuraDeLinea({ titulo, papel, nombre, puntos, ocultos, base, fuente, notas, frase })
      : figuraDeLaFicha({
          titulo,
          fuente,
          notas,
          frase,
          anio: traducible('globo.ficha.anio-grafico', { anio: String(ultima.anio) }),
          nodo: barrasDeLaFicha([{ nombre, valor: ultima.valor }], base),
        });
  return tarjeta(etiqueta, textoDe(bloque, 'titulo'), [grafica]);
}

/**
 * @param {import('./datos.js').BloquePersonas} bloque
 * @param {string} etiqueta
 */
function dePersonas(bloque, etiqueta) {
  const { total, trabajo } = bloque;
  const valores = { n: deCada100(total.valor), anio: String(total.anio) };
  const frase = trabajo
    ? textoDe(bloque, 'frase-trabajo', { ...valores, trabajo: deCada100(trabajo.valor) })
    : textoDe(bloque, 'frase', valores);
  const proporcion = (/** @type {string} */ uso, /** @type {number} */ valor) =>
    crear('li', {}, anilloConCifra(valor, '%'), conTexto('span', {}, traducible(`globo.ficha.${uso}`)));
  const usos = crear(
    'ul',
    { className: 'globo-proporciones' },
    proporcion('cualquier-uso', total.valor),
    ...(trabajo ? [proporcion('para-trabajar', trabajo.valor)] : []),
  );
  const graficos = [
    figuraDeLaFicha({
      titulo: textoDe(bloque, 'grafico'),
      anio: traducible('globo.ficha.anio-grafico', { anio: String(total.anio) }),
      nodo: usos,
      frase,
      fuente: fuenteDe(bloque.indicador),
    }),
  ];
  return tarjeta(etiqueta, textoDe(bloque, 'titulo'), graficos);
}

/**
 * @param {import('./datos.js').Par} par
 * @param {number} maximo
 */
function parejaPorSexo(par, maximo) {
  const filas = crear(
    'ul',
    { className: 'dg-comparacion-barras' },
    filaDeComparacion(traducible('datos-globales.genero.mujeres'), par.mujeres.valor, porcentajeEscrito, maximo),
    filaDeComparacion(traducible('datos-globales.genero.hombres'), par.hombres.valor, porcentajeEscrito, maximo),
  );
  return crear(
    'li',
    { className: 'globo-par' },
    crear(
      'div',
      { className: 'globo-par-cabecera' },
      conTexto('strong', {}, traducible(`globo.ficha.${par.uso}`)),
      conTexto(
        'span',
        {},
        traducible('globo.ficha.genero.diferencia', { puntos: distanciaEscrita(par.hombres.valor, par.mujeres.valor) }),
      ),
    ),
    filas,
  );
}

/** @param {import('./datos.js').BloqueGenero} bloque @param {string} etiqueta */
function deGenero(bloque, etiqueta) {
  const { pares } = bloque;
  const [primero] = /** @type {[import('./datos.js').Par]} */ (pares);
  const { mujeres, hombres } = primero;
  const { maximo } = escalaPara(
    ESCALAS.personas,
    pares.flatMap((par) => [par.mujeres.valor, par.hombres.valor]),
  );
  const lista = crear('ul', { className: 'globo-pares' }, ...pares.map((par) => parejaPorSexo(par, maximo)));
  const frase = textoDe(bloque, primero.uso === 'para-trabajar' ? 'frase-solo-trabajo' : 'frase', {
    a: deCada100(mujeres.valor),
    b: deCada100(hombres.valor),
    anio: String(mujeres.anio),
  });
  const grafica = figuraDeLaFicha({
    titulo: textoDe(bloque, 'grafico'),
    anio: traducible('globo.ficha.anio-grafico', { anio: String(mujeres.anio) }),
    nodo: barrasConEscala(lista, maximo, 'porcentaje'),
    frase,
    fuente: fuenteDe(bloque.indicador),
    notas: [traducible('globo.ficha.genero.nota')],
  });
  return tarjeta(etiqueta, textoDe(bloque, 'titulo'), [grafica]);
}

/**
 * @param {import('./datos.js').BloqueTrabajo} bloque
 * @param {string} etiqueta
 */
function deTrabajo(bloque, etiqueta) {
  const { noManual, manual, tic } = bloque;
  const frase = textoDe(bloque, 'frase', {
    a: deCada100(noManual.valor),
    b: deCada100(manual.valor),
    anio: String(noManual.anio),
  });
  const filas = [
    { nombre: textoDe(bloque, 'no-manual'), valor: noManual.valor },
    { nombre: textoDe(bloque, 'manual'), valor: manual.valor },
    ...(tic ? [{ nombre: textoDe(bloque, 'tic'), valor: tic.valor }] : []),
  ];
  const graficos = [
    figuraDeLaFicha({
      titulo: textoDe(bloque, 'grafico'),
      anio: traducible('globo.ficha.anio-grafico', { anio: String(noManual.anio) }),
      nodo: barrasDeLaFicha(filas, ESCALAS.personas),
      frase,
      fuente: fuenteDe(bloque.indicador),
    }),
  ];
  return tarjeta(etiqueta, textoDe(bloque, 'titulo'), graficos);
}

/** @param {Bloque} bloque @param {Territorio} territorio @param {string} etiqueta */
function pintarBloque(bloque, territorio, etiqueta) {
  if (bloque.clave === 'personas') {
    return dePersonas(bloque, etiqueta);
  }
  if (bloque.clave === 'genero') {
    return deGenero(bloque, etiqueta);
  }
  if (bloque.clave === 'trabajo') {
    return deTrabajo(bloque, etiqueta);
  }
  if (bloque.clave === 'exposicion') {
    return tarjeta(etiqueta, textoDe(bloque, 'titulo'), [figuraDeLaFicha(contenidoDeLaExposicion(bloque))]);
  }
  return deSerie(bloque, territorio, etiqueta);
}

/** @param {Bloque} bloque */
function anioDe(bloque) {
  if (bloque.clave === 'personas') {
    return bloque.total.anio;
  }
  if (bloque.clave === 'genero') {
    return bloque.pares[0]?.mujeres.anio ?? 0;
  }
  if (bloque.clave === 'trabajo') {
    return bloque.noManual.anio;
  }
  if (bloque.clave === 'exposicion') {
    return bloque.alta.cifra.anio;
  }
  return bloque.serie.at(-1)?.anio ?? 0;
}

/**
 * @param {DatosGlobales} datos
 * @param {Territorio} territorio
 */
function gruposDelEmpleo(datos, territorio) {
  const ultimo = (/** @type {string} */ id) => territorio.valores.find((uno) => uno.indicador === id) ?? null;
  return GRUPOS.flatMap((grupo) => {
    const deEmpleo = datos.indicadores.find((uno) => uno.id === `empleo-isco-${grupo}`);
    const [empleo, mujeres] = [ultimo(`empleo-isco-${grupo}`), ultimo(`mujeres-isco-${grupo}`)];
    const corto = traducible(`globo.ficha.empleo.grupo.${grupo}`);
    return empleo && deEmpleo ? [{ corto, empleo, mujeres, deEmpleo }] : [];
  }).sort((a, b) => b.empleo.valor - a.empleo.valor);
}

/**
 * @param {DatosGlobales} datos
 * @param {Territorio} territorio
 * @param {string} etiqueta
 * @returns {HTMLElement[]}
 */
function tarjetasDelEmpleo(datos, territorio, etiqueta) {
  const filas = gruposDelEmpleo(datos, territorio);
  const [mayor] = filas;
  if (!mayor) {
    return [];
  }
  const anio = mayor.empleo.anio;
  const fuente = fuenteDe(mayor.deEmpleo);
  const resumen = traducible('globo.ficha.empleo.resumen', {
    grupo: mayor.corto,
    n: deCada100(mayor.empleo.valor),
    anio: String(anio),
  });
  const delAnio = traducible('globo.ficha.anio-grafico', { anio: String(anio) });
  const grupos = tarjeta(etiqueta, traducible('globo.ficha.empleo.grupos'), [
    figuraDeLaFicha({
      titulo: traducible('globo.ficha.empleo.grafico'),
      anio: delAnio,
      fuente,
      frase: resumen,
      nodo: barrasDeLaFicha(
        filas.map(({ corto, empleo }) => ({ nombre: corto, valor: empleo.valor })),
        ESCALA_DEL_EMPLEO,
      ),
    }),
  ]);
  const primera = filas.find(({ mujeres }) => mujeres !== null);
  if (!primera?.mujeres) {
    return [grupos];
  }
  const mujeres = tarjeta(etiqueta, traducible('globo.ficha.empleo.mujeres.titulo'), [
    figuraDeLaFicha({
      titulo: traducible('globo.ficha.empleo.mujeres'),
      anio: delAnio,
      fuente,
      nodo: barrasDeLaFicha(
        filas.map(({ corto, mujeres: valor }) => ({ nombre: corto, valor: valor?.valor ?? null })),
        ESCALAS.opinion,
      ),
      frase: traducible('globo.ficha.empleo.mujeres.resumen', {
        grupo: primera.corto,
        cifra: porcentajeEscrito(primera.mujeres.valor),
      }),
    }),
  ]);
  return [grupos, mujeres];
}

/** @param {Bloque[]} bloques @param {Territorio} territorio */
function resumenDeLaFicha(bloques, territorio) {
  const empleo = territorio.valores.filter(({ indicador }) => indicador.startsWith('empleo-isco-'));
  const anios = [...bloques.map(anioDe), ...empleo.slice(0, 1).map(({ anio }) => anio)].filter((anio) => anio > 0);
  const fuentes = [
    ...new Set([...bloques.map(({ indicador }) => indicador.fuente), ...(empleo.length ? ['OIT (ILOSTAT)'] : [])]),
  ];
  return { desde: Math.min(...anios), hasta: Math.max(...anios), fuentes: fuentes.join(', ') };
}

/**
 * @param {Territorio} territorio
 * @param {Bloque[]} bloques
 * @param {string} etiqueta
 */
function cabeceraDe(territorio, bloques, etiqueta) {
  const imagen = bandera(territorio.codigo, { delJuego: true });
  const titulo = crear(/** @type {'h2'} */ (etiqueta), {
    id: ID_DEL_TITULO,
    className: 'globo-ficha-titulo',
    tabIndex: -1,
  });
  titulo.append(...(imagen ? [imagen] : []), escribir(crear('span'), conVersiones(territorio.nombre)));
  const { desde, hasta, fuentes } = resumenDeLaFicha(bloques, territorio);
  const cabecera = crear(
    'header',
    { className: 'globo-ficha-cabecera' },
    conTexto(
      'p',
      { className: 'antetitulo' },
      traducible(territorio.tipo === 'region' ? 'globo.ficha.antetitulo-region' : 'globo.ficha.antetitulo'),
    ),
    titulo,
  );
  if (Number.isFinite(desde)) {
    const anios =
      desde === hasta ? String(desde) : traducible('globo.ficha.anios', { desde: String(desde), hasta: String(hasta) });
    cabecera.append(
      conTexto('p', { className: 'globo-ficha-datos' }, traducible('globo.ficha.datos', { anios, fuentes })),
    );
  }
  return { cabecera, titulo };
}

/**
 * @param {Territorio} territorio
 * @param {Bloque[]} bloques
 * @param {boolean} conEmpleo
 * @param {string} etiqueta
 * @returns {HTMLElement[]}
 */
function sinDato(territorio, bloques, conEmpleo, etiqueta) {
  if (territorio.tipo !== 'region') {
    return [];
  }
  const tiene = new Set(bloques.map(({ clave }) => clave));
  const faltan = [
    ...BLOQUES_QUE_PUEDEN_FALTAR.filter((clave) => !tiene.has(clave)).map((clave) => `globo.ficha.${clave}.titulo`),
    ...(conEmpleo ? [] : ['globo.ficha.empleo.titulo']),
  ];
  if (!faltan.length) {
    return [];
  }
  const nombre = conVersiones(territorio.nombre);
  const lista = crear(
    'ul',
    { className: 'globo-sin-dato' },
    ...faltan.map((clave) => conTexto('li', {}, traducible(clave))),
  );
  const nota = conTexto('p', { className: 'globo-dato-nota' }, traducible('globo.ficha.sin-dato.nota'));
  return [tarjeta(etiqueta, traducible('globo.ficha.sin-dato.titulo', { territorio: nombre }), [lista, nota])];
}

/**
 * @typedef {{ arranque: HTMLElement, resto: HTMLElement }} Sitios
 */

/**
 * @param {Sitios & { signal?: AbortSignal }} sitios
 * @param {DatosGlobales} datos
 * @param {Territorio} territorio
 * @param {2 | 3 | 4} nivel
 * @returns {HTMLElement}
 */
export function pintarFicha({ arranque, resto, signal }, datos, territorio, nivel) {
  senal = signal;
  const [deTitulo, deApartado, deBloque = 'h6'] = TITULOS.slice(nivel - 2, nivel + 1);
  const bloques = bloquesDeIa(datos, territorio);
  const { cabecera, titulo } = cabeceraDe(territorio, bloques, deTitulo ?? 'h2');
  const apartado = (/** @type {Parte} */ texto) =>
    conTexto(/** @type {'h3'} */ (deApartado), { className: 'globo-ficha-apartado' }, texto);
  const tarjetas = bloques.map((bloque) => pintarBloque(bloque, territorio, deBloque));
  const ia = apartado(traducible('globo.panel.ia', { territorio: conVersiones(territorio.nombre) }));
  arranque.replaceChildren(cabecera);
  const empleo = tarjetasDelEmpleo(datos, territorio, deBloque);
  const delEmpleo = crear(
    'section',
    { className: 'globo-empleo' },
    apartado(traducible('globo.ficha.empleo.titulo')),
    crear('div', { className: 'globo-tarjetas' }, ...empleo),
  );
  const faltan = sinDato(territorio, bloques, empleo.length > 0, deBloque);
  const deIa = crear(
    'section',
    { className: 'globo-ia' },
    ia,
    crear('div', { className: 'globo-tarjetas' }, ...tarjetas, ...faltan),
  );
  resto.replaceChildren(...(tarjetas.length || faltan.length ? [deIa] : []), ...(empleo.length ? [delEmpleo] : []));
  return titulo;
}
