import { normalizar } from '../../../../src/comun/texto.ts';
import type { PistaDeSector, Sector } from './contexto.ts';
import lista from './marcas.json' with { type: 'json' };

interface Actividad {
  sector: Sector;
  cnae: string;
  actividad: string;
  ocupaciones: readonly string[];
}

export interface MarcaEncontrada {
  nombre: string;
  forma: string;
  actividad: Actividad;
}

const PREPOSICIONES = new Set(['en', 'a', 'al', 'de', 'del', 'd', 'per', 'para', 'pa', 'amb', 'con', 'pel']);

const FORMAS = lista.marcas.flatMap((marca) =>
  marca.formas.map((forma) => ({
    palabras: normalizar(forma).split(' '),
    nombre: marca.nombre,
    actividad: (lista.actividades as Record<string, Actividad>)[marca.actividad] as Actividad,
    conPreposicion: 'conPreposicion' in marca && marca.conPreposicion === true,
  })),
);

export function marcasDelTexto(texto: string): MarcaEncontrada[] {
  const palabras = normalizar(texto).split(' ');
  const encontradas = new Map<string, MarcaEncontrada>();
  for (const forma of FORMAS) {
    for (let i = 0; i + forma.palabras.length <= palabras.length; i++) {
      const coincide = forma.palabras.every((palabra, j) => palabras[i + j] === palabra);
      const valida = !forma.conPreposicion || PREPOSICIONES.has(palabras[i - 1] ?? '');
      if (coincide && valida && !encontradas.has(forma.nombre)) {
        encontradas.set(forma.nombre, {
          nombre: forma.nombre,
          forma: forma.palabras.join(' '),
          actividad: forma.actividad,
        });
      }
    }
  }
  return [...encontradas.values()];
}

export function pistaDeLaMarca(marca: MarcaEncontrada, isco08De: (esco: string) => string | undefined): PistaDeSector {
  const grupos = [...new Set(marca.actividad.ocupaciones.map(isco08De).filter((g): g is string => !!g))];
  return {
    sector: marca.actividad.sector,
    palabra: marca.forma,
    grupos,
    marca: marca.nombre,
    cnae: marca.actividad.cnae,
  };
}
