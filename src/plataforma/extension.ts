import type { IdSeccionPublica } from '../administracion/secciones-web.js';
import type { VarianteRecorrido } from './variantes-recorrido.ts';

export interface ImportacionCalculada {
  readonly archivo: string;
  readonly argumento: string;
  readonly tratamiento: 'reintento' | 'motor' | 'literal';
  readonly objetivo: string;
  readonly motivo: string;
}

export interface Extension {
  readonly id: Exclude<VarianteRecorrido, 'real'>;
  readonly entrada: string;
  readonly rutasProtegidas: readonly string[];
  readonly paginasConVersion: readonly string[];
  readonly rutasDeSeccion: Readonly<Partial<Record<IdSeccionPublica, readonly string[]>>>;
  readonly excepcionesCsp: {
    readonly carpetasDeJavaScript: readonly string[];
    readonly htmlInsertado: Readonly<Record<string, number>>;
    readonly enlacesInformativos: Readonly<Record<string, readonly string[]>>;
  };
  readonly publicacionesComunes: Readonly<Record<string, string>>;
  readonly proyectoTypeScript: { readonly nombre: string; readonly proyecto: string };
  readonly carpetaDePruebas: string;
  readonly importacionesCalculadas: readonly ImportacionCalculada[];
}
