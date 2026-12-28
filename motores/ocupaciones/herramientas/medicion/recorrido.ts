import { describir } from './pantalla.ts';
import type { Eleccion, Postura } from './propuestas.ts';
import { anotarPostura, elegirConPostura, posturaInicial } from './propuestas.ts';
import type { Persona, Simulacion } from './respuestas.ts';
import { responderConRuido } from './ruido.ts';
import type { Paso, PasoPropuesta, Respuesta, SalidaDePantalla } from './tipos.ts';
import { esDecidido, esPregunta, esPropuesta } from './tipos.ts';

const LARGO_DEL_PASO = 40;

export interface Accion {
  readonly respuesta?: Respuesta;
  readonly pasoTexto?: string;
  readonly pregunta?: boolean;
  readonly propuesta?: boolean;
  readonly rechazo?: boolean;
  readonly fin?: string;
  readonly grupo?: string | null;
  readonly esco?: string | null;
}

export interface Estado {
  readonly texto: string;
  readonly respuestas: readonly Respuesta[];
  readonly anadido: string;
}

export interface Recorrido {
  readonly final: string;
  readonly grupo: string | null | undefined;
  readonly preguntas: number;
  readonly propuestas: number;
  readonly pasos: readonly string[];
  readonly segundaConLaSuya: boolean | null;
  readonly esco?: string | null;
  readonly acciones?: number;
  readonly traza?: readonly object[];
}

const elegido = (paso: PasoPropuesta, e: Eleccion): string | null => {
  if (e.tipo === 'si') {
    return paso.mejor.grupo;
  }
  return e.tipo === 'alternativa' ? e.alternativa.hipotesis.grupo : null;
};

function textoDeLaPropuesta(paso: PasoPropuesta, e: Eleccion, grupo: string | null): string {
  const respuestaCorta = e.tipo === 'no' ? 'no' : (grupo ?? '');
  return `propuesta ${paso.mejor.grupo}${paso.local ? ' (pantalla)' : ''}=${e.tipo === 'si' ? 'si' : respuestaCorta}`;
}

function finalEnLaPantalla(paso: PasoPropuesta, e: Eleccion, persona: Persona, pasoTexto: string): Accion {
  const grupo = elegido(paso, e);
  if (!grupo) {
    return { fin: 'a_familias', grupo: null, pasoTexto, propuesta: true };
  }
  const esco = e.tipo === 'alternativa' ? e.alternativa.hipotesis.ocupacion?.esco : paso.mejor.ocupacion?.esco;
  return { fin: grupo === persona.grupo ? 'bien' : 'mal', grupo, esco: esco ?? null, pasoTexto, propuesta: true };
}

function anteLaPropuesta(sim: Simulacion, paso: PasoPropuesta, persona: Persona, postura: Postura): Accion {
  const e = elegirConPostura(sim, paso, persona, postura);
  const pasoTexto = textoDeLaPropuesta(paso, e, elegido(paso, e));
  if (paso.local) {
    return finalEnLaPantalla(paso, e, persona, pasoTexto);
  }
  const opcion = e.tipo === 'alternativa' ? e.alternativa.id : e.tipo;
  return { respuesta: { pregunta: paso.id as string, opcion }, pasoTexto, propuesta: true, rechazo: e.tipo === 'no' };
}

export function actuar(sim: Simulacion, paso: Paso, persona: Persona, postura: Postura = new Map()): Accion {
  if (esPregunta(paso)) {
    const r = responderConRuido(sim, paso.pregunta, persona);
    const pasoTexto = `${paso.pregunta.id.slice(0, LARGO_DEL_PASO)}=${r}`;
    return { respuesta: { pregunta: paso.pregunta.id, opcion: r }, pasoTexto, pregunta: true };
  }
  if (esPropuesta(paso)) {
    return anteLaPropuesta(sim, paso, persona, postura);
  }
  if (esDecidido(paso)) {
    return { fin: paso.grupo === persona.grupo ? 'bien' : 'mal', grupo: paso.grupo, esco: paso.esco ?? null };
  }
  return { fin: 'sin_resultado', grupo: null };
}

