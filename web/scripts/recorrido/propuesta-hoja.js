import { fichaDelListado } from '../../recursos/catalogo-cursos/lector.js';
import { crearTarjetaDeCurso } from '../catalogo-cursos/pintar.js';
import { crear } from '../dom.js';
import { alCambiarIdioma, escribir, escribirAtributo } from '../idioma.js';
import { traducible } from '../textos.js';
import { condicionesDeOpcion } from './formacion/condiciones.js';
import { detalleDeFicha } from './formacion/ficha-curso.js';
import { paginarCursos } from './formacion/lista-paginada.js';
import { idiomaDelTitulo } from './plan-formacion/ficha-oferta.js';

let siguientePropuesta = 0;

/** @import { OpcionPlan, SeleccionFormacion } from '../../../src/seleccion-formacion/contrato.ts' */
/** @import { FichaListado } from '../../recursos/catalogo-cursos/lector.js' */
/** @type {WeakMap<Element,{ficha:FichaListado, idiomaTitulo:string|null}>} */
const fichas = new WeakMap();

alCambiarIdioma(() => {
  for (const fila of document.querySelectorAll('.rc-hoja-curso')) {
    const datos = fichas.get(fila);
    if (datos) {
      const nueva = crearTarjetaDeCurso(datos.ficha, '', datos.idiomaTitulo);
      for (const [indice, parte] of [...nueva.children].entries()) {
        fila.children[indice]?.replaceChildren(...parte.childNodes);
      }
    }
  }
});
/** @param {string} clave */
const t = (clave) => traducible(`formacion.${clave}`);
/** @template {keyof HTMLElementTagNameMap} E @param {E} etiqueta @param {string} clave @param {string} [clase] */
function con(etiqueta, clave, clase = '') {
  const elemento = crear(etiqueta);
  elemento.className = clase;
  return escribir(elemento, t(clave));
}
/** @param {OpcionPlan} opcion @param {string} id */
function detallesDelCurso(opcion, id) {
  const objetivos = detalleDeFicha(opcion.aprendizaje);
  return crear(
    'div',
    { className: 'rc-ficha-curso', id, hidden: true },
    ...condicionesDeOpcion(opcion),
    ...(objetivos ? [objetivos] : []),
  );
}
/**
 * @param {OpcionPlan} opcion
 * @param {{bloque:'ia'|'digital',numero:number}} contexto
 * @param {number} indice
 */
function filaCurso(opcion, { bloque, numero }, indice) {
  const ficha = {
    ...fichaDelListado(opcion.oferta, opcion.proveedor),
    idiomas: opcion.idioma.idiomas.length > 0 ? opcion.idioma.idiomas : ['no-indicado'],
    origenIdioma: opcion.idioma.origen,
  };
  const idiomaTitulo = idiomaDelTitulo(opcion);
  const fila = crearTarjetaDeCurso(ficha, '', idiomaTitulo);
  fila.classList.add('rc-hoja-curso');
  fichas.set(fila, { ficha, idiomaTitulo });
  const id = `curso-${numero}-${bloque}-${indice}`;
  const elegir = crear('input', {
    type: 'checkbox',
    name: `curso-${numero}-${bloque}`,
    id,
    value: opcion.oferta.unidad.id,
  });
  escribirAtributo(
    elegir,
    'aria-label',
    traducible('formacion.dos.incluir-curso', { curso: opcion.oferta.titulo_programa }),
  );
  const eleccion = crear('label', { htmlFor: id, className: 'rc-curso-eleccion' }, elegir, con('span', 'dos.incluir'));
  const fichaAmpliada = detallesDelCurso(opcion, `${id}-detalles`);
  const detalles = con('button', 'dos.detalles', 'rc-curso-detalles');
  detalles.type = 'button';
  detalles.setAttribute('aria-controls', fichaAmpliada.id);
  detalles.setAttribute('aria-expanded', 'false');
  detalles.addEventListener('click', () => {
    fichaAmpliada.hidden = !fichaAmpliada.hidden;
    detalles.setAttribute('aria-expanded', String(!fichaAmpliada.hidden));
    escribir(detalles, t(fichaAmpliada.hidden ? 'dos.detalles' : 'dos.ocultar-detalles'));
  });
  fila.append(crear('div', { className: 'rc-curso-acciones' }, detalles, eleccion, fichaAmpliada));
  return fila;
}
/**
 * @param {SeleccionFormacion} seleccion
 * @param {'ia'|'digital'} bloque
 * @param {number} numero
 * @param {string|null} [elegida]
 */
