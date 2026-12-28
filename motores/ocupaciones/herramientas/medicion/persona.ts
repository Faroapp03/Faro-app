import { vecinoDe } from './azar.ts';
import type { Caso } from './bancos.ts';
import { grupoDe } from './bancos.ts';
import type { Vista } from './pantalla.ts';
import { claseDeLaPersona, describir } from './pantalla.ts';
import type { Recorrido } from './recorrido.ts';
import { actuar, recorrer } from './recorrido.ts';
import type { Persona, Simulacion } from './respuestas.ts';
import type { PasoPropuesta, Respuesta, SalidaDePantalla } from './tipos.ts';
import { esPropuesta } from './tipos.ts';

export type Recuperadores = Readonly<Record<string, readonly string[] | null>>;

export interface Primera {
  readonly salida: SalidaDePantalla;
  readonly vista: Vista;
}

type PersonaDelCaso = Persona & { readonly idioma: string };

function puesto(lista: readonly string[] | null, g: string): number | null {
  if (!lista) {
    return null;
  }
  const i = lista.indexOf(g);
  return i >= 0 ? i + 1 : 0;
}

function anadidoDe(sim: Simulacion, persona: PersonaDelCaso): string | null {
  const t = sim.motor.atributos.grupos[persona.grupo]?.ta?.[0];
  const idioma: 'es' | 'ca' = persona.idioma === 'ca' ? 'ca' : 'es';
  const texto = t ? sim.motor.atributos.tareas[t]?.[idioma] : null;
  return texto ? String(texto) : null;
}

function loCuentoTrasNo(sim: Simulacion, caso: Caso, yo: PersonaDelCaso, no: Respuesta): object | null {
  const nuevo = anadidoDe(sim, yo);
  if (!nuevo) {
    return null;
  }
  const estado = { texto: `${caso.texto}. ${nuevo}`, respuestas: [no], anadido: nuevo };
  const m = sim.motor;
  const entrada = { texto: estado.texto, idioma: caso.idioma, respuestas: estado.respuestas, anadido: nuevo };
  const paso = m.pasoDePantalla(m.datos, m.atributos, entrada);
  const r = recorrer(sim, yo, estado, paso);
  const vista = describir(m.datos, paso.paso, caso.idioma);
  const { final, grupo, preguntas, propuestas } = r;
  return { final, grupo, preguntas, propuestas, pantalla: vista.texto, suyaALaVista: vista.grupos.includes(yo.grupo) };
}

function trasElNo(sim: Simulacion, caso: Caso, yo: PersonaDelCaso, primera: Primera): object {
  const paso = primera.salida.paso as PasoPropuesta;
  const no: Respuesta = { pregunta: paso.id as string, opcion: 'no' };
  const m = sim.motor;
  const trasNo = m.pasoDePantalla(m.datos, m.atributos, { texto: caso.texto, idioma: caso.idioma, respuestas: [no] });
  const atras = m.pasoDePantalla(m.datos, m.atributos, { texto: caso.texto, idioma: caso.idioma, respuestas: [] });
  const caminos: Record<string, unknown> = {
    atrasDevuelveLaMisma: describir(m.datos, atras.paso, caso.idioma).texto === primera.vista.texto,
    trasNo: describir(m.datos, trasNo.paso, caso.idioma).texto,
  };
  const loCuento = loCuentoTrasNo(sim, caso, yo, no);
  if (loCuento) {
    caminos.loCuentoTrasNo = loCuento;
  }
  return caminos;
}

function deLaTraza(recuperadores: Recuperadores | null, yo: PersonaDelCaso, recorrido: Recorrido): object {
  if (!recuperadores) {
    return {};
  }
  const bien = recorrido.final === 'bien' && yo.esco.length;
  return {
    puestos: Object.fromEntries(Object.entries(recuperadores).map(([k, lista]) => [k, puesto(lista, yo.grupo)])),
    escoBien: bien ? yo.esco.includes(recorrido.esco ?? '') : null,
  };
}

export function medirPersona(
  sim: Simulacion,
  caso: Caso,
  g: string,
  contexto: { primera: Primera; recuperadores: Recuperadores | null },
): object {
  const { primera, recuperadores } = contexto;
  const claveDeRuido = sim.clavesDeRuido.get(caso.banco);
  if (claveDeRuido === undefined) {
    throw new Error(`el banco «${caso.banco}» no tiene clave de ruido`);
  }
  const clave = `${claveDeRuido}/${caso.id}#${g}`;
  const esco = caso.validas.esco.filter((e) => grupoDe(sim.motor.datos, e) === g);
  const yo: PersonaDelCaso = {
    grupo: g,
    esco,
    clave,
    vecino: vecinoDe(sim.motor.atributos, g, clave, sim.azar),
    idioma: caso.idioma,
  };
  const recorrido = recorrer(sim, yo, { texto: caso.texto, respuestas: [], anadido: '' }, primera.salida);
  const resultado = {
    grupo: g,
    principal: g === caso.principal,
    pantalla: claseDeLaPersona(primera.vista, g, primera.salida.lectura?.sinComprension),
    recorrido,
    ...deLaTraza(recuperadores, yo, recorrido),
  };
  const paso = primera.salida.paso;
  if (esPropuesta(paso) && !paso.local && actuar(sim, paso, yo).rechazo) {
    return { ...resultado, ...trasElNo(sim, caso, yo, primera) };
  }
  return resultado;
}
