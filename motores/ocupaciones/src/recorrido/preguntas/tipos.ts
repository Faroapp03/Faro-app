export type Idioma = 'es' | 'ca';

export interface CandidataBusqueda {
  readonly esco?: string;
  readonly isco08: string;
  readonly puntos: number;
  readonly titulo?: string;
  readonly tituloCa?: string;
  readonly extra?: number;
}

export interface PistaSector {
  readonly sector: string;
  readonly grupos: readonly string[];
  readonly palabra?: string;
}

export interface Respuesta {
  readonly pregunta: string;
  readonly opcion: string;
}

export interface Entrada {
  readonly candidatas: readonly CandidataBusqueda[];
  readonly idioma: Idioma;
  readonly respuestas: readonly Respuesta[];
  readonly pistas?: readonly PistaSector[];
  readonly necesitaPrecision?: string;
  readonly previa?: PreviaExplicita;
  readonly genero?: 'f' | 'm';
  readonly texto?: string;
  readonly area?: AreaDeTexto;
  readonly rechazados?: readonly string[];
  readonly reserva?: readonly string[];
  readonly reservaEnAlternativas?: boolean;
  readonly configuracion?: Partial<Configuracion>;
}

export interface AreaDeTexto {
  readonly nombre?: string;
  readonly frase?: { readonly es: string; readonly ca: string };
  readonly texto?: string;
  readonly ocupaciones: readonly {
    readonly esco: string;
    readonly isco08: string;
    readonly titulo?: string;
    readonly tituloCa?: string;
    readonly peso?: number;
  }[];
  readonly grupos?: readonly { readonly isco08: string; readonly peso?: number }[];
}

export interface PreviaExplicita {
  readonly grupos: readonly { readonly isco08: string; readonly p: number }[];
  readonly fondo: number;
  readonly ocupaciones?: readonly { readonly esco: string; readonly isco08: string; readonly p: number }[];
}

export interface Configuracion {
  readonly maxPreguntas: number;
  readonly umbralProponer: number;
  readonly umbralProponerSinPreguntas: number;
  readonly umbralProponerSinRival?: number;
  readonly rivalCercano?: number;
  readonly umbralAfirmar: number;
  readonly maxPropuestas: number;
  readonly factorRechazo: number;
  readonly umbralOcupacion: number;
  readonly error: number;
  readonly tau: number;
  readonly alfa: number;
  readonly pesoFondo: number;
  readonly alfaFondo: number;
  readonly pesoExtra: number;
  readonly pMinimaOpcion: number;
  readonly pMinimaPropuesta: number;
  readonly gananciaMinima: number;
}

export type TipoPregunta =
  | 'precision'
  | 'nivel1'
  | 'nivel2'
  | 'nivel3'
  | 'tarea'
  | 'trato'
  | 'campo'
  | 'universidad'
  | 'cuenta_propia'
  | 'ocupacion'
  | 'grupo'
  | 'area';

export interface Opcion {
  readonly id: string;
  readonly texto: string;
}

export interface Pregunta {
  readonly id: string;
  readonly tipo: TipoPregunta;
  readonly texto: string;
  readonly opciones: readonly Opcion[];
  readonly buscarYo: string;
}

export interface Hipotesis {
  readonly grupo: string;
  readonly confianza: number;
  readonly ocupacion?: { readonly esco: string; readonly titulo?: string; readonly tituloCa?: string };
}

export interface OcupacionProbable {
  readonly esco: string;
  readonly grupo: string;
  readonly titulo?: string;
  readonly confianza: number;
}

export type MotivoClasico = 'confianza' | 'tope' | 'sin_preguntas';
export type MotivoDeResultado = MotivoClasico | 'confirmada' | 'confirmada_grupo' | 'no_encontrada';

interface AlternativaDePropuesta {
  readonly id: string;
  readonly texto: string;
  readonly hipotesis: Hipotesis;
}

export interface PasoPropuesta {
  readonly tipo: 'propuesta';
  readonly id: string;
  readonly texto: string;
  readonly propuesta: Hipotesis;
  readonly opciones: readonly Opcion[];
  readonly alternativas: readonly AlternativaDePropuesta[];
  readonly numero: number;
  readonly maximo: number;
  readonly preguntasHechas: number;
  readonly buscarYo: string;
}

export interface PasoPregunta {
  readonly tipo: 'pregunta';
  readonly pregunta: Pregunta;
  readonly numero: number;
  readonly maximo: number;
  readonly provisional: readonly Hipotesis[];
}

export interface PasoResultado<M extends MotivoDeResultado = MotivoDeResultado> {
  readonly tipo: 'resultado';
  readonly mejor: Hipotesis;
  readonly alternativas: readonly Hipotesis[];
  readonly ocupaciones: readonly OcupacionProbable[];
  readonly preguntasHechas: number;
  readonly motivo: M;
  readonly rechazos: number;
}

export type Paso = PasoPregunta | PasoPropuesta | PasoResultado;

interface AtributosGrupo {
  readonly pr: number;
  readonly un?: number;
  readonly cp?: number;
  readonly tr?: readonly number[];
  readonly cm?: Readonly<Record<string, number>>;
  readonly ta: readonly string[];
}

interface AtributosTarea {
  readonly es: string;
  readonly ca: string;
  readonly ve: readonly (readonly [string, number])[];
}

export interface Atributos {
  readonly version: number;
  readonly fuentes: Readonly<Record<string, string>>;
  readonly grupos: Readonly<Record<string, AtributosGrupo>>;
  readonly tareas: Readonly<Record<string, AtributosTarea>>;
  readonly etiquetas3: Readonly<Record<string, { readonly es: string; readonly ca: string }>>;
  readonly etiquetas4: Readonly<Record<string, { readonly es: string; readonly ca: string }>>;
}
