import { crear } from '../dom.js';
import { resolver } from '../textos.js';
import { numeroEscrito, porcentajeEscrito } from './cifras.js';
import { conTexto } from './ficha.js';
import { DECIMAS_DE_PORCENTAJE, ladoDeLasCifras, ORDEN_DE_DIBUJO, seUnen } from './graficos.js';

export { ANCHO_SIN_MEDIDA, grafico } from './grafico-adaptable.js';

/**
 * @import { Parte } from '../textos.js'
 * @typedef {'cat' | 'ue' | 'esp' | 'resto'} Papel
 * @typedef {{ maximo: number, paso: number }} Escala
 * @typedef {{ papel: Papel, nombre: Parte, detalle: Parte | null, valor: number }} FilaDeBarra
 * @typedef {{ filas: FilaDeBarra[], escala: Escala, referencia: { valor: number, rotulo: Parte } | null,
 *   opinion: boolean, decimales: number }} Barras
 * @typedef {{ anio: number, valor: number }} Punto
 * @typedef {{ papel: Papel, nombre: Parte, puntos: Punto[], ocultos: number[], protagonista: boolean }} Serie
 * @typedef {{ series: Serie[], desde: number, hasta: number, escala: Escala, compacta?: boolean }} Lineas
 * @typedef {{ papel: Papel, nombre: Parte, valores: ReadonlyMap<number, number> }} FilaAnual
 */

const SVG = 'http://www.w3.org/2000/svg';
const ANCHO_DE_LETRA = 0.56;
const LETRA = Object.freeze({ texto: 13, eje: 12 });
const MARCAS_JUNTAS = 40;
const MEDIA_LETRA = 4.5;

const MEDIDAS = Object.freeze({
  ejes: Object.freeze({ debajo: 16, marcasSinSaltar: 6 }),
  barras: Object.freeze({
    estrecho: 460,
    nombresMinimo: 84,
    nombres: 0.42,
    hueco: 12,
    cifra: 58,
    fila: 36,
    filaDoble: 48,
    barra: 10,
    arriba: 8,
    arribaConReferencia: 30,
    abajo: 26,
    rejillaSobre: 4,
    cifraAparte: 6,
    holgura: 3,
    rayaSobre: 8,
    rotuloSobre: 13,
    rotuloAparte: 4,
  }),
  lineas: Object.freeze({
    estrecho: 520,
    izquierda: 34,
    derecha: 134,
    derechaEstrecho: 106,
    arriba: 34,
    abajo: 30,
    alto: 360,
    altoEstrecho: 300,
    altoFicha: 200,
    derechaFicha: 68,
    separacion: 16,
    radio: 4.5,
    radioOtro: 3.5,
    sobre: 10,
    bajo: 18,
    lado: 8,
    marca: 5,
    aniosSinSaltar: 4,
    margenDelEje: 16,
    numerosDelEje: 8,
    unidadSobre: 6,
    rejillaDespues: 8,
  }),
});
/**
 * @param {string} etiqueta
 * @param {Record<string, string | number>} atributos
 * @param {string} [texto]
 * @returns {SVGElement}
 */
export function s(etiqueta, atributos, texto) {
  const elemento = /** @type {SVGElement} */ (document.createElementNS(SVG, etiqueta));
  for (const [nombre, valor] of Object.entries(atributos)) {
    elemento.setAttribute(nombre, String(valor));
  }
  if (texto !== undefined) {
    elemento.textContent = texto;
  }
  return elemento;
}

/** @param {number} valor @returns {number} */
function d(valor) {
  return Math.round(valor * 10) / 10;
}

/**
 * @param {number} ancho
 * @param {number} alto
 * @param {string} clase
 * @returns {SVGElement}
 */
function lienzo(ancho, alto, clase) {
  return s('svg', {
    class: `dg-svg ${clase}`,
    width: ancho,
    height: d(alto),
    viewBox: `0 0 ${ancho} ${d(alto)}`,
    'aria-hidden': 'true',
    focusable: 'false',
  });
}

