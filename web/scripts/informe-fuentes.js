import { crear } from './dom.js';

export const PAGINA_DE_ORIGEN = 'origen-datos.html';
const TEXTOS = Object.freeze({
  es: {
    boton: 'Origen de los datos',
    titulo: 'Origen de los datos',
    banda: 'Informe del origen de los datos',
    entradilla:
      'De dónde sale cada dato de tu informe laboral: cada tarjeta, con la cifra que enseña, la fuente y su detalle (tabla, periodo y ámbito).',
    seccion: 'Datos y fuentes de «{0}»',
    muestra: 'Qué muestra',
    fuente: 'De dónde sale',
    cuenta: 'Qué se tiene en cuenta',
    notas: 'Notas de método',
    notasEntradilla: 'Los datos completos que resumen algunas tarjetas, para consultarlos con calma.',
    aviso: 'Ten en cuenta.',
    hoja: 'Hoja {0} de {1}',
    pie: 'Faro · Origen de los datos',
  },
  ca: {
    boton: 'Origen de les dades',
    titulo: 'Origen de les dades',
    banda: 'Informe de l’origen de les dades',
    entradilla:
      'D’on surt cada dada del teu informe laboral: cada targeta, amb la xifra que mostra, la font i el seu detall (taula, període i àmbit).',
    seccion: 'Dades i fonts de «{0}»',
    muestra: 'Què mostra',
    fuente: 'D’on surt',
    cuenta: 'Què es té en compte',
    notas: 'Notes de mètode',
    notasEntradilla: 'Les dades completes que resumeixen algunes targetes, per consultar-les amb calma.',
    aviso: 'Tingues en compte.',
    hoja: 'Full {0} de {1}',
    pie: 'Faro · Origen de les dades',
  },
});
const LARGO_DEL_DATO = 200;

/** @typedef {typeof TEXTOS.es} Textos */

/** @param {string | null | undefined} texto @returns {string} */
const limpio = (texto) => (texto ?? '').replace(/\s+/g, ' ').trim();

/** @param {'es' | 'ca'} idioma @returns {Textos} */
export const textosDeOrigen = (idioma) => TEXTOS[idioma];

/**
 * @param {Element} elemento
 * @returns {string}
 */
function texto(elemento) {
  const trozos = [];
  const recorrido = elemento.ownerDocument.createTreeWalker(elemento, NodeFilter.SHOW_TEXT);
  for (let nodo = recorrido.nextNode(); nodo; nodo = recorrido.nextNode()) {
    trozos.push(nodo.textContent ?? '');
  }
  return limpio(trozos.join(' '))
    .replace(/\s+([.,;:)»])/g, '$1')
    .replace(/([(«])\s+/g, '$1');
}

/** @param {string} frase @returns {string} */
function acortar(frase) {
  if (frase.length <= LARGO_DEL_DATO) {
    return frase;
  }
  const corte = frase.slice(0, LARGO_DEL_DATO);
  const pausa = Math.max(corte.lastIndexOf('. '), corte.lastIndexOf('; '));
  return pausa > LARGO_DEL_DATO / 2 ? corte.slice(0, pausa + 1) : `${corte.slice(0, corte.lastIndexOf(' '))}…`;
}

/**
 * @param {Element} tarjeta
 * @returns {string}
 */
function datoDe(tarjeta) {
  const lectura = tarjeta.querySelector('.ib-carta-lectura');
  const partes = lectura
    ? [lectura]
    : [...tarjeta.querySelectorAll(':scope > .ib-cifra, :scope > p:not(.ib-leyenda-tareas)')];
  const frases = partes.map((parte) => {
    const copia = /** @type {Element} */ (parte.cloneNode(true));
    for (const sobra of copia.querySelectorAll('small, svg, [aria-hidden="true"], .solo-lectores')) {
      sobra.remove();
    }
    return texto(copia);
  });
  return acortar(frases.filter(Boolean).join(' '));
}

