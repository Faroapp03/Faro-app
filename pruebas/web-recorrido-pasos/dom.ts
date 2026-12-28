import assert from 'node:assert/strict';
import { after } from 'node:test';
import { Elemento, Texto } from '../web-informe-lectura/dom-doble.ts';

export class Nodo extends Elemento {
  value = '';
  type = '';
  name = '';
  checked = false;
  disabled = false;
  htmlFor = '';
  role = '';
  override get classList() {
    return {
      contains: (clase: string) => this.className.split(/\s+/).includes(clase),
      add: (...clases: string[]) => {
        this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...clases])].join(' ');
      },
    };
  }
  override getAttribute(nombre: string): string | null {
    if (nombre === 'for') {
      return this.htmlFor || null;
    }
    if (['type', 'name', 'value', 'role'].includes(nombre)) {
      return String(Reflect.get(this, nombre)) || null;
    }
    return super.getAttribute(nombre);
  }
  override matches(selector: string): boolean {
    return selector.split(',').some((parte) => {
      const base = parte.replace(/:not\(([^)]+)\)/g, '');
      const excluidos = [...parte.matchAll(/:not\(([^)]+)\)/g)].map((m) => m[1] ?? '');
      const marcada = !base.includes(':checked') || this.checked;
      const normal = base
        .replace(':checked', '')
        .replace(/'([^']*)'/g, '"$1"')
        .replace(/\[([\w-]+)=([^\]"']+)\]/g, '[$1="$2"]');
      const excluido = (x: string) => (x === ':disabled' ? this.disabled : super.matches(x));
      return marcada && !excluidos.some(excluido) && super.matches(normal);
    });
  }
  override focus() {
    pagina.activeElement = this;
  }
  scrollIntoView() {}
  scrollTo() {}
  prepend(...hijos: Nodo[]) {
    this.replaceChildren(...hijos, ...this.childNodes);
  }

  after(...hijos: Nodo[]) {
    const padre = this.parentElement;
    if (!padre) {
      return;
    }
    for (const hijo of hijos) {
      hijo.parentElement = padre;
    }
    padre.childNodes.splice(padre.childNodes.indexOf(this) + 1, 0, ...hijos);
  }
}

const crear = (nombre: string) => new Nodo(nombre);
export const pagina = {
  documentElement: new Nodo('html'),
  body: new Nodo('body'),
  activeElement: null as Nodo | null,
  createElement: crear,
  createElementNS: (_namespace: string | null, etiqueta: string) => crear(etiqueta),
  createTextNode: (texto: string) => new Texto(texto),
  implementation: { createHTMLDocument: () => ({ createElement: crear }) },
  adoptNode: (nodo: Nodo) => nodo,
  getElementById: (id: string) => pagina.body.querySelector(`#${id}`),
  querySelector: (selector: string) => pagina.body.querySelector(selector),
  querySelectorAll: (selector: string) => pagina.body.querySelectorAll(selector),
};
pagina.documentElement.lang = 'es';

const anteriores = new Map<string, PropertyDescriptor | undefined>();
for (const [nombre, valor] of Object.entries({
  document: pagina,
  HTMLElement: Nodo,
  Element: Nodo,
  HTMLInputElement: Nodo,
  HTMLSelectElement: Nodo,
  HTMLTextAreaElement: Nodo,
  Text: Texto,
  fetch: async () => {
    throw new Error('Estas pruebas no admiten red');
  },
})) {
  anteriores.set(nombre, Object.getOwnPropertyDescriptor(globalThis, nombre));
  Object.defineProperty(globalThis, nombre, { configurable: true, writable: true, value: valor });
}
after(() => {
  for (const [nombre, descriptor] of anteriores) {
    if (descriptor) {
      Object.defineProperty(globalThis, nombre, descriptor);
    } else {
      Reflect.deleteProperty(globalThis, nombre);
    }
  }
});

export function prepararDom() {
  pagina.body = new Nodo('body');
  pagina.activeElement = null;
  for (const id of [
    'compositor',
    'form-ocupacion',
    'tarjeta-ocupacion',
    'sugerencias',
    'form-tareas',
    'rc-estado',
    'avisos-tareas',
    'bloques-oficiales',
    'lista-tareas',
    'ocupacion-elegida',
    'revisar-ocupacion',
    'boton-anadir',
  ]) {
    const elemento = new Nodo(id.startsWith('form-') || id === 'compositor' ? 'form' : 'div');
    elemento.id = id;
    pagina.body.append(elemento);
  }
  const boton = new Nodo('button');
  boton.type = 'submit';
  buscar('compositor').append(boton);
  const tarjeta = new Nodo('section');
  tarjeta.id = 'tarjeta-tareas';
  const editor = new Nodo('form');
  editor.id = 'form-tarea-nueva';
  for (const [id, etiqueta] of [
    ['texto-tarea-nueva', 'input'],
    ['estado-tarea-nueva', 'p'],
    ['guardar-tarea-nueva', 'button'],
    ['cancelar-tarea-nueva', 'button'],
  ] as const) {
    const elemento = new Nodo(etiqueta);
    elemento.id = id;
    editor.append(elemento);
  }
  tarjeta.append(editor);
  pagina.body.append(tarjeta);
}

export function buscar(id: string): Nodo {
  const nodo = pagina.getElementById(id);
  assert.ok(nodo instanceof Nodo, id);
  return nodo;
}
export function html(nodo: Nodo): HTMLElement {
  return nodo as unknown as HTMLElement;
}
