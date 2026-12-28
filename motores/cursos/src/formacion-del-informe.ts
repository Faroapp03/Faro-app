import type { FormacionRelacionada, FormacionTransversal } from '../../../compartido/contratos/tipos-formacion.ts';
import { consultaGrupo, consultaOcupacion } from '../../../src/dominio/consulta-de-vectores.ts';
import type { OcupacionConfirmada } from '../../../src/dominio/ocupacion-confirmada.ts';
import type { OtraFormacion } from '../../../src/dominio/tipos-informe.ts';
import type { Datos } from '../../../src/dominio/tipos-paquete.ts';
import type { CriterioDigitalTransversal } from './criterio-digital-transversal.ts';
import { consorciDe, formacionComprobada } from './enlaces-comprobados.ts';
import { formacionDelGrupo, formacionPara } from './formacion.ts';
import { formacionAbiertaDelInforme } from './formacion-abierta.ts';
import { citilabDelInforme } from './formacion-citilab.ts';
import { entidadesQueLaOfrecen, programadasSinFecha } from './formacion-consorci.ts';
import { formacionDigitalTransversal } from './formacion-transversal.ts';
import { OFERTA_POR_DEFECTO, type OfertaDeFormacion } from './oferta-de-formacion.ts';

export interface PeticionDeFormacion {
  readonly ocupacion: OcupacionConfirmada;
  readonly otrosGrupos: readonly string[];
  readonly hoy: string;
  readonly criterio?: CriterioDigitalTransversal | undefined;
  readonly oferta?: OfertaDeFormacion | undefined;
}

export interface OfertaPrevista {
  readonly entidades: number;
  readonly sinFecha: number;
}

export interface FormacionDelInforme {
  readonly formacion: FormacionRelacionada | null;
  readonly transversal: FormacionTransversal | null;
  readonly otraFormacion: OtraFormacion;
  readonly otrosGrupos: readonly { readonly grupo: string; readonly formacion: FormacionRelacionada }[];
  readonly ofertaPrevista: Readonly<Record<string, OfertaPrevista>> | null;
}

export function formacionDeLaOcupacion(
  datos: Datos,
  ocupacion: OcupacionConfirmada,
  hoy: string,
): FormacionRelacionada | null {
  const formacion = formacionComprobada(datos);
  if (!formacion) {
    return null;
  }
  const consulta =
    ocupacion.esco === null ? consultaGrupo(datos, ocupacion.isco08) : consultaOcupacion(datos, ocupacion.esco);
  const relevancia =
    datos.vectoresFormacion && consulta ? { especialidades: datos.vectoresFormacion.especialidades, consulta } : null;
  const programas = datos.enlaces?.programas;
  const opciones = { relevancia, consorci: consorciDe(datos), ...(programas === undefined ? {} : { programas }) };
  if (ocupacion.esco !== null) {
    return formacionPara(formacion, ocupacion.esco, hoy, opciones);
  }
  const correspondencias = datos.clasificaciones.isco08_a_cno11[ocupacion.isco08] ?? [];
  return formacionDelGrupo(formacion, correspondencias, hoy, opciones);
}

function transversalDe(
  datos: Datos,
  hoy: string,
  criterio: CriterioDigitalTransversal | undefined,
): FormacionTransversal | null {
  const formacion = formacionComprobada(datos);
  if (!formacion) {
    return null;
  }
  return formacionDigitalTransversal(formacion, hoy, {
    ...(criterio === undefined ? {} : { criterio }),
    consorci: consorciDe(datos),
    ...(datos.enlaces?.programas === undefined ? {} : { programas: datos.enlaces.programas }),
    ...(datos.actic === undefined ? {} : { actic: datos.actic }),
  });
}

function otraFormacionDe(datos: Datos, hoy: string, oferta: OfertaDeFormacion): OtraFormacion {
  const citilab = citilabDelInforme(datos.citilab, hoy, oferta);
  const abierta = formacionAbiertaDelInforme(
    () => datos.formacionAbierta,
    oferta.formacionAbierta,
    hoy,
    () => datos.barcelonaActiva,
  );
  return { ...(citilab ? { citilab } : {}), ...(abierta ? { formacionAbierta: abierta } : {}) };
}

function formacionDeOtrosGrupos(
  datos: Datos,
  grupos: readonly string[],
  hoy: string,
): FormacionDelInforme['otrosGrupos'] {
  const formacion = formacionComprobada(datos);
  if (!formacion) {
    return [];
  }
  const consorci = consorciDe(datos);
  const programas = datos.enlaces?.programas;
  return grupos.map((grupo) => ({
    grupo,
    formacion: formacionDelGrupo(formacion, datos.clasificaciones.isco08_a_cno11[grupo] ?? [], hoy, {
      consorci,
      ...(programas ? { programas } : {}),
    }),
  }));
}

function ofertaPrevistaDe(
  datos: Datos,
  formaciones: readonly (FormacionRelacionada | null)[],
  transversal: FormacionTransversal | null,
): FormacionDelInforme['ofertaPrevista'] {
  const consorci = consorciDe(datos);
  if (!consorci) {
    return null;
  }
  const tramos = transversal ? [transversal, ...(transversal.paraIrMasAlla ? [transversal.paraIrMasAlla] : [])] : [];
  const codigos = new Set([
    ...formaciones.flatMap((formacion) => formacion?.especialidades ?? []).map(({ codigo }) => codigo),
    ...tramos.flatMap((tramo) => tramo.especialidades).map(({ codigo }) => codigo),
  ]);
  return Object.fromEntries(
    [...codigos].map((codigo) => [
      codigo,
      { entidades: entidadesQueLaOfrecen(consorci, codigo), sinFecha: programadasSinFecha(consorci, codigo) },
    ]),
  );
}

export function formacionDelInforme(datos: Datos, peticion: PeticionDeFormacion): FormacionDelInforme {
  const { ocupacion, hoy } = peticion;
  const formacion = formacionDeLaOcupacion(datos, ocupacion, hoy);
  const transversal = transversalDe(datos, hoy, peticion.criterio);
  const otraFormacion = otraFormacionDe(datos, hoy, peticion.oferta ?? OFERTA_POR_DEFECTO);
  const otrosGrupos = formacionDeOtrosGrupos(datos, peticion.otrosGrupos, hoy);
  const ofertaPrevista = ofertaPrevistaDe(
    datos,
    [formacion, ...otrosGrupos.map((otro) => otro.formacion)],
    transversal,
  );
  return { formacion, transversal, otraFormacion, otrosGrupos, ofertaPrevista };
}
