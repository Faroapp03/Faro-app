import { crear } from '../../dom.js';
import { escribir } from '../../idioma.js';
import { idiomaActual } from '../../textos.js';
import { estado } from '../estado.js';
import { rotuloDeIdioma } from '../plan-formacion/ficha-oferta.js';
import { camposAgenda } from './agenda.js';
import { textoDeRequisito } from './condiciones.js';
import { t, tarjetaPreferencia } from './controles-preferencias.js';

/** @import { Parte } from '../../textos.js' */
/** @import { Etapa, PreferenciasSeleccion, SeleccionFormacion } from '../../../../src/seleccion-formacion/contrato.ts' */
/** @import { Agenda } from './agenda.js' */

const ETAPAS = ['inicial', 'intermedio', 'avanzado'];
/** @param {string} valor */
const opcion = (valor) => ({ valor, rotulo: t(valor) });

/** @param {number} numero @param {string} clave @param {{valor:string,rotulo:Parte}[]} opciones @param {string} valor */
function campo(numero, clave, opciones, valor) {
  return { id: `formacion-${numero}-${clave}`, clave, opciones, valor };
}

/** @param {string} id @param {Parte} rotulo @param {boolean} checked */
function casilla(id, rotulo, checked) {
  const input = crear('input', { type: 'checkbox', id, checked });
  return { input, rotulo, tarjeta: tarjetaPreferencia(input, rotulo) };
}

/** @param {string} clave @param {HTMLElement[]} tarjetas @param {string} [clase] @param {string} [ayuda] */
function grupo(clave, tarjetas, clase = '', ayuda) {
  return crear(
    'fieldset',
    { className: 'rc-hoja-grupo' },
    escribir(crear('legend'), t(clave)),
    ...(ayuda ? [escribir(crear('p'), t(ayuda))] : []),
    crear('div', { className: `rc-opciones ${clase}`.trim() }, ...tarjetas),
  );
}

/**
 * @param {number} numero
 * @param {{preferencias:PreferenciasSeleccion, nivelDigital:Etapa|null, tarea:string, disponibilidad:Agenda|null,
 * seleccion:SeleccionFormacion|null, signal:AbortSignal}} datos
 */
export function camposPreferencias(numero, { preferencias, nivelDigital, tarea, disponibilidad, seleccion, signal }) {
  const niveles = ETAPAS.map(opcion);
  const tareas = [
    { valor: '', rotulo: t('tarea.generica') },
    ...estado.tareas.filter((x) => x.tiempo !== null).map((x) => ({ valor: String(x.id), rotulo: x.texto })),
  ];
  const idiomas = ['es', 'ca', 'en'].map((valor) => ({
    valor,
    ...casilla(
      `idioma-${numero}-${valor}`,
      rotuloDeIdioma(valor, idiomaActual()),
      preferencias.idiomas.includes(valor),
    ),
  }));
  const requisitos = (seleccion?.requisitosPendientes ?? []).map((r, indice) => ({
    id: r.id,
    ...casilla(`requisito-${numero}-${indice}`, textoDeRequisito(r), preferencias.requisitosConfirmados.includes(r.id)),
  }));
  const condiciones = requisitos.length
    ? grupo(
        'requisitos',
        requisitos.map((r) => r.tarjeta),
        '',
        'requisitos.ayuda',
      )
    : null;
  return {
    etapa: campo(numero, 'etapa', niveles, disponibilidad ? preferencias.etapa : ''),
    digital: campo(numero, 'agenda.nivel-digital', niveles, nivelDigital ?? ''),
    tareas: campo(numero, 'tarea', tareas, tarea),
    modalidad: campo(numero, 'modalidad', ['cualquiera', 'en-linea', 'presencial'].map(opcion), preferencias.modalidad),
    idiomas,
    lenguas: grupo(
      'idiomas',
      idiomas.map((i) => i.tarjeta),
      'rc-formacion-idiomas',
    ),
    requisitos,
    condiciones,
    agenda: camposAgenda(numero, disponibilidad, signal),
  };
}