function pasoDeLaTraza(sim: Simulacion, paso: Paso, persona: Persona & { idioma: string }, a: Accion): object {
  const vista = describir(sim.motor.datos, paso, persona.idioma);
  return {
    tipo: paso.tipo,
    ...(esPregunta(paso)
      ? { pregunta: paso.pregunta.tipo, id: paso.pregunta.id }
      : { id: (paso as { id?: string }).id ?? null }),
    mostrados: vista.grupos,
    suyo: vista.grupos.includes(persona.grupo),
    respuesta: a.respuesta?.opcion ?? null,
    ...(a.fin ? { fin: a.fin } : {}),
    ...(paso.motivo ? { motivo: paso.motivo } : {}),
  };
}

function actualizarPostura(postura: Postura, paso: Paso, a: Accion): void {
  if (a.respuesta && esPropuesta(paso)) {
    anotarPostura(postura, paso.mejor.grupo, a.respuesta.opcion);
  } else if (a.respuesta && ['grupo', 'area'].includes(a.respuesta.pregunta.split(':')[0] ?? '')) {
    postura.delete(a.respuesta.opcion);
  }
}

interface Cuenta {
  preguntas: number;
  propuestas: number;
  segundaConLaSuya: boolean | null;
  readonly pasos: string[];
  readonly traza: object[];
}

function contar(cuenta: Cuenta, a: Accion, traza: object | null): void {
  if (traza) {
    cuenta.traza.push(traza);
  }
  if (a.pasoTexto) {
    cuenta.pasos.push(a.pasoTexto);
  }
  cuenta.preguntas += a.pregunta ? 1 : 0;
  cuenta.propuestas += a.propuesta ? 1 : 0;
}

function cierre(
  sim: Simulacion,
  cuenta: Cuenta,
  fin: { final: string; grupo: string | null | undefined },
  extra: {
    esco: string | null;
    acciones: number;
  },
): Recorrido {
  const { preguntas, propuestas, pasos, segundaConLaSuya } = cuenta;
  return {
    ...fin,
    preguntas,
    propuestas,
    pasos,
    segundaConLaSuya,
    ...(sim.opciones.traza ? { ...extra, traza: cuenta.traza } : {}),
  };
}

export function recorrer(
  sim: Simulacion,
  persona: Persona & { idioma: string },
  estado: Estado,
  primero: SalidaDePantalla,
): Recorrido {
  const respuestas = [...estado.respuestas];
  const cuenta: Cuenta = { preguntas: 0, propuestas: 0, segundaConLaSuya: null, pasos: [], traza: [] };
  const postura = posturaInicial(respuestas);
  let actual = primero;
  for (let n = 0; n < sim.opciones.maxPasos; n++) {
    const { paso } = actual;
    if (n === 1) {
      cuenta.segundaConLaSuya = describir(sim.motor.datos, paso, persona.idioma).grupos.includes(persona.grupo);
    }
    const a = actuar(sim, paso, persona, postura);
    actualizarPostura(postura, paso, a);
    contar(cuenta, a, sim.opciones.traza ? pasoDeLaTraza(sim, paso, persona, a) : null);
    if (a.fin) {
      return cierre(sim, cuenta, { final: a.fin, grupo: a.grupo }, { esco: a.esco ?? null, acciones: n + 1 });
    }
    respuestas.push(a.respuesta as Respuesta);
    const anadido = estado.anadido ? { anadido: estado.anadido } : {};
    actual = sim.motor.pasoDePantalla(sim.motor.datos, sim.motor.atributos, {
      texto: estado.texto,
      idioma: persona.idioma,
      respuestas,
      ...anadido,
    });
  }
  return cierre(sim, cuenta, { final: 'tope', grupo: null }, { esco: null, acciones: sim.opciones.maxPasos });
}
