import { cargarIndice, normalizarVector, type VectoresGuardados, vectorDe } from '../comun/vectores.ts';
import type { Datos } from './tipos-paquete.ts';

function mismoEspacio(uno: VectoresGuardados, otro: VectoresGuardados): boolean {
  return uno.modelo === otro.modelo && uno.dimensiones === otro.dimensiones;
}

function vectoresDeSusTareas(datos: Datos, isco: string | undefined): Float32Array[] {
  const vectoresOit = datos.vectores;
  if (!vectoresOit || !isco) {
    return [];
  }
  const indice = cargarIndice(vectoresOit);
  return Object.entries(datos.oit.tareas)
    .filter(([, tarea]) => tarea.isco08 === isco)
    .map(([id]) => vectorDe(indice, id))
    .filter((vector): vector is Float32Array => vector !== null);
}

function sumarMedia(base: Float32Array, vectores: readonly Float32Array[]): Float32Array {
  const cuantos = vectores.length;
  for (const vector of vectores) {
    for (let j = 0; j < base.length; j++) {
      base[j] = (base[j] as number) + (vector[j] as number) / cuantos;
    }
  }
  return base;
}

export function consultaOcupacion(datos: Datos, esco: string): Float32Array | null {
  if (!datos.vectoresFormacion) {
    return null;
  }
  const { ocupaciones, especialidades } = datos.vectoresFormacion;
  if (!mismoEspacio(ocupaciones, especialidades) || (datos.vectores && !mismoEspacio(ocupaciones, datos.vectores))) {
    return null;
  }
  const vectorNombre = vectorDe(cargarIndice(ocupaciones), esco);
  if (!vectorNombre) {
    return null;
  }
  const vectoresTareas = vectoresDeSusTareas(datos, datos.esco.ocupaciones[esco]?.isco08);
  return normalizarVector(sumarMedia(Float32Array.from(vectorNombre), vectoresTareas));
}

export function consultaGrupo(datos: Datos, isco: string): Float32Array | null {
  if (
    datos.vectores &&
    datos.vectoresFormacion &&
    !mismoEspacio(datos.vectores, datos.vectoresFormacion.especialidades)
  ) {
    return null;
  }
  const vectoresTareas = vectoresDeSusTareas(datos, isco);
  const primero = vectoresTareas[0];
  if (!primero) {
    return null;
  }
  return normalizarVector(sumarMedia(new Float32Array(primero.length), vectoresTareas));
}
