export type Tiempo = 'mucho' | 'algo' | 'poco';

export interface TareaEntrada {
  id: string;
  texto: string;
  tiempo: Tiempo;
  referencia?: { tareaOit: string; relacion: 'propia' | 'equivalente' } | undefined;
  estimacion?:
    | {
        valor: number;
        margen: [number, number];
        origen: 'faro' | 'faro-sin-validar' | 'ejemplo';
        referenciaCercana?: string | undefined;
        competencias?: string[] | undefined;
        iaPodria?: string | undefined;
        loTuyo?: string | undefined;
        firma?: string | undefined;
        referencias?: 'ocupacion' | 'subgrupo' | 'oit' | undefined;
        incierta?: boolean | undefined;
      }
    | undefined;
}

export interface Entrada {
  ocupacionEsco?: string | undefined;
  isco08?: string | undefined;
  isco08Secundario?: string | undefined;
  ocupacionPersona?: string | undefined;
  grupoPropuestoPorIa?: boolean | undefined;
  sinIa?: boolean | undefined;
  tareas: TareaEntrada[];
  fecha: string;
}
