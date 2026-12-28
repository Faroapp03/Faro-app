const SEPARADOR = '\n';

export function textosOrdenados(textos: readonly string[]): string[] {
  const ordenados = [...textos].sort();
  let cuantos = 0;
  for (const texto of ordenados) {
    if (cuantos === 0 || texto !== ordenados[cuantos - 1]) {
      ordenados[cuantos++] = texto;
    }
  }
  ordenados.length = cuantos;
  return ordenados;
}

export function estaEnLosOrdenados(ordenados: readonly string[], buscado: string): boolean {
  let desde = 0;
  let hasta = ordenados.length - 1;
  while (desde <= hasta) {
    const medio = (desde + hasta) >>> 1;
    const texto = ordenados[medio] as string;
    if (texto === buscado) {
      return true;
    }
    if (texto < buscado) {
      desde = medio + 1;
    } else {
      hasta = medio - 1;
    }
  }
  return false;
}

function comparar(unidos: string, inicio: number, fin: number, buscado: string): number {
  const largo = fin - inicio;
  const comun = Math.min(largo, buscado.length);
  for (let k = 0; k < comun; k++) {
    const diferencia = unidos.charCodeAt(inicio + k) - buscado.charCodeAt(k);
    if (diferencia !== 0) {
      return diferencia;
    }
  }
  return largo - buscado.length;
}

export class ListaOrdenada {
  private readonly unidos: string;
  private readonly inicios: Int32Array;

  constructor(ordenados: readonly string[]) {
    this.inicios = new Int32Array(ordenados.length + 1);
    let posicion = 0;
    for (let i = 0; i < ordenados.length; i++) {
      const texto = ordenados[i] as string;
      if (i > 0 && !((ordenados[i - 1] as string) < texto)) {
        const pareja = JSON.stringify([ordenados[i - 1], texto]);
        throw new Error(`La lista no está ordenada y sin repetir: ${pareja}`);
      }
      if (texto.includes(SEPARADOR)) {
        throw new Error(`Un texto de la lista lleva el separador: ${JSON.stringify(texto)}`);
      }
      this.inicios[i] = posicion;
      posicion += texto.length + SEPARADOR.length;
    }
    this.inicios[ordenados.length] = posicion;
    this.unidos = ordenados.join(SEPARADOR);
  }

  has(buscado: string): boolean {
    let desde = 0;
    let hasta = this.inicios.length - 2;
    while (desde <= hasta) {
      const medio = (desde + hasta) >>> 1;
      const fin = (this.inicios[medio + 1] as number) - SEPARADOR.length;
      const orden = comparar(this.unidos, this.inicios[medio] as number, fin, buscado);
      if (orden === 0) {
        return true;
      }
      if (orden < 0) {
        desde = medio + 1;
      } else {
        hasta = medio - 1;
      }
    }
    return false;
  }
}
