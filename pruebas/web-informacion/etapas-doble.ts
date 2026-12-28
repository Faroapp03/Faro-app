import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { type DefaultTreeAdapterTypes, defaultTreeAdapter, parse } from 'parse5';
import { navegador } from '../web-controles/ayudas.js';
import { Elemento, Texto } from '../web-informe-lectura/dom-doble.ts';

export class Pieza extends Elemento {
  static enfocado: { pieza: Pieza; opciones: unknown } | null = null;
  static desplazadas: Pieza[] = [];
  contains(otra: Pieza): boolean {
    for (let nodo: Elemento | null = otra; nodo; nodo = nodo.parentElement) {
      if (nodo === this) {
        return true;
      }
    }
    return false;
  }
  override get classList() {
    const clases = () => new Set(this.className.split(/\s+/).filter(Boolean));
    const guardar = (conjunto: Set<string>) => this.setAttribute('class', [...conjunto].join(' '));
    return {
      contains: (clase: string) => clases().has(clase),
      add: (clase: string) => guardar(clases().add(clase)),
      toggle: (clase: string, poner: boolean) => {
        const conjunto = clases();
        if (poner) {
          conjunto.add(clase);
        } else {
          conjunto.delete(clase);
        }
        guardar(conjunto);
      },
    };
  }
  override focus(opciones?: unknown) {
    Pieza.enfocado = { pieza: this, opciones };
  }
  scrollIntoView() {
    Pieza.desplazadas.push(this);
  }
}

export const VISTA = 120;
export const SALTO = 900;

function convertir(nodo: DefaultTreeAdapterTypes.Element): Pieza {
  const pieza = new Pieza(nodo.tagName);
  for (const { name, value } of nodo.attrs) {
    pieza.setAttribute(name, value);
  }
  for (const hijo of nodo.childNodes) {
    if (defaultTreeAdapter.isElementNode(hijo)) {
      pieza.append(convertir(hijo));
    } else if (defaultTreeAdapter.isTextNode(hijo)) {
      pieza.append(new Texto(hijo.value));
    }
  }
  return pieza;
}

function historiaDoble(ubicacion: { hash: string }) {
  const apuntadas: string[] = [];
  const pushState = (_estado: unknown, _titulo: string, url: string) => {
    apuntadas.push(url);
    ubicacion.hash = url;
  };
  return { apuntadas, historia: { pushState } };
}

export function abrirEtapas(t: TestContext, html: string, fragmento = '') {
  const documento = parse(html);
  const raizHtml = documento.childNodes.find(defaultTreeAdapter.isElementNode);
  assert.ok(raizHtml);
  const raiz = convertir(raizHtml);
  const ventana = Object.assign(new EventTarget(), {
    scrollY: VISTA,
    scrollTo: ({ top }: { top: number }) => {
      ventana.scrollY = top;
    },
  });
  const ubicacion = { hash: fragmento };
  const { apuntadas, historia } = historiaDoble(ubicacion);
  navegador(t, {
    document: {
      baseURI: 'https://ejemplo.invalid/entender-ia.html',
      documentElement: raiz,
      querySelectorAll: (selector: string) => raiz.querySelectorAll(selector),
      querySelector: (selector: string) => raiz.querySelector(selector),
      getElementById: (id: string) => (raiz.querySelectorAll('*') as Pieza[]).find((pieza) => pieza.id === id) ?? null,
      createElement: (etiqueta: string) => new Pieza(etiqueta),
      createTextNode: (texto: string) => new Texto(texto),
    },
    window: ventana,
    location: ubicacion,
    history: historia,
    HTMLElement: Pieza,
    Element: Pieza,
  });
  Pieza.enfocado = null;
  Pieza.desplazadas = [];
  const porId = (id: string) => (raiz.querySelectorAll('*') as Pieza[]).find((pieza) => pieza.id === id) as Pieza;
  const contenedor = raiz.querySelector('[data-etapas]') as Pieza;
  const etapas = contenedor.children.filter((hijo) => hijo.hasAttribute('data-etapa')) as Pieza[];
  const enlaces = contenedor.querySelector('[data-etapas-barra]')?.querySelectorAll('a') as Pieza[];
  const navegar = (nuevo: string) => {
    ubicacion.hash = nuevo;
    ventana.dispatchEvent(new Event('hashchange'));
  };
  const volver = (nuevo: string, conHashchange = true) => {
    ubicacion.hash = nuevo;
    ventana.dispatchEvent(new Event('popstate'));
    if (conHashchange) {
      ventana.scrollY = SALTO;
      ventana.dispatchEvent(new Event('hashchange'));
    }
  };
  return { raiz, porId, contenedor, etapas, enlaces, navegar, volver, ventana, ubicacion, apuntadas };
}
