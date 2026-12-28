export const LARGO_MAXIMO_COMPARTIDO = 64;

function esObjetoSimple(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && Object.getPrototypeOf(valor) === Object.prototype;
}

function esDeJson(valor: unknown): valor is Record<string, unknown> | unknown[] {
  return Array.isArray(valor) || esObjetoSimple(valor);
}

type CopiaDe = (contenido: unknown) => string | undefined;

function compartirEnLista(lista: unknown[], copiaDe: CopiaDe): void {
  for (let i = 0; i < lista.length; i++) {
    const copia = copiaDe(lista[i]);
    if (copia !== undefined) {
      lista[i] = copia;
    }
  }
}

function compartirEnObjeto(objeto: Record<string, unknown>, copiaDe: CopiaDe): void {
  for (const clave of Object.keys(objeto)) {
    const copia = copiaDe(objeto[clave]);
    if (copia !== undefined) {
      objeto[clave] = copia;
    }
  }
}

export function conTextosCompartidos<Valor>(valor: Valor): Valor {
  const vistas = new Map<string, string>();
  const pendientes: unknown[] = [];
  const copiaDe: CopiaDe = (contenido) => {
    if (typeof contenido !== 'string') {
      if (esDeJson(contenido)) {
        pendientes.push(contenido);
      }
      return undefined;
    }
    if (contenido.length > LARGO_MAXIMO_COMPARTIDO) {
      return undefined;
    }
    const vista = vistas.get(contenido);
    if (vista === undefined) {
      vistas.set(contenido, contenido);
    }
    return vista;
  };
  copiaDe(valor);
  while (pendientes.length > 0) {
    const actual = pendientes.pop();
    if (Array.isArray(actual)) {
      compartirEnLista(actual, copiaDe);
    } else if (esObjetoSimple(actual)) {
      compartirEnObjeto(actual, copiaDe);
    }
  }
  return valor;
}
