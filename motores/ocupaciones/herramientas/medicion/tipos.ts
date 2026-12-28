export type PorIdioma = Readonly<Record<string, string>>;

export interface DatosDelPaquete {
  readonly esco: { readonly ocupaciones: Readonly<Record<string, { readonly isco08?: string } | undefined>> };
}

export interface GrupoDeAtributos {
  readonly tr?: readonly number[];
  readonly cm?: Readonly<Record<string, number>>;
  readonly un?: number;
  readonly cp?: number;
  readonly ta?: readonly string[];
}

export interface TareaDeAtributos {
  readonly es?: string;
  readonly ca?: string;
  readonly ve?: readonly (readonly [string, number])[];
}

export interface Atributos {
  readonly grupos: Readonly<Record<string, GrupoDeAtributos | undefined>>;
  readonly tareas: Readonly<Record<string, TareaDeAtributos | undefined>>;
}

export interface Opcion {
  readonly id: string | number;
  readonly texto: string;
}

export interface Pregunta {
  readonly id: string;
  readonly tipo: string;
  readonly texto: string;
  readonly opciones: readonly Opcion[];
}

export interface Hipotesis {
  readonly grupo: string;
  readonly ocupacion?: { readonly esco?: string; readonly titulo?: PorIdioma };
  readonly tituloGrupo?: PorIdioma;
}

export interface Alternativa {
  readonly id: string;
  readonly hipotesis: Hipotesis;
}

export interface PasoPropuesta {
  readonly tipo: 'propuesta';
  readonly id?: string;
  readonly local?: boolean;
  readonly mejor: Hipotesis;
  readonly alternativas: readonly Alternativa[];
  readonly motivo?: string;
}

export interface PasoPregunta {
  readonly tipo: 'pregunta';
  readonly pregunta: Pregunta;
  readonly motivo?: string;
}

export interface PasoDecidido {
  readonly tipo: 'decidida';
  readonly grupo: string;
  readonly esco?: string;
  readonly motivo?: string;
}

export interface PasoOtro {
  readonly tipo: string;
  readonly id?: string;
  readonly motivo?: string;
}

export type Paso = PasoPropuesta | PasoPregunta | PasoDecidido | PasoOtro;

export const esPropuesta = (p: Paso): p is PasoPropuesta => p.tipo === 'propuesta';
export const esPregunta = (p: Paso): p is PasoPregunta => p.tipo === 'pregunta';
export const esDecidido = (p: Paso): p is PasoDecidido => p.tipo === 'decidida';

export interface Respuesta {
  readonly pregunta: string;
  readonly opcion: string;
}

export interface EntradaDePantalla {
  readonly texto: string;
  readonly idioma: string;
  readonly respuestas: Respuesta[];
  readonly anadido?: string;
}

export interface SalidaDePantalla {
  readonly paso: Paso;
  readonly lectura?: { readonly sinComprension?: boolean };
}

export interface CandidataLexica {
  readonly esco: string;
  readonly isco08?: string;
}

export interface Busqueda {
  readonly candidatas?: readonly CandidataLexica[];
  readonly soloSector?: string;
}

export interface Previa {
  readonly previa: { readonly grupos: readonly { readonly isco08: string; readonly p: number }[] } | null;
  readonly candidatas: readonly CandidataLexica[];
}

export interface Vectores {
  similitudes(texto: string, idioma: string): { readonly grupos: Iterable<readonly [string, number]> };
}

export interface Clasificador {
  readonly clases: readonly string[];
  predecir(texto: string, cuantos: number): readonly { readonly grupo: string }[];
}

export interface Motor {
  readonly datos: DatosDelPaquete;
  readonly atributos: Atributos;
  readonly pasoDePantalla: (
    datos: DatosDelPaquete,
    atributos: Atributos,
    entrada: EntradaDePantalla,
  ) => SalidaDePantalla;
  readonly buscar: (datos: DatosDelPaquete, texto: string, idioma: string) => Busqueda;
  readonly previaCalibrada: (datos: DatosDelPaquete, busqueda: Busqueda, contexto: object) => Previa;
  readonly textoParaVectores: ((datos: DatosDelPaquete, texto: string, busqueda: Busqueda) => string) | undefined;
  readonly entradaDelClasificador: (texto: string) => string;
  readonly vectores: Vectores | null;
  readonly clasificador: Clasificador | null;
  readonly huellaDelClasificador: string | null;
}
