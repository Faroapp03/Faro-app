import { tituloEnGenero } from './ocupaciones.ts';
import { BUSCAR_YO, PROPUESTA } from './textos.ts';
import type { Atributos, Hipotesis, Idioma, Opcion, Paso, Respuesta } from './tipos.ts';

export const PREFIJO_PROPUESTA = 'propuesta:';
const PREFIJO_ALTERNATIVA = 'alt:';
const SEPARADOR = ':';

export interface Decision {
  readonly grupo: string;
  readonly esco?: string;
  readonly motivo: 'confirmada' | 'confirmada_grupo';
}

export interface LecturaDePropuestas {
  readonly rechazadas: readonly string[];
  readonly decision: Decision | null;
  readonly ultimaFueRechazo: boolean;
  readonly alternativaPorConfirmar: { readonly grupo: string; readonly esco?: string } | null;
}

function idDePropuesta(h: Hipotesis): string {
  return `${PREFIJO_PROPUESTA}${h.grupo}${SEPARADOR}${h.ocupacion?.esco ?? ''}`;
}

function partes(id: string, prefijo: string): { grupo: string; esco?: string } {
  const [grupo = '', esco = ''] = id.slice(prefijo.length).split(SEPARADOR);
  return esco ? { grupo, esco } : { grupo };
}

function decisionDe(r: Respuesta): Decision | null {
  const propuesta = partes(r.pregunta, PREFIJO_PROPUESTA);
  if (r.opcion === 'si') {
    return { ...propuesta, motivo: 'confirmada' };
  }
  if (r.opcion === 'parecida') {
    return { grupo: propuesta.grupo, motivo: 'confirmada_grupo' };
  }
  if (r.opcion.startsWith(PREFIJO_ALTERNATIVA)) {
    return { ...partes(r.opcion, PREFIJO_ALTERNATIVA), motivo: 'confirmada' };
  }
  return null;
}

interface LecturaEnCurso {
  rechazadas: string[];
  decision: Decision | null;
  alternativaPorConfirmar: { grupo: string; esco?: string } | null;
  porAlternativa: { grupo: string; alternativa: string } | null;
}

function leerUna(r: Respuesta, e: LecturaEnCurso): void {
  e.alternativaPorConfirmar = null;
  if (r.opcion.startsWith(PREFIJO_ALTERNATIVA)) {
    if (e.decision) {
      return;
    }
    const elegida = partes(r.opcion, PREFIJO_ALTERNATIVA);
    if (e.rechazadas.includes(elegida.grupo)) {
      e.decision = { ...elegida, motivo: 'confirmada' };
    } else {
      const propuesto = partes(r.pregunta, PREFIJO_PROPUESTA).grupo;
      e.rechazadas.push(propuesto);
      e.alternativaPorConfirmar = elegida;
      e.porAlternativa = { grupo: propuesto, alternativa: elegida.grupo };
    }
    return;
  }
  e.decision = e.decision ?? decisionDe(r);
  if (r.opcion === 'no') {
    const rechazado = partes(r.pregunta, PREFIJO_PROPUESTA).grupo;
    e.rechazadas.push(rechazado);
    deshacerRechazoPorAlternativa(e, rechazado);
  }
  e.porAlternativa = null;
}

function deshacerRechazoPorAlternativa(e: LecturaEnCurso, rechazado: string): void {
  if (e.porAlternativa?.alternativa !== rechazado) {
    return;
  }
  const i = e.rechazadas.indexOf(e.porAlternativa.grupo);
  if (i >= 0) {
    e.rechazadas.splice(i, 1);
  }
}

export function leerPropuestas(respuestas: readonly Respuesta[]): LecturaDePropuestas {
  const e: LecturaEnCurso = { rechazadas: [], decision: null, alternativaPorConfirmar: null, porAlternativa: null };
  for (const r of respuestas.filter((x) => x.pregunta.startsWith(PREFIJO_PROPUESTA))) {
    leerUna(r, e);
  }
  const ultima = respuestas.at(-1);
  const deUnaPropuesta = ultima?.pregunta.startsWith(PREFIJO_PROPUESTA) ? ultima : undefined;
  return {
    rechazadas: e.rechazadas,
    decision: e.decision,
    ultimaFueRechazo: deUnaPropuesta?.opcion === 'no',
    alternativaPorConfirmar: deUnaPropuesta?.opcion.startsWith(PREFIJO_ALTERNATIVA) ? e.alternativaPorConfirmar : null,
  };
}

function titulo(a: Atributos, h: Hipotesis, d: DatosDePropuesta): { texto: string; esOcupacion: boolean } {
  const { idioma } = d;
  const o = h.ocupacion;
  const deOcupacion = idioma === 'ca' ? (o?.tituloCa ?? o?.titulo) : o?.titulo;
  if (deOcupacion) {
    return { texto: tituloEnGenero(deOcupacion, d.genero, idioma), esOcupacion: true };
  }
  return { texto: a.etiquetas4[h.grupo]?.[idioma] ?? h.grupo, esOcupacion: false };
}

interface DatosDePropuesta {
  readonly propuesta: Hipotesis;
  readonly alternativas: readonly Hipotesis[];
  readonly idioma: Idioma;
  readonly numero: number;
  readonly maximo: number;
  readonly preguntasHechas: number;
  readonly genero?: 'f' | 'm' | undefined;
}

export function pasoDePropuesta(a: Atributos, d: DatosDePropuesta): Paso {
  const t = titulo(a, d.propuesta, d);
  const plantilla = t.esOcupacion ? PROPUESTA.ocupacion : PROPUESTA.grupo;
  const opciones: Opcion[] = [
    { id: 'si', texto: PROPUESTA.si[d.idioma] },
    ...(t.esOcupacion ? [{ id: 'parecida', texto: PROPUESTA.parecida[d.idioma] }] : []),
    { id: 'no', texto: PROPUESTA.no[d.idioma] },
  ];
  return {
    tipo: 'propuesta',
    id: idDePropuesta(d.propuesta),
    texto: plantilla[d.idioma].replace('{titulo}', t.texto),
    propuesta: d.propuesta,
    opciones,
    alternativas: d.alternativas.map((h) => ({
      id: `${PREFIJO_ALTERNATIVA}${h.grupo}${SEPARADOR}${h.ocupacion?.esco ?? ''}`,
      texto: titulo(a, h, d).texto,
      hipotesis: h,
    })),
    numero: d.numero,
    maximo: d.maximo,
    preguntasHechas: d.preguntasHechas,
    buscarYo: BUSCAR_YO[d.idioma],
  };
}
