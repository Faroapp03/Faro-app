import './sitio.js';
import './compatibilidad.js';
import { cargarLaPagina } from './datos-globales/pagina.js';
import { entradaDelIndice, pintarIndice } from './datos-globales/seccion.js';
import { porId } from './dom.js';
import { abrirGlobo } from './globo/globo.js';

const contenedor = porId('datos-globales-globo');
const preguntas = porId('datos-globales-preguntas');
const indice = porId('datos-globales-indice', HTMLOListElement);

function preguntasDelTerritorio() {
  /** @type {HTMLLIElement[]} */
  const entradas = [];
  for (const titulo of contenedor.querySelectorAll('.globo-dato-titulo')) {
    if (!(titulo instanceof HTMLElement)) {
      continue;
    }
    const tema = titulo.dataset.texto?.replace(/^globo\.ficha\./u, '').replace(/\.titulo$/u, '');
    if (!tema) {
      continue;
    }
    titulo.id = `dg-mundo-${tema.replaceAll('.', '-')}`;
    titulo.tabIndex = -1;
    const numero = String(entradas.length).padStart(2, '0');
    titulo.dataset.numero = numero;
    entradas.push(entradaDelIndice(numero, `datos-globales.mundo.pregunta.${tema}`, titulo.id));
  }
  pintarIndice(indice, entradas);
  preguntas.hidden = entradas.length === 0;
}

void cargarLaPagina(async (datos) => {
  contenedor.hidden = false;
  await abrirGlobo(contenedor, datos, { nivel: 2, alPintarFicha: preguntasDelTerritorio });
});