/** @param {string} texto @param {number} [cuerpo] */
export function anchoDe(texto, cuerpo = LETRA.texto) {
  return texto.length * cuerpo * ANCHO_DE_LETRA;
}

/**
 * @param {string} texto
 * @param {number} maximo
 * @returns {string[]}
 */
export function partir(texto, maximo) {
  if (anchoDe(texto) <= maximo || !texto.includes(' ')) {
    return [texto];
  }
  const mitad = texto.length / 2;
  const espacios = [...texto.matchAll(/ /g)].map(({ index }) => index);
  const corte = espacios.reduce((mejor, i) => (Math.abs(i - mitad) < Math.abs(mejor - mitad) ? i : mejor));
  return [texto.slice(0, corte), texto.slice(corte + 1)];
}

/** @param {Papel | 'meta'} papel */
function claseDeTexto(papel) {
  if (papel === 'cat') {
    return 't-cat';
  }
  return papel === 'ue' ? 't-ue' : 't-dato';
}

/** @param {Escala} escala @returns {number[]} */
export function marcasDe({ maximo, paso }) {
  return Array.from({ length: Math.round(maximo / paso) + 1 }, (_, i) => i * paso);
}

/**
 * @param {SVGElement} svg
 * @param {{ x: (valor: number) => number, escala: Escala, arriba: number, abajo: number, unidad: string,
 *   saltar: boolean }} eje
 */
function rejillaVertical(svg, { x, escala, arriba, abajo, unidad, saltar }) {
  const marcas = marcasDe(escala);
  const juntas = x(escala.paso) - x(0) < MARCAS_JUNTAS;
  marcas.forEach((marca, i) => {
    svg.append(
      s('line', { x1: d(x(marca)), x2: d(x(marca)), y1: arriba, y2: abajo, class: i ? 'rejilla' : 'eje-cero' }),
    );
    const ultima = marcas.length - 1;
    const sinRotulo = i < ultima && (i % 2 === 1 || (i === ultima - 1 && ultima % 2 === 1));
    if ((saltar || juntas) && sinRotulo) {
      return;
    }
    const rotulo = i === marcas.length - 1 && unidad ? `${numeroEscrito(marca, 0)}${unidad}` : numeroEscrito(marca, 0);
    svg.append(
      s('text', { x: d(x(marca)), y: abajo + MEDIDAS.ejes.debajo, 'text-anchor': 'middle', class: 'eje' }, rotulo),
    );
  });
}

/**
 * @param {string[][]} lineas
 * @param {string[]} detalles
 * @param {number} ancho
 * @returns {number}
 */
function columnaDeNombres(lineas, detalles, ancho) {
  const m = MEDIDAS.barras;
  const mayor = Math.max(
    0,
    ...lineas.flat().map((linea) => anchoDe(linea)),
    ...detalles.map((detalle) => anchoDe(detalle, LETRA.eje)),
  );
  return Math.min(ancho * m.nombres, Math.max(m.nombresMinimo, mayor + m.hueco));
}

/**
 * @param {SVGElement} svg
 * @param {{ lineas: string[], detalle: string, papel: Papel | 'meta', y: number }} nombre
 */
function nombreDeFila(svg, { lineas, detalle, papel, y }) {
  const todas = [...lineas, ...(detalle ? [detalle] : [])];
  const salto = LETRA.texto + 2;
  const primera = y + MEDIA_LETRA - ((todas.length - 1) * salto) / 2;
  lineas.forEach((linea, i) => {
    svg.append(s('text', { x: 0, y: d(primera + i * salto), class: claseDeTexto(papel) }, linea));
  });
  if (detalle) {
    svg.append(s('text', { x: 0, y: d(primera + lineas.length * salto), class: 'eje' }, detalle));
  }
}

