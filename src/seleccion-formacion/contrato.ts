import type { OfertaCatalogo, ReferenciaEntregaCatalogo } from '../catalogo-cursos/contrato.ts';
import type { IdiomaConOrigen } from '../catalogo-cursos/proyeccion-listado.ts';
import type { Aprendizaje, ReferenciaRegistro, RevisionAprendizaje } from './aprendizaje.ts';

export const ETAPAS = ['inicial', 'intermedio', 'avanzado'] as const;
export type Etapa = (typeof ETAPAS)[number];
export const CRITERIOS = {
  inicial: ['tarea_sencilla', 'privacidad', 'contraste'],
  intermedio: ['tarea_real', 'mejorar_instrucciones', 'criterios_explicitos'],
  avanzado: ['procedimiento_verificable', 'fuentes_y_limites', 'caso_complejo'],
} as const;
export type Criterio = (typeof CRITERIOS)[Etapa][number];
export type TextoRevisado = Readonly<Record<'es' | 'ca', string>>;
export type ViaAvanzada = 'verificacion_rigurosa' | 'automatizacion_supervisada';
export interface CoberturaRevisada {
  readonly criterio: Criterio;
  readonly afirmaciones: readonly string[];
  readonly justificacion: TextoRevisado;
  readonly via: ViaAvanzada | null;
}
export interface FichaAprendizaje {
  readonly programa_id: string;
  readonly idioma_ficha: string | null;
  readonly aprendizaje: Aprendizaje;
  readonly requisitos: 'publicados' | 'no_publicados' | 'sin_verificar';
  readonly cobertura: readonly CoberturaRevisada[];
  readonly revision: RevisionAprendizaje;
}
export interface CaminoRevisado {
  readonly id: string;
  readonly etapa: Etapa;
  readonly programas: readonly string[];
  readonly justificacion: TextoRevisado;
  readonly revision: RevisionAprendizaje;
}
export interface CompaneroAprendizaje {
  readonly schema_version: 1;
  readonly catalogo: ReferenciaEntregaCatalogo;
  readonly registro: ReferenciaRegistro;
  readonly registro_json: string;
  readonly fichas: readonly FichaAprendizaje[];
  readonly caminos: readonly CaminoRevisado[];
}
export interface PreferenciasSeleccion {
  readonly etapa: Etapa;
  readonly idiomas: readonly string[];
  readonly modalidad: 'en-linea' | 'presencial' | 'cualquiera';
  readonly aceptaRegistro: boolean | null;
  readonly desde?: string;
  readonly requisitosConfirmados: readonly string[];
  readonly excluidos: readonly string[];
}
export type MotivoDescarte =
  | 'sin_oferta_vigente'
  | 'coste_no_acreditado'
  | 'idioma_no_acreditado'
  | 'modalidad_no_coincide'
  | 'registro_no_aceptado'
  | 'fuera_de_fecha'
  | 'requisitos_sin_verificar'
  | 'requisito_sin_confirmar'
  | 'aprendizaje_pendiente'
  | 'excluido';
export interface RecursoSeleccionado {
  readonly oferta: OfertaCatalogo;
  readonly ficha: FichaAprendizaje;
  readonly cobertura: readonly CoberturaRevisada[];
}
export interface CaminoSeleccionado {
  readonly id: string;
  readonly justificacion: TextoRevisado;
  readonly recursos: readonly RecursoSeleccionado[];
  readonly huecos: readonly Criterio[];
  readonly completo: boolean;
  readonly programasPendientes: readonly string[];
}
export type CasoRequisito = 'condicion' | 'informativa' | 'sin_revisar';
export interface RequisitoRevisado {
  readonly id: string;
  readonly programa_id: string;
  readonly caso: CasoRequisito;
  readonly descripcion: string;
  readonly idioma: string | null;
  readonly resumen: TextoRevisado | null;
}
export type BloquePlan = 'ia' | 'digital';
export type DatoPorConfirmar = 'registro_previo' | 'idioma' | 'modalidad';
export interface OpcionPlan {
  readonly bloque: BloquePlan;
  readonly oferta: OfertaCatalogo;
  readonly aprendizaje: FichaAprendizaje | null;
  readonly requisitos: readonly RequisitoRevisado[];
  readonly proveedor: string;
  readonly motivo: TextoRevisado;
  readonly idioma: IdiomaConOrigen;
  readonly porConfirmar: readonly DatoPorConfirmar[];
}
export interface OpcionesPlan {
  readonly ia: readonly OpcionPlan[];
  readonly digital: readonly OpcionPlan[];
}
export interface SeleccionFormacion {
  readonly schema_version: 2;
  readonly opciones: OpcionesPlan;
  readonly calculado_el: string;
  readonly etapa: Etapa;
  readonly estado: 'completa' | 'parcial' | 'sin_oferta';
  readonly camino: CaminoSeleccionado | null;
  readonly complementarios: readonly RecursoSeleccionado[];
  readonly descartes: readonly { readonly programa_id: string; readonly motivo: MotivoDescarte }[];
  readonly huecos: readonly Criterio[];
  readonly requisitosPendientes: readonly RequisitoRevisado[];
}
export class AprendizajeNoValido extends Error {}
