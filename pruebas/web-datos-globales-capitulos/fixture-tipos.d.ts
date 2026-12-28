import type { DatosGlobales } from '../../web/scripts/datos-globales/datos.js';

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends object ? Mutable<T[K]> : T[K] };
export type Crudos = Mutable<DatosGlobales>;
export type ValorCrudo = Crudos['territorios'][number]['valores'][number];
