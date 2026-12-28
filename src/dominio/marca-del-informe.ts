import { IDIOMA_DE_LOS_DATOS, IDIOMA_POR_DEFECTO, type Idioma } from '../comun/idioma.ts';
import { textoDeTareaEn } from './datos-en-idioma.ts';
import { conIaDe, conIaDelPaquete, type FragmentoConIa, type MarcaIa, marcaIa, type OrigenSinIa } from './marca-ia.ts';
import { esRedaccionManual } from './tareas.ts';
import type { TareaEntrada } from './tipos-entrada.ts';
import type { Informe, TareaInforme } from './tipos-informe.ts';
import type { Datos } from './tipos-paquete.ts';

const APARTADOS_SIN_IA: Readonly<Record<Exclude<keyof Informe, 'tareas' | 'marcaIa'>, OrigenSinIa>> = {
  version: 'reglas-de-faro',
  idioma: 'reglas-de-faro',
  fecha: 'reglas-de-faro',
  sinIa: 'reglas-de-faro',
  ocupacion: 'datos-oficiales',
  semana: 'reglas-de-faro',
  hallazgos: 'reglas-de-faro',
  contexto: 'datos-oficiales',
  fichaBarcelonaActiva: 'datos-oficiales',
  caminos: 'reglas-de-faro',
  formacion: 'datos-oficiales',
  formacionTransversal: 'datos-oficiales',
  usoDeclaradoIa: 'datos-oficiales',
  necesidades: 'datos-oficiales',
  acreditacion: 'datos-oficiales',
  citilab: 'datos-oficiales',
  formacionAbierta: 'reglas-de-faro',
  aprendizaje: 'datos-oficiales',
  plan: 'reglas-de-faro',
  fuentes: 'reglas-de-faro',
  limites: 'reglas-de-faro',
  avisos: 'reglas-de-faro',
  sinTraducir: 'datos-oficiales',
  formacionNoDisponible: 'reglas-de-faro',
};

const CAMPOS_SIN_IA: Record<string, OrigenSinIa> = {
  '/tareas/*': 'reglas-de-faro',
  '/tareas/*/nombre': 'persona',
  '/tareas/*/texto': 'persona',
  '/tareas/*/tiempo': 'persona',
  '/tareas/*/referencia': 'datos-oficiales',
  '/tareas/*/competencias': 'datos-oficiales',
  '/aprendizaje/objetivos': 'reglas-de-faro',
  '/aprendizaje/objetivos/*/tarea/texto': 'persona',
};

function marcaDeLaConfirmacion(confirmada: Informe['ocupacion']['confirmada']): Record<string, OrigenSinIa> {
  if (!confirmada) {
    return {};
  }
  const palabra: Record<string, OrigenSinIa> =
    confirmada.palabra === null ? {} : { '/ocupacion/confirmada/palabra': 'persona' };
  return { '/ocupacion/confirmada': 'reglas-de-faro', ...palabra };
}

export interface ContextoTraduccionesMarca {
  frasesTraducidas?: ReadonlyMap<string, string>;
  tareasOriginales?: ReadonlyMap<string, TareaEntrada>;
}

interface AmbitoDeLaMarca {
  datos: Datos;
  idioma: Idioma;
  frasesTraducidas: ReadonlyMap<string, string>;
  tareasOriginales: ReadonlyMap<string, TareaEntrada>;
}

function frasesEstimadas(tarea: TareaInforme, ruta: string, ambito: AmbitoDeLaMarca): FragmentoConIa[] {
  const { idioma, frasesTraducidas, tareasOriginales } = ambito;
  return (['iaPodria', 'loTuyo'] as const).flatMap((campo) => {
    const texto = tarea[campo];
    if (texto === null) {
      return [];
    }
    const redactado = conIaDe(`${ruta}/${campo}`, 'redactado');
    const original = tareasOriginales.get(tarea.id)?.estimacion?.[campo];
    const traducida =
      idioma !== IDIOMA_DE_LOS_DATOS && original !== undefined && frasesTraducidas.get(original) === texto;
    return traducida ? [redactado, conIaDe(`${ruta}/${campo}`, 'traducido')] : [redactado];
  });
}