/**
 * @param {SVGElement} svg
 * @param {{ x: number, arriba: number, abajo: number, rotulo: string, ancho: number }} raya
 */
function rayaDeReferencia(svg, { x, arriba, abajo, rotulo, ancho }) {
  const m = MEDIDAS.barras;
  svg.append(s('line', { x1: d(x), x2: d(x), y1: arriba - m.rayaSobre, y2: abajo, class: 'raya-ue' }));
  const cabe = x + anchoDe(rotulo) + m.hueco <= ancho;
  svg.append(
    s(
      'text',
      {
        x: d(cabe ? x + m.rotuloAparte : x - m.rotuloAparte),
        y: arriba - m.rotuloSobre,
        'text-anchor': cabe ? 'start' : 'end',
        class: 't-ue',
      },
      rotulo,
    ),
  );
}

/**
 * @param {FilaDeBarra[]} filas
 * @param {number} ancho
 * @returns {{ lineas: string[][], detalles: string[], izquierda: number, fila: number }}
 */
function disposicionDeBarras(filas, ancho) {
  const m = MEDIDAS.barras;
  const nombres = filas.map(({ nombre }) => resolver(nombre));
  const maximoDelNombre = ancho * m.nombres - m.hueco;
  const lineas = nombres.map((nombre) => partir(nombre, maximoDelNombre));
  const detalles = filas.map(({ detalle }) => (detalle ? resolver(detalle) : ''));
  const izquierda = columnaDeNombres(lineas, detalles, ancho);
  const doble = lineas.some((linea, i) => linea.length + (detalles[i] ? 1 : 0) > 1);
  return { lineas, detalles, izquierda, fila: doble ? m.filaDoble : m.fila };
}

/**
 * @param {SVGElement} svg
 * @param {{ papel: Papel, valor: number, y: number, x: (valor: number) => number, xReferencia: number, finDePista: number,
 *   lineas: string[], detalle: string, decimales: number, opinion: boolean }} fila
 */
function filaDeBarra(svg, { papel, valor, y, x, xReferencia, finDePista, lineas, detalle, decimales, opinion }) {
  const m = MEDIDAS.barras;
  const texto = numeroEscrito(valor, decimales);
  const xTexto = finDePista + m.cifraAparte;
  const pisa = xTexto - m.holgura <= xReferencia && xReferencia <= xTexto + anchoDe(texto) + 2;
  nombreDeFila(svg, { lineas, detalle, papel, y: y + m.barra / 2 });
  svg.append(s('rect', { x: d(x(0)), y: d(y), width: d(finDePista - x(0)), height: m.barra, class: 'pista' }));
  const clase = opinion ? `barra c-${papel} b-opinion` : `barra c-${papel}`;
  svg.append(s('rect', { x: d(x(0)), y: d(y), width: d(Math.max(0, x(valor) - x(0))), height: m.barra, class: clase }));
  svg.append(
    s(
      'text',
      {
        x: d(pisa ? xReferencia + m.cifraAparte : xTexto),
        y: d(y + m.barra / 2 + MEDIA_LETRA),
        class: claseDeTexto(papel),
      },
      texto,
    ),
  );
}

/**
 * @param {Barras} barras
 * @returns {(ancho: number) => SVGElement}
 */
