import { FICHAS } from './fichas.js';
import { cifra, crear, estado, icono, n, obtener, palabrasDe, t, todos } from './presentacion.js';
import { familias } from './textos.js';

/** @typedef {{valor:string,texto:string,n?:number}} Opcion */
/** @typedef {{id:string,nombre:string,opciones:Opcion[],valor:string,alElegir:(valor:string)=>void}} Datos */
/** @param {Datos} datos */
function crearBoton({ id, nombre, opciones, valor }) {
  const elegida = opciones.find((o) => o.valor === valor) ?? opciones[0];
  return crear(
    'button',
    {
      type: 'button',
      class: 'lecturas-desplegable-boton',
      'aria-expanded': 'false',
      'aria-controls': `panel-${id}`,
      'data-activo': Boolean(valor) && id !== 'orden',
    },
    crear(
      'span',
      { class: 'lecturas-desplegable-texto' },
      crear('span', { class: 'lecturas-desplegable-nombre', texto: nombre }),
      crear('span', { class: 'lecturas-desplegable-separador', texto: ' · ' }),
      crear('span', { class: 'lecturas-desplegable-valor', texto: elegida?.texto ?? nombre }),
    ),
    icono('lecturas-chevron', 'm6 9 6 6 6-6'),
  );
}
/** @param {Datos} datos */
function crearGrupo({ id, nombre, opciones, valor, alElegir }) {
  const grupo = crear('fieldset', { class: 'lecturas-filtro' }, crear('legend', { texto: nombre }));
  for (const opcion of opciones) {
    const radio = crear('input', { type: 'radio', name: id, value: opcion.valor });
    radio.checked = opcion.valor === valor;
    radio.addEventListener('change', () => alElegir(opcion.valor));
    grupo.append(
      crear(
        'label',
        { class: 'lecturas-opcion', 'data-vacia': opcion.n === 0 },
        radio,
        crear('span', { class: 'lecturas-opcion-texto', texto: opcion.texto }),
        opcion.n === undefined
          ? null
          : crear('span', { class: 'lecturas-opcion-n', 'aria-hidden': 'true', texto: cifra(opcion.n) }),
      ),
    );
  }
  return grupo;
}
/** @param {Datos} datos */
function desplegable(datos) {
  const { id } = datos;
  const boton = crearBoton(datos);
  const grupo = crearGrupo(datos);
  const panel = crear('div', { class: 'lecturas-desplegable-panel', id: `panel-${id}`, hidden: true }, grupo);
  const nodo = crear('div', { class: 'lecturas-desplegable', 'data-desplegable': id }, boton, panel);
  boton.addEventListener('click', () => {
    const abrir = panel.hidden;
    cerrarPaneles();
    panel.hidden = !abrir;
    boton.setAttribute('aria-expanded', String(abrir));
    if (abrir) {
      (panel.querySelector('input:checked') instanceof HTMLInputElement
        ? obtener('input:checked', panel)
        : obtener('input', panel)
      ).focus({ preventScroll: true });
    }
  });
  return nodo;
}
export function cerrarPaneles(devolverFoco = false) {
  for (const panel of todos('main .lecturas-desplegable-panel:not([hidden])')) {
    const boton = panel.previousElementSibling;
    panel.hidden = true;
    if (!(boton instanceof HTMLElement)) {
      continue;
    }
    boton.setAttribute('aria-expanded', 'false');
    if (devolverFoco) {
      boton.focus();
    }
  }
}

/** @param {number[]} puntos */
export function filtradas(puntos, { sinFamilia = false, sinNivel = false } = {}) {
  return FICHAS.map((ficha, i) => ({ ficha, puntos: puntos[i] ?? 0 })).filter(
    ({ ficha, puntos }) =>
      puntos > 0 &&
      (sinFamilia || !estado.familia || ficha.familia === estado.familia) &&
      (sinNivel || !estado.nivel || String(ficha.nivel) === estado.nivel),
  );
}

/** @param {ReturnType<typeof filtradas>} lista @param {'familia'|'nivel'} clave */
const cuenta = (lista, clave) => {
  /** @type {Record<string,number>} */
  const suma = {};
  for (const { ficha } of lista) {
    suma[ficha[clave]] = (suma[ficha[clave]] ?? 0) + 1;
  }
  return suma;
};
/** @param {number[]} puntos */
function opcionesFiltro(puntos) {
  const paraFamilia = filtradas(puntos, { sinFamilia: true });
  const paraNivel = filtradas(puntos, { sinNivel: true });
  const porFamilia = cuenta(paraFamilia, 'familia');
  const porNivel = cuenta(paraNivel, 'nivel');
  const ramas = Object.entries(familias)
    .map(([codigo, par]) => ({ valor: codigo, texto: par[n()], n: porFamilia[codigo] ?? 0 }))
    .sort((a, b) => a.texto.localeCompare(b.texto, estado.idioma));
  return {
    familia: [{ valor: '', texto: t('todas'), n: paraFamilia.length }, ...ramas],
    nivel: [
      { valor: '', texto: t('todos'), n: paraNivel.length },
      ...['1', '2', '3'].map((v) => ({ valor: v, texto: v, n: porNivel[v] ?? 0 })),
    ],
  };
}
/** @param {number[]} puntos @param {()=>void} pintar */
export function pintarFiltros(puntos, pintar) {
  const filtros = opcionesFiltro(puntos);
  /** @param {'familia'|'nivel'|'orden'} clave @returns {(valor:string)=>void} */
  const cambiar = (clave) => (valor) => {
    estado[clave] = valor;
    estado.pagina = 1;
    pintar();
    obtener(`[data-desplegable="${clave}"] button`).focus();
  };
  obtener('[data-grupos]').replaceChildren(
    desplegable({
      id: 'familia',
      nombre: t('familia'),
      valor: estado.familia,
      opciones: filtros.familia,
      alElegir: cambiar('familia'),
    }),
    desplegable({
      id: 'nivel',
      nombre: t('nivel'),
      valor: estado.nivel,
      opciones: filtros.nivel,
      alElegir: cambiar('nivel'),
    }),
  );
  const buscando = palabrasDe(estado.consulta).length > 0;
  const orden = !buscando && estado.orden === 'parecido' ? 'nombre' : estado.orden;
  obtener('[data-orden]').replaceChildren(
    desplegable({
      id: 'orden',
      nombre: t('ordenar'),
      valor: orden,
      alElegir: cambiar('orden'),
      opciones: [...(buscando ? ['parecido'] : []), 'nombre', 'nivel'].map((v) => ({
        valor: v,
        texto: t(`orden.${v}`),
      })),
    }),
  );
  return orden;
}
