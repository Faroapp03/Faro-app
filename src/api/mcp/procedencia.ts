import { VERSION_FARO } from '../../comun/version.ts';
import { citaOit } from '../../dominio/fuentes-y-avisos.ts';
import type { Lengua } from '../../dominio/lengua.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';

type Nivel = 'oficial' | 'complementaria' | 'faro';

export interface Fuente {
  cita: string;
  nivel: Nivel;
  licencia: string;
}

export interface Procedencia {
  fuentes: Fuente[];
  oficial: string;
  deFaro: string;
  faro: string;
}

export const LICENCIAS = {
  oit: 'CC BY 4.0, con la cita de la OIT y sus avisos de adaptación y de traducción.',
  notasPorTarea: 'Política de acceso abierto de la OIT: reutilizable citando a la OIT.',
  esco: '© Unión Europea; reutilización según el aviso legal de la Comisión Europea (Decisión 2011/833/UE), citando la fuente.',
  ine: 'CC BY 4.0, con la cita del INE.',
  idescat: 'Idescat: citar «elaboración propia a partir de datos del Idescat» con la fecha de actualización.',
  observatori: "Llicència oberta d'ús d'informació – Catalunya: citar la fuente y la fecha de actualización.",
  sepe: 'Aviso legal del SEPE (Ley 37/2007 y Real Decreto 1495/2011): «Origen de los datos: SEPE» y fecha.',
  soc: "ODC-BY 1.0 y Llicència oberta d'ús d'informació – Catalunya (SOC); © Unión Europea (EURES).",
  consorci: "Llicència oberta d'ús d'informació – Catalunya: citar la fuente y la fecha de la última actualización.",
  acreditacion:
    "Condiciones de reutilización del BOE («Basado en datos de la Agencia Estatal Boletín Oficial del Estado») y Llicència oberta d'ús d'informació – Catalunya (Agència FP.CAT).",
  faro: 'Elaboración de Faro, con licencia del proyecto.',
} as const;

export const ALCANCE =
  'Orientación, no decisión: los datos describen grupos de ocupaciones, no a una persona concreta, y no predicen qué le pasará a nadie.';

export function oficial(cita: string, licencia: string): Fuente {
  return { cita, nivel: 'oficial', licencia };
}

export function fuenteOit(datos: Datos, lengua: Lengua): Fuente {
  return oficial(citaOit(datos, lengua), LICENCIAS.oit);
}

export function fuenteEsco(lengua: Lengua): Fuente {
  return oficial(lengua.textos.fuentes.esco, LICENCIAS.esco);
}

export function fuenteIne(lengua: Lengua): Fuente {
  return oficial(lengua.textos.fuentes.ine, LICENCIAS.ine);
}

export function fuenteNotasPorTarea(lengua: Lengua): Fuente {
  return {
    cita: lengua.textos.fuentes.notasPorTarea,
    nivel: 'complementaria',
    licencia: LICENCIAS.notasPorTarea,
  };
}

export function procedencia(fuentes: Fuente[], queEsOficial: string, deFaro: string): Procedencia {
  return {
    fuentes,
    oficial: queEsOficial,
    deFaro: `${deFaro} ${ALCANCE}`,
    faro: VERSION_FARO,
  };
}