export function barras({ filas, escala, referencia, opinion, decimales }) {
  return (ancho) => {
    const m = MEDIDAS.barras;
    const { lineas, detalles, izquierda, fila } = disposicionDeBarras(filas, ancho);
    const arriba = referencia ? m.arribaConReferencia : m.arriba;
    const abajo = arriba + filas.length * fila;
    const alto = abajo + m.abajo;
    const x = (/** @type {number} */ valor) =>
      izquierda + (Math.min(valor, escala.maximo) / escala.maximo) * (ancho - izquierda - m.cifra);
    const svg = lienzo(ancho, alto, opinion ? 'dg-barras-svg dg-opinion-svg' : 'dg-barras-svg');
    rejillaVertical(svg, {
      x,
      escala,
      arriba: arriba - m.rejillaSobre,
      abajo,
      unidad: ' %',
      saltar: ancho < m.estrecho && marcasDe(escala).length > MEDIDAS.ejes.marcasSinSaltar,
    });
    const xReferencia = referencia ? x(referencia.valor) : Number.NaN;
    const finDePista = x(escala.maximo);
    filas.forEach(({ papel, valor }, i) => {
      const y = arriba + i * fila + (fila - m.barra) / 2;
      const [lineasDeFila, detalle] = [lineas[i] ?? [], detalles[i] ?? ''];
      filaDeBarra(svg, {
        papel,
        valor,
        y,
        x,
        xReferencia,
        finDePista,
        lineas: lineasDeFila,
        detalle,
        decimales,
        opinion,
      });
    });
    if (referencia) {
      rayaDeReferencia(svg, { x: x(referencia.valor), arriba, abajo, rotulo: resolver(referencia.rotulo), ancho });
    }
    return svg;
  };
}

/**
 * @param {SVGElement} svg
 * @param {{ x: (anio: number) => number, y: (valor: number) => number, desde: number, hasta: number, escala: Escala,
 *   fin: number, estrecho: boolean }} ejes
 */
function ejesDeLaEvolucion(svg, { x, y, desde, hasta, escala, fin, estrecho }) {
  const m = MEDIDAS.lineas;
  for (const [i, marca] of marcasDe(escala).entries()) {
    svg.append(
      s('line', { x1: m.izquierda, x2: d(fin), y1: d(y(marca)), y2: d(y(marca)), class: i ? 'rejilla' : 'eje-cero' }),
    );
    svg.append(
      s(
        'text',
        { x: m.izquierda - m.numerosDelEje, y: d(y(marca) + MEDIA_LETRA), 'text-anchor': 'end', class: 'eje' },
        numeroEscrito(marca, 0),
      ),
    );
  }
  svg.append(
    s(
      'text',
      {
        x: m.izquierda - m.numerosDelEje,
        y: d(y(escala.maximo) - m.sobre - m.unidadSobre),
        'text-anchor': 'end',
        class: 'eje',
      },
      '%',
    ),
  );
  const saltar = estrecho && hasta - desde > m.aniosSinSaltar;
  for (let anio = desde; anio <= hasta; anio++) {
    svg.append(s('line', { x1: d(x(anio)), x2: d(x(anio)), y1: d(y(0)), y2: d(y(0) + m.marca), class: 'eje-cero' }));
    if (!saltar || (anio - desde) % 2 === 0 || anio === hasta) {
      svg.append(
        s(
          'text',
          { x: d(x(anio)), y: d(y(0) + m.marca + MEDIDAS.ejes.debajo), 'text-anchor': 'middle', class: 'eje' },
          String(anio),
        ),
      );
    }
  }
}

/**
 * @param {SVGElement} svg
 * @param {{ puntos: Punto[], ocultos: number[], clase: string }} serie
 * @param {{ x: (anio: number) => number, y: (valor: number) => number }} ejes
 */
function tramosDeSerie(svg, { puntos, ocultos, clase }, { x, y }) {
  puntos.slice(1).forEach((punto, i) => {
    const anterior = /** @type {Punto} */ (puntos[i]);
    if (seUnen(anterior, punto, ocultos)) {
      svg.append(
        s('line', {
          x1: d(x(anterior.anio)),
          y1: d(y(anterior.valor)),
          x2: d(x(punto.anio)),
          y2: d(y(punto.valor)),
          class: clase,
        }),
      );
    }
  });
}

/**
 * @param {SVGElement} svg
 * @param {{ papel: Papel, anio: number, valor: number, primero: boolean }} cifra
 * @param {{ x: (anio: number) => number, y: (valor: number) => number,
 *   lado: (papel: Papel, anio: number, valor: number) => 'encima' | 'debajo' }} ejes
 */