function grupo(seleccion, bloque, numero, elegida = null) {
  const opciones = seleccion.opciones[bloque];
  const campo = crear('fieldset', { className: 'rc-hoja-grupo' }, con('legend', `dos.${bloque}`));
  if (opciones.length === 0) {
    campo.append(con('p', 'dos.sin-oferta'));
    return campo;
  }
  const lista = crear('ul', { className: 'lecturas-fichas rc-hoja-cursos' });
  const filas = opciones.map((opcion, indice) => filaCurso(opcion, { bloque, numero }, indice));
  lista.append(...filas);
  const cursos = [...lista.querySelectorAll('input')];
  let incluida = cursos.find((curso) => curso.value === elegida);
  if (incluida) {
    incluida.checked = true;
  }
  for (const curso of cursos) {
    curso.addEventListener('change', () => {
      if (curso.checked) {
        if (incluida && incluida !== curso) {
          incluida.checked = false;
        }
        incluida = curso;
      } else if (incluida === curso) {
        incluida = undefined;
      }
    });
  }
  campo.append(lista);
  const paginas = paginarCursos(filas, lista);
  if (paginas) {
    campo.append(paginas);
  }
  return campo;
}
/**
 * @param {()=>{ia:string|null,digital:string|null}} elegidas
 * @param {((ia:string,digital:string)=>HTMLElement|null)|undefined} avisoHorarios
 */
function avisosDeHorario(elegidas, avisoHorarios) {
  const zonaHorarios = crear('div', { className: 'rc-hoja-horarios', hidden: true });
  const actualizarHorarios = () => {
    const { ia, digital } = elegidas();
    const aviso = ia && digital && ia !== digital ? avisoHorarios?.(ia, digital) : null;
    zonaHorarios.replaceChildren(...(aviso ? [aviso] : []));
    zonaHorarios.hidden = !aviso;
  };
  return { zonaHorarios, actualizarHorarios };
}
/**
 * @param {SeleccionFormacion} seleccion
 * @param {'ia'|'digital'} bloque
 * @param {{ anterior:string|null, elegida:string|null, alElegir:(id:string|null)=>void, alVolver:()=>void,
 * avisoHorarios?:(ia:string,digital:string)=>HTMLElement|null }} acciones
 */
export function crearPropuestaDeBloque(seleccion, bloque, acciones) {
  const campo = grupo(seleccion, bloque, ++siguientePropuesta, acciones.elegida);
  const cursos = [...campo.querySelectorAll('input')];
  const marcada = () => cursos.find((curso) => curso.checked);
  const continuar = con('button', bloque === 'ia' ? 'chat.continuar' : 'confirmar', 'rc-boton-principal');
  continuar.type = 'button';
  continuar.addEventListener('click', () => acciones.alElegir(marcada()?.value || null));
  const volver = con('button', bloque === 'ia' ? 'revisar' : 'chat.volver', 'rc-boton-secundario');
  volver.type = 'button';
  volver.addEventListener('click', acciones.alVolver);
  const { zonaHorarios, actualizarHorarios } = avisosDeHorario(
    () => ({ ia: acciones.anterior, digital: marcada()?.value || null }),
    acciones.avisoHorarios,
  );
  const actualizar = () => {
    if (bloque === 'ia') {
      escribir(continuar, t(marcada() ? 'chat.continuar' : 'chat.continuar-sin-ia'));
    }
    actualizarHorarios();
  };
  for (const curso of cursos) {
    curso.addEventListener('change', actualizar);
  }
  actualizar();
  return crear(
    'section',
    { className: 'rc-hoja rc-hoja-en-chat' },
    campo,
    zonaHorarios,
    crear('div', { className: 'rc-acciones rc-cursos-continuar' }, volver, continuar),
  );
}
/** @param {HTMLElement} propuesta */
export function cerrarPropuesta(propuesta) {
  for (const boton of propuesta.querySelectorAll('button')) {
    if (!boton.classList.contains('rc-curso-detalles')) {
      boton.disabled = true;
    }
  }
  for (const entrada of propuesta.querySelectorAll('input')) {
    entrada.disabled = true;
  }
  propuesta.classList.add('rc-hoja-cerrada');
}
