import { datos } from './catalogo.js';
import { cifra, crear, estado, icono, marcado, n, nombreOcupacion, raizDe, t } from './presentacion.js';
import { plano } from './terminos.js';
import { familias } from './textos.js';

/** @import { Nombres } from './textos.js' */
const NIVEL_MAXIMO = 3;
const NIVELES = Array.from({ length: NIVEL_MAXIMO }, (_, i) => i + 1);
const MAX_OFICIOS = 3;
export const FICHAS = datos.certificados.map(
  ([codigo, es, ca, nivel, horas, familia, boe, directas, delGrupo, unidades]) => ({
    codigo,
    nombre: /** @type {Nombres} */ ([es, ca]),
    nivel,
    horas,
    familia,
    boe,
    directas,
    delGrupo,
    unidades,
  }),
);

/** @typedef {typeof FICHAS[number]} Ficha */
/** @param {Ficha} ficha @param {string[]} palabras @param {string|null} elegida */
function oficiosDe(ficha, palabras, elegida) {
  if (elegida && datos.ocupaciones[elegida]) {
    const directa = ficha.directas.includes(elegida);
    return crear(
      'p',
      { class: 'acred-oficios' },
      `${directa ? t('relacionado') : t('afines')} `,
      crear('strong', { texto: nombreOcupacion(elegida) }),
    );
  }
  const directos = ficha.directas.length > 0;
  const codigos = directos ? ficha.directas : ficha.delGrupo;
  if (!codigos.length) {
    return null;
  }
  const con = codigos.map((o) => ({
    nombre: nombreOcupacion(o),
    puntos: palabras.filter((p) => plano(datos.ocupaciones[o]?.join(' ') ?? '').includes(raizDe(p))).length,
  }));
  con.sort((a, b) => b.puntos - a.puntos);
  const visibles = con.slice(0, MAX_OFICIOS);
  const parrafo = crear('p', { class: 'acred-oficios' }, `${t(directos ? 'relacionado' : 'grupo')} `);
  for (const [i, { nombre }] of visibles.entries()) {
    parrafo.append(i ? ', ' : '', crear('strong', {}, ...marcado(nombre, palabras)));
  }
  if (con.length > visibles.length) {
    parrafo.append(` ${t('mas', { n: con.length - visibles.length })}`);
  }
  return parrafo;
}
/** @param {string} titulo @param {string|Node} valor @param {string|null} [nota] */
function celda(titulo, valor, nota) {
  return crear(
    'div',
    {},
    crear('dt', { texto: titulo }),
    crear('dd', {}, valor, nota ? crear('small', { texto: nota }) : null),
  );
}

/** @param {Ficha} ficha */
function banda(ficha) {
  return crear(
    'div',
    { class: 'lecturas-ficha-banda' },
    crear(
      'span',
      { class: 'lecturas-ficha-banda-tipo' },
      icono('lecturas-icono', 'M12 3.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z', 'M8.5 13.5 7 21l5-2.6L17 21l-1.5-7.5'),
      crear('span', { class: 'lecturas-ficha-banda-rotulo', texto: familias[ficha.familia]?.[n()] ?? ficha.familia }),
    ),
    crear(
      'ul',
      { class: 'cursos-etiquetas' },
      crear('li', { class: 'cursos-etiqueta cursos-etiqueta--gratis', texto: t('gratis') }),
    ),
  );
}
/** @param {Ficha} ficha */
function acciones(ficha) {
  /** @param {string} clase @param {string} url @param {string} clave */
  const enlace = (clase, url, clave) =>
    crear(
      'a',
      { class: clase, href: url, target: '_blank', rel: 'noopener noreferrer' },
      t(clave),
      crear('span', { class: 'solo-lectores', texto: `${t('nueva')}: ${ficha.nombre[n()]}` }),
    );
  return crear(
    'div',
    { class: 'acred-acciones' },
    enlace('acred-boton acred-boton--principal', datos.enlaces.tramite[estado.idioma], 'tramite'),
    enlace('acred-boton', ficha.boe, 'boe'),
  );
}
/** @param {Ficha} ficha @param {string[]} unidades */
function resumen(ficha, unidades) {
  const barras = crear(
    'span',
    { class: 'lecturas-barras', 'aria-hidden': 'true' },
    ...NIVELES.map((i) =>
      crear('span', { class: `lecturas-barra${i <= ficha.nivel ? ' lecturas-barra--llena' : ''}` }),
    ),
  );
  const nota = t(unidades.length === 1 ? 'competencias.nota1' : 'competencias.nota');
  return crear(
    'dl',
    { class: 'lecturas-vistazo cursos-vistazo acred-vistazo' },
    celda(t('nivel'), crear('span', { class: 'lecturas-nivel' }, barras, String(ficha.nivel))),
    celda(
      t('competencias'),
      unidades.length ? String(unidades.length) : t('sinDetalle'),
      unidades.length ? nota : null,
    ),
    celda(t('formacion'), ficha.horas ? t('horas', { n: cifra(ficha.horas) }) : t('revisar')),
  );
}
/** @param {string[]} unidades @param {string[]} palabras */
function detalle(unidades, palabras) {
  return unidades.length
    ? crear(
        'details',
        { class: 'acred-detalle' },
        crear('summary', {}, crear('span', { texto: t('detalle') })),
        crear('ul', {}, ...unidades.map((u) => crear('li', {}, ...marcado(u, palabras)))),
      )
    : null;
}
/** @param {Ficha} ficha @param {string[]} palabras @param {string|null} elegida */
export function pintarFicha(ficha, palabras, elegida) {
  const idFicha = `cert-${ficha.codigo}`;
  const unidades = ficha.unidades.map((u) => u[n()] ?? u[0] ?? u[1]).filter(Boolean);
  return crear(
    'li',
    { class: 'lecturas-ficha cursos-ficha acred-ficha' },
    banda(ficha),
    crear(
      'div',
      { class: 'lecturas-ficha-cuerpo' },
      crear('p', { class: 'lecturas-ficha-fuente', texto: `${t('certificado')} · ${ficha.codigo}` }),
      crear('h3', { class: 'lecturas-ficha-titulo', id: idFicha }, ...marcado(ficha.nombre[n()], palabras)),
      oficiosDe(ficha, palabras, elegida),
      resumen(ficha, unidades),
      detalle(unidades, palabras),
      acciones(ficha),
    ),
  );
}