function cifraDeUnAnio(svg, { papel, anio, valor, primero }, { x, y, lado }) {
  const m = MEDIDAS.lineas;
  const encima = lado(papel, anio, valor) === 'encima';
  const aLaIzquierda = encima && !primero;
  svg.append(
    s(
      'text',
      {
        x: d(x(anio) + (aLaIzquierda ? -m.lado : m.lado)),
        y: d(y(valor) + (encima ? -m.sobre : m.bajo)),
        'text-anchor': aLaIzquierda ? 'end' : 'start',
        class: claseDeTexto(papel),
      },
      numeroEscrito(valor),
    ),
  );
}

/**
 * @param {SVGElement} svg
 * @param {Serie} serie
 * @param {{ x: (anio: number) => number, y: (valor: number) => number,
 *   lado: (papel: Papel, anio: number, valor: number) => 'encima' | 'debajo' }} ejes
 */
function dibujarSerie(svg, { papel, puntos, ocultos, protagonista }, ejes) {
  const { x, y } = ejes;
  const m = MEDIDAS.lineas;
  const clase = protagonista ? `linea c-${papel} l-protagonista` : `linea c-${papel}`;
  tramosDeSerie(svg, { puntos, ocultos, clase }, ejes);
  const rotulada = papel === 'cat' || papel === 'ue' || protagonista;
  for (const [i, { anio, valor }] of puntos.entries()) {
    svg.append(
      s('circle', { cx: d(x(anio)), cy: d(y(valor)), r: rotulada ? m.radio : m.radioOtro, class: `punto c-${papel}` }),
    );
    if (rotulada && i < puntos.length - 1) {
      cifraDeUnAnio(svg, { papel, anio, valor, primero: i === 0 }, ejes);
    }
  }
}

/**
 * @param {SVGElement} svg
 * @param {{ papel: Papel, y: number, x: number, texto: string }[]} finales
 * @param {{ arriba: number, abajo: number }} limites
 */
function etiquetasFinales(svg, finales, { arriba, abajo }) {
  const m = MEDIDAS.lineas;
  const orden = finales.map((final) => ({ ...final, yDelPunto: final.y })).sort((a, b) => a.y - b.y);
  orden.forEach((final, i) => {
    const anterior = orden[i - 1];
    final.y = Math.max(final.y, anterior ? anterior.y + m.separacion : arriba);
  });
  const exceso = (orden.at(-1)?.y ?? 0) - abajo;
  for (const final of orden) {
    final.y -= Math.max(0, exceso);
    if (Math.abs(final.y - final.yDelPunto) > 2) {
      svg.append(
        s('line', {
          x1: d(final.x + m.radioOtro),
          y1: d(final.yDelPunto),
          x2: d(final.x + m.lado),
          y2: d(final.y),
          class: `conector c-${final.papel}`,
        }),
      );
    }
    svg.append(
      s(
        'text',
        { x: d(final.x + m.lado + 2), y: d(final.y + MEDIA_LETRA), class: claseDeTexto(final.papel) },
        final.texto,
      ),
    );
  }
}

/**
 * @param {boolean} compacta
 * @param {boolean} estrecho
 */
function marcoDeLaEvolucion(compacta, estrecho) {
  const m = MEDIDAS.lineas;
  if (compacta) {
    return { derecha: m.derechaFicha, alto: m.altoFicha };
  }
  return estrecho ? { derecha: m.derechaEstrecho, alto: m.altoEstrecho } : { derecha: m.derecha, alto: m.alto };
}

/**
 * @param {Lineas} lineas
 * @returns {(ancho: number) => SVGElement}
 */
