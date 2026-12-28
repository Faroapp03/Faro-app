import { sinTextoEnBase64 } from '../comun/vectores.ts';
import { catalanConErratas, escoConErratas } from '../dominio/erratas-esco.ts';
import { comprobarTich } from '../dominio/forma-del-dato-tich.ts';
import type { Datos } from '../dominio/tipos-paquete.ts';
import { conRelacionesCompactas } from './relaciones-esco.ts';

export const MANIFIESTO = 'manifiesto.json';

export const ARCHIVOS_EXTRA_DEL_PAQUETE = {
  vectoresMovil: 'vectores-movil.json',
  clasificadorMovil: 'clasificador-movil.json',
} as const;

export const ARCHIVO_DE_CADA_PARTE = {
  esco: 'esco.json',
  oit: 'oit.json',
  clasificaciones: 'clasificaciones.json',
  cambra: 'exposicion-cambra.json',
  textos: 'textos.json',
  vectores: 'vectores-oit.json',
  eures: 'correspondencia-eures.json',
  formacion: 'formacion.json',
  consorci: 'consorci.json',
  enlaces: 'enlaces-comprobados.json',
  citilab: 'citilab.json',
  formacionAbierta: 'formacion-abierta.json',
  barcelonaActiva: 'barcelonactiva.json',
  fundae: 'fundae.json',
  comarcas: 'comarcas.json',
  temarios: 'temarios.json',
  vectoresFormacion: 'vectores-formacion.json',
  cataluna: 'cataluna.json',
  ocupados: 'ocupados.json',
  censo: 'censo.json',
  tich: 'tich.json',
  salarios: 'salarios.json',
  observatori: 'observatori.json',
  mercado: 'mercado.json',
  empresas: 'empresas.json',
  sectores: 'sectores.json',
  metodos: 'metodos.json',
  catalan: 'catalan.json',
  acreditacion: 'acreditacion.json',
  perfilesSepe: 'perfiles-sepe.json',
  certificadosSepe2016: 'certificados-sepe-2016.json',
  necesidades: 'sepe-necesidades.json',
  actic: 'actic.json',
} as const satisfies Record<keyof Datos, string>;

export type ArchivoDelPaquete = (typeof ARCHIVO_DE_CADA_PARTE)[keyof Datos];

export const PARTES = Object.keys(ARCHIVO_DE_CADA_PARTE) as readonly (keyof Datos)[];

type PartesObligatorias = { [Parte in keyof Datos]-?: object extends Pick<Datos, Parte> ? never : Parte }[keyof Datos];

const OBLIGATORIAS: Record<PartesObligatorias, true> = {
  esco: true,
  oit: true,
  clasificaciones: true,
  cambra: true,
  textos: true,
};

export function esObligatoria(parte: keyof Datos): boolean {
  return Object.hasOwn(OBLIGATORIAS, parte);
}

export const PARTES_DEL_RECORRIDO: readonly (keyof Datos)[] = [
  'esco',
  'clasificaciones',
  'catalan',
  'eures',
  'oit',
  'textos',
  'ocupados',
];

export const PARTES_DEL_PRIMER_ANALISIS: readonly (keyof Datos)[] = PARTES.filter(
  (parte) => esObligatoria(parte) || PARTES_DEL_RECORRIDO.includes(parte),
);

export const ARCHIVOS_DEL_PRIMER_ANALISIS: readonly string[] = [
  ...PARTES_DEL_PRIMER_ANALISIS.map((parte) => ARCHIVO_DE_CADA_PARTE[parte]),
  ...Object.values(ARCHIVOS_EXTRA_DEL_PAQUETE),
];

const PREPARAR: { [Parte in keyof Datos]?: (leida: NonNullable<Datos[Parte]>) => Datos[Parte] } = {
  esco: (leida) => conRelacionesCompactas(escoConErratas(leida)),
  tich: comprobarTich,
  vectoresFormacion: (leidos) => ({
    ...leidos,
    especialidades: sinTextoEnBase64(leidos.especialidades),
    ocupaciones: sinTextoEnBase64(leidos.ocupaciones),
  }),
};

export function prepararParte<Parte extends keyof Datos>(
  parte: Parte,
  leida: unknown,
  esco?: Datos['esco'],
): Datos[Parte] {
  if (parte === 'catalan') {
    return catalanConErratas(leida as NonNullable<Datos['catalan']>, esco) as Datos[Parte];
  }
  const preparar = PREPARAR[parte] as ((leida: NonNullable<Datos[Parte]>) => Datos[Parte]) | undefined;
  const comoSuParte = leida as NonNullable<Datos[Parte]>;
  return preparar ? preparar(comoSuParte) : comoSuParte;
}

const DE_CURSOS: { readonly [Parte in keyof Datos]?: true } = {
  formacion: true,
  consorci: true,
  enlaces: true,
  citilab: true,
  formacionAbierta: true,
  fundae: true,
  vectoresFormacion: true,
  actic: true,
  comarcas: true,
  temarios: true,
};

export function esDeCursos(parte: keyof Datos): boolean {
  return Object.hasOwn(DE_CURSOS, parte);
}