/**
 * @type {Readonly<Record<string, { es: string[], ca: string[] }>>}
 */
const EN_CUENTA = Object.freeze({});

/** @param {string} titulo @param {'es' | 'ca'} idioma */
function enCuentaDe(titulo, idioma) {
  const clave = titulo.toLocaleLowerCase(idioma);
  const entrada = Object.entries(EN_CUENTA).find(([, valor]) =>
    [...valor.es.slice(0, 1), ...valor.ca.slice(0, 1)].some((t) => t.toLocaleLowerCase(idioma) === clave),
  )?.[1];
  return entrada ? entrada[idioma].slice(1) : [];
}

/**
 * @param {Element} fuente
 * @param {number} numero
 * @param {Textos} t
 * @param {'es' | 'ca'} idioma
 * @returns {HTMLElement | null}
 */
function apartado(fuente, numero, t, idioma) {
  const tarjeta = fuente.closest('article, li, section, .ib-tarjeta');
  const titulo = limpio(tarjeta?.querySelector('h1, h2, h3, h4, h5, h6')?.textContent);
  if (!tarjeta || !titulo) {
    return null;
  }
  const corta = limpio(fuente.textContent).replace(/^[^:]{1,12}:\s*/u, '');
  const detalle = limpio(fuente.getAttribute('title'));
  const prefijo = `${corta} · `;
  const resto = detalle.startsWith(prefijo) ? detalle.slice(prefijo.length) : detalle;
  const origen = resto && resto !== corta ? `${corta} · ${resto}` : corta;
  const vinetas = [
    [t.muestra, datoDe(tarjeta)],
    [t.fuente, origen],
    ...enCuentaDe(titulo, idioma).map((linea, i) => [i === 0 ? t.cuenta : '', linea]),
  ].filter(([, valor]) => valor);
  return crear(
    'article',
    { className: 'origen-datos-apartado' },
    crear('h4', {}, crear('span', { className: 'origen-datos-numero' }, String(numero).padStart(2, '0')), titulo),
    crear(
      'ul',
      {},
      ...vinetas.map(([rotulo, valor]) =>
        crear('li', {}, ...(rotulo ? [crear('b', {}, `${rotulo}: `)] : []), valor ?? ''),
      ),
    ),
  );
}

/**
 * @param {HTMLElement} informe
 * @param {Textos} t
 * @param {'es' | 'ca'} idioma
 * @returns {HTMLElement[]}
 */
function segmentos(informe, t, idioma) {
  let numero = 0;
  return [...informe.querySelectorAll('.documento .hoja')].flatMap((hoja) => {
    /** @type {HTMLElement[]} */
    const apartados = [];
    for (const fuente of hoja.querySelectorAll('.ib-fuente-breve')) {
      const uno = apartado(fuente, numero + 1, t, idioma);
      if (uno) {
        numero += 1;
        apartados.push(uno);
      }
    }
    if (!apartados.length) {
      return [];
    }
    const nombre = limpio(hoja.querySelector('h1, h2')?.textContent);
    return [
      crear(
        'section',
        { className: 'origen-datos-seccion' },
        crear('h3', {}, t.seccion.replace('{0}', nombre)),
        crear('div', { className: 'origen-datos-apartados' }, ...apartados),
      ),
    ];
  });
}

/**
 * @param {HTMLElement} informe
 * @returns {{ notas: Element[], aviso: string }}
 */
function notasDeMetodo(informe) {
  const apartados = [...informe.querySelectorAll(':scope > .ib-contexto')];
  const titulo = [...informe.querySelectorAll(':scope > .ib-contexto .ib-leer :is(h1, h2, h3, h4, h5, h6)')].find((h) =>
    /^(Ten en cuenta|Tingues en compte)/u.test(limpio(h.textContent)),
  );
  const aviso = limpio(titulo?.parentElement?.querySelector('p')?.textContent);
  const notas = apartados
    .filter((a) => !a.querySelector('.ib-juicios, .ib-leer'))
    .map((a) => {
      const copia = /** @type {Element} */ (a.cloneNode(true));
      copia.removeAttribute('hidden');
      for (const desplegable of [...(copia.matches('details') ? [copia] : []), ...copia.querySelectorAll('details')]) {
        /** @type {HTMLDetailsElement} */ (desplegable).open = true;
      }
      return copia;
    });
  return { notas, aviso };
}