export function lineas({ series, desde, hasta, escala, compacta = false }) {
  return (ancho) => {
    const m = MEDIDAS.lineas;
    const estrecho = ancho < m.estrecho;
    const { derecha, alto } = marcoDeLaEvolucion(compacta, estrecho);
    const tramo = Math.max(1, hasta - desde);
    const x = (/** @type {number} */ anio) =>
      m.izquierda + m.margenDelEje + ((anio - desde) / tramo) * (ancho - m.izquierda - m.margenDelEje - derecha);
    const y = (/** @type {number} */ valor) =>
      m.arriba + (1 - Math.min(valor, escala.maximo) / escala.maximo) * (alto - m.arriba - m.abajo);
    const svg = lienzo(ancho, alto, 'dg-lineas-svg');
    ejesDeLaEvolucion(svg, { x, y, desde, hasta, escala, fin: ancho - derecha + m.rejillaDespues, estrecho });
    const lado = ladoDeLasCifras(series);
    const ordenadas = [...series].sort((a, b) => ORDEN_DE_DIBUJO[a.papel] - ORDEN_DE_DIBUJO[b.papel]);
    /** @type {{ papel: Papel, y: number, x: number, texto: string }[]} */
    const finales = [];
    for (const serie of ordenadas) {
      dibujarSerie(svg, serie, { x, y, lado });
      const ultimo = serie.puntos.at(-1);
      if (ultimo) {
        finales.push({
          papel: serie.papel,
          y: y(ultimo.valor),
          x: x(ultimo.anio),
          texto: compacta
            ? porcentajeEscrito(ultimo.valor)
            : `${resolver(serie.nombre)} ${numeroEscrito(ultimo.valor)}`,
        });
      }
    }
    etiquetasFinales(svg, finales, { arriba: m.arriba - 10, abajo: alto - m.abajo });
    return svg;
  };
}

/** @param {Papel} papel @param {number} valor @param {number} maximo */
export function barraDeCelda(papel, valor, maximo) {
  const svg = s('svg', {
    class: 'dg-svg dg-ta-barra',
    width: '100%',
    height: 6,
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const largo = `${Math.round((Math.min(valor, maximo) / maximo) * DECIMAS_DE_PORCENTAJE) / 10}%`;
  svg.append(
    s('rect', { width: '100%', height: 6, class: 'pista' }),
    s('rect', { width: largo, height: 6, class: `barra c-${papel}` }),
  );
  return svg;
}

/**
 * @param {{ id: string, leyenda: Parte, territorio: Parte, filas: FilaAnual[], anios: number[], maximo: number,
 *   sinDato: Parte }} tabla
 * @returns {HTMLElement}
 */
export function tablaAnual({ id, leyenda, territorio, filas, anios, maximo, sinDato }) {
  const cabecera = crear(
    'tr',
    {},
    conTexto('th', { scope: 'col' }, territorio),
    ...anios.map((anio) => crear('th', { scope: 'col', textContent: String(anio) })),
  );
  const cuerpo = filas.map(({ papel, nombre, valores }) =>
    crear(
      'tr',
      { className: `dg-ta-${papel}` },
      conTexto('th', { scope: 'row' }, nombre),
      ...anios.map((anio) => {
        const valor = valores.get(anio);
        return valor === undefined
          ? crear(
              'td',
              {},
              crear('span', { className: 'dg-ta-sin', textContent: '—' }),
              conTexto('span', { className: 'solo-lectores' }, sinDato),
            )
          : crear(
              'td',
              {},
              crear('span', { className: 'dg-ta-valor', textContent: numeroEscrito(valor) }),
              barraDeCelda(papel, valor, maximo),
            );
      }),
    ),
  );
  const tabla = crear(
    'table',
    { className: 'dg-tabla dg-tabla-anual' },
    conTexto('caption', { id }, leyenda),
    crear('thead', {}, cabecera),
    crear('tbody', {}, ...cuerpo),
  );
  const marco = crear('div', { className: 'dg-tabla-marco' }, tabla);
  marco.setAttribute('tabindex', '0');
  marco.setAttribute('role', 'region');
  marco.setAttribute('aria-labelledby', id);
  return marco;
}