function frasesOficiales(tarea: TareaInforme, ruta: string, ambito: AmbitoDeLaMarca): FragmentoConIa[] {
  const { datos, idioma, frasesTraducidas } = ambito;
  const tareaOit = tarea.referencia?.tareaOit ?? '';
  const manual = esRedaccionManual(datos.textos.tareas[tareaOit]?.estado);
  const campos = [
    ['iaPodria', 'ia_podria'],
    ['loTuyo', 'lo_tuyo'],
  ] as const;
  return campos.flatMap(([campo, enDatos]) => {
    const texto = tarea[campo];
    if (texto === null) {
      return [];
    }
    const redactado = manual ? [] : [conIaDelPaquete(`${ruta}/${campo}`, 'redactado')];
    if (idioma === IDIOMA_DE_LOS_DATOS) {
      return redactado;
    }
    const original = textoDeTareaEn(datos, tareaOit, enDatos, idioma);
    if (original?.idioma === idioma) {
      return [...redactado, conIaDelPaquete(`${ruta}/${campo}`, 'traducido')];
    }
    const traducida = original !== null && frasesTraducidas.get(original.texto) === texto;
    return traducida ? [...redactado, conIaDe(`${ruta}/${campo}`, 'traducido')] : redactado;
  });
}

function marcaDeLaTarea(
  tarea: TareaInforme,
  indice: number,
  ambito: AmbitoDeLaMarca,
): { conIa: FragmentoConIa[]; sinIa: Record<string, OrigenSinIa> } {
  const ruta = `/tareas/${indice}`;
  const sinIa: Record<string, OrigenSinIa> = {};
  if (tarea.ejemplo) {
    return { conIa: [], sinIa };
  }
  if (tarea.evidencia === 'estimacion-faro') {
    sinIa[`${ruta}/margen`] = 'reglas-de-faro';
    const conIa = [conIaDe(`${ruta}/valor`, 'estimado'), ...frasesEstimadas(tarea, ruta, ambito)];
    return { conIa, sinIa };
  }
  if (tarea.evidencia !== 'estimacion-oit') {
    return { conIa: [], sinIa };
  }
  sinIa[`${ruta}/valor`] = 'datos-oficiales';
  sinIa[`${ruta}/margen`] = 'datos-oficiales';
  return { conIa: frasesOficiales(tarea, ruta, ambito), sinIa };
}

export function marcaDelInforme(
  informe: Omit<Informe, 'marcaIa'>,
  datos: Datos,
  traducciones: ContextoTraduccionesMarca = {},
): MarcaIa {
  const idioma: Idioma = informe.idioma ?? IDIOMA_POR_DEFECTO;
  const ambito = {
    datos,
    idioma,
    frasesTraducidas: traducciones.frasesTraducidas ?? new Map(),
    tareasOriginales: traducciones.tareasOriginales ?? new Map(),
  };
  const conIa: FragmentoConIa[] = [];
  const sinIa: Record<string, OrigenSinIa> = {
    ...CAMPOS_SIN_IA,
    ...marcaDeLaConfirmacion(informe.ocupacion.confirmada),
  };
  if (informe.ocupacion.confirmada?.propuestoPorIa) {
    conIa.push(conIaDe('/ocupacion/isco08', 'propuesto'));
  }
  for (const [indice, tarea] of informe.tareas.entries()) {
    const deLaTarea = marcaDeLaTarea(tarea, indice, ambito);
    conIa.push(...deLaTarea.conIa);
    Object.assign(sinIa, deLaTarea.sinIa);
  }
  for (const [apartado, origen] of Object.entries(APARTADOS_SIN_IA)) {
    if (apartado in informe) {
      sinIa[`/${apartado}`] = origen;
    }
  }
  return marcaIa(conIa, sinIa);
}