/**
 * @param {{ t: Textos, ocupacion: string, numero: number, total: number }} hoja
 * @param {Node[]} contenido
 * @returns {HTMLElement}
 */
function hoja({ t, ocupacion, numero, total }, contenido) {
  const folio = t.hoja.replace('{0}', String(numero)).replace('{1}', String(total));
  return crear(
    'section',
    { className: 'hoja origen-datos-hoja' },
    crear('div', { className: 'ib-banda' }, crear('span', {}, crear('b', {}, t.banda)), crear('span', {}, folio)),
    crear('div', { className: 'origen-datos-cuerpo' }, ...contenido),
    crear(
      'footer',
      { className: 'hoja-pie' },
      crear('span', {}, ocupacion ? `${t.pie} · ${ocupacion}` : t.pie),
      crear('span', { className: 'hoja-pie-folio' }, `${numero} / ${total}`),
    ),
  );
}

/**
 * @param {HTMLElement} informe
 * @returns {{ idioma: 'es' | 'ca', titulo: string, hojas: HTMLElement[] }}
 */
export function construirOrigen(informe) {
  const idioma = informe.lang === 'ca' ? 'ca' : 'es';
  const t = TEXTOS[idioma];
  const tituloDelInforme = informe.getAttribute('data-titulo-pdf') ?? '';
  const ocupacion = tituloDelInforme.split('·').at(-1)?.trim() ?? '';
  const { notas, aviso } = notasDeMetodo(informe);
  const total = notas.length || aviso ? 2 : 1;
  const portada = [
    crear('h2', {}, t.titulo),
    ...(ocupacion ? [crear('p', { className: 'origen-datos-ocupacion' }, ocupacion)] : []),
    crear('p', { className: 'origen-datos-entradilla' }, t.entradilla),
    ...segmentos(informe, t, idioma),
  ];
  const hojas = [hoja({ t, ocupacion, numero: 1, total }, portada)];
  if (total === 2) {
    const avisoFinal = aviso
      ? [crear('p', { className: 'origen-datos-aviso' }, crear('b', {}, `${t.aviso} `), aviso)]
      : [];
    hojas.push(
      hoja({ t, ocupacion, numero: 2, total }, [
        crear('h2', {}, t.notas),
        crear('p', { className: 'origen-datos-entradilla' }, t.notasEntradilla),
        crear('div', { className: 'origen-datos-notas' }, ...notas),
        ...avisoFinal,
      ]),
    );
  }
  return { idioma, titulo: `${t.titulo} · ${ocupacion}`, hojas };
}

/**
 * @param {HTMLElement} raiz
 * @param {AbortSignal} signal
 */
export function prepararFuentes(raiz, signal) {
  const informe = raiz.matches('.informe-breve') ? raiz : raiz.querySelector('.informe-breve');
  const acciones = informe?.querySelector('.ib-cierre .acciones');
  if (!(informe instanceof HTMLElement) || !acciones || acciones.querySelector('[data-origen-datos]')) {
    return;
  }
  for (const apartado of informe.querySelectorAll(':scope > .ib-contexto')) {
    apartado.setAttribute('hidden', '');
  }
  const t = TEXTOS[informe.lang === 'ca' ? 'ca' : 'es'];
  const abrir = crear('button', { type: 'button', className: 'secundaria' }, t.boton);
  abrir.setAttribute('data-origen-datos', '');
  abrir.addEventListener('click', () => window.open(PAGINA_DE_ORIGEN, '_blank'), { signal });
  acciones.querySelector('#imprimir')?.after(abrir);
}
