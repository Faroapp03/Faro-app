import registro from '../../plataforma_datos/ia_y_trabajo/fuentes/hechos_informe/registro.json' with { type: 'json' };
import { nombresDeLosMeses } from '../comun/fechas.js';
import { leerHechosDelInforme, type RegistroHechosDelInforme } from './registro-hechos-del-informe.ts';
import type { Confianza } from './tipos-informe-breve.ts';

export const HECHOS_DEL_INFORME: RegistroHechosDelInforme = leerHechosDelInforme(registro);
const { capacidad, ofertas_ia: ofertas, proxima_tich: calendario, normas } = HECHOS_DEL_INFORME.afirmaciones;

const CONFIANZA_DE_LA_CAPACIDAD: Readonly<Record<typeof capacidad.tipo, Confianza>> = Object.freeze({
  'resultado-de-ensayo': 'media',
});

export const CAPACIDAD_DE_LA_IA = Object.freeze({
  pct: capacidad.porcentaje,
  horasPersona: capacidad.horas_persona,
  anio: capacidad.anio,
  confianza: CONFIANZA_DE_LA_CAPACIDAD[capacidad.tipo],
  fuente: `${capacidad.fuente.nombre}, ${capacidad.fuente.version}: ${capacidad.poblacion}`,
});

export const PROXIMA_TICH = calendario.fecha;

export const TICH_PUBLICADA_SEGUN_CALENDARIO =
  calendario.estado === 'publicada-segun-calendario' ? calendario.periodo.slice('Año '.length) : null;

export const OFERTAS_QUE_MENCIONAN_IA = Object.freeze({
  deCada100: ofertas.de_cada_100,
  anio: ofertas.anio,
  fuente: `${ofertas.fuente.nombre} (${ofertas.periodo})`,
});

export const NORMAS_DE_ALTO_RIESGO = Object.freeze({
  aplicacion: normas.fecha,
  aplazadaDesde: normas.fecha_anterior,
  fuente: normas.fuente.cita_corta,
});

export const FUENTES_GENERALES = Object.freeze({
  oit: 'OIT/NASK 2025',
  osworld: capacidad.fuente.cita_corta,
  indeed: ofertas.fuente.cita_corta,
  normas: normas.fuente.cita_corta,
});

const JULIO = 6;
const JUNIO = 5;
export const CORTE_ANTERIOR: readonly [string, string] = Object.freeze([
  nombresDeLosMeses('es')[JULIO] as string,
  nombresDeLosMeses('es')[JUNIO] as string,
]) as readonly [string, string];
