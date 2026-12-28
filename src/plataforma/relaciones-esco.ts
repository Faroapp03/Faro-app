import type { DatosEsco } from '../dominio/tipos-paquete.ts';

type Relacion = DatosEsco['ocupaciones'][string]['competencias'] extends Iterable<infer Par> ? Par : never;

class RelacionesDeUnaOcupacion implements Iterable<Relacion> {
  private readonly codigos: Int32Array;
  private readonly inicio: number;
  private readonly fin: number;

  constructor(codigos: Int32Array, inicio: number, fin: number) {
    this.codigos = codigos;
    this.inicio = inicio;
    this.fin = fin;
  }

  *[Symbol.iterator](): Iterator<Relacion> {
    for (let i = this.inicio; i < this.fin; i++) {
      const codigo = this.codigos[i] as number;
      yield [codigo >> 1, codigo & 1 ? 'o' : 'e'];
    }
  }
}

export function conRelacionesCompactas(esco: DatosEsco): DatosEsco {
  const ocupaciones = Object.entries(esco.ocupaciones).map(([codigo, ocupacion]) => ({
    codigo,
    ocupacion,
    relaciones: [...ocupacion.competencias],
  }));
  const codigos = new Int32Array(ocupaciones.reduce((suma, { relaciones }) => suma + relaciones.length, 0));
  let posicion = 0;
  const compactas: [string, DatosEsco['ocupaciones'][string]][] = [];
  for (const { codigo, ocupacion, relaciones } of ocupaciones) {
    const inicio = posicion;
    for (const [indice, relacion] of relaciones) {
      if (relacion !== 'e' && relacion !== 'o') {
        throw new Error(`Relación ESCO desconocida en ${codigo}: ${relacion}`);
      }
      codigos[posicion++] = indice * 2 + (relacion === 'o' ? 1 : 0);
    }
    compactas.push([codigo, { ...ocupacion, competencias: new RelacionesDeUnaOcupacion(codigos, inicio, posicion) }]);
  }
  return { ...esco, ocupaciones: Object.fromEntries(compactas) };
}
