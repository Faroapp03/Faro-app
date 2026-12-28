import { OFERTA_POR_DEFECTO, type OfertaDeFormacion } from '../../compartido/contratos/oferta-de-formacion.ts';
import { fichaDeBarcelonaActiva } from '../../compartido/utilidades/ficha-de-barcelona-activa.ts';
import type {
  CriterioDigitalTransversal,
  FormacionDelInforme as FormacionCalculada,
  FormacionRelacionada,
  FormacionTransversal,
  PeticionDeFormacion,
} from '../../motores/cursos/src/index.ts';
import { IDIOMA_POR_DEFECTO, type Idioma } from '../comun/idioma.ts';
import { MAX_TAREAS_INFORME } from '../comun/protocolo-web.ts';
import { bloqueDeAcreditacion } from './acreditacion.ts';
import { type ContextoDelCatalogo, catalogoAprendizaje } from './aprendizaje.ts';
import { caminos } from './caminos.ts';
import { contextoCataluna } from './contexto.ts';
import { EntradaInvalida } from './errores.ts';
import { ordenFranja, reparto5 } from './franjas.ts';
import {
  avisosDeOcupacion,
  avisosDeTraduccion,
  avisosInforme,
  citasDelGrupo,
  fuentesInforme,
} from './fuentes-y-avisos.ts';
import { marcasDelGrupo } from './grupos.ts';
import { hallazgos } from './hallazgos.ts';
import { crearLengua, type Lengua } from './lengua.ts';
import { marcaDelInforme } from './marca-del-informe.ts';
import { necesidadesDe } from './necesidades-formativas.ts';
import { type OcupacionConfirmada, resolverOcupacion } from './ocupacion-confirmada.ts';
import { opcionesDeOtraFormacion } from './opciones-otra-formacion.ts';
import { tareaInforme } from './tareas.ts';
import type { Entrada } from './tipos-entrada.ts';
import {
  type ConfirmacionOcupacion,
  type Informe,
  type OtraFormacion,
  type TareaInforme,
  type TextoSinTraducir,
  VERSION_INFORME,
} from './tipos-informe.ts';
import type { Datos, PoliticaReferencias } from './tipos-paquete.ts';
import { usoDeclaradoDeLaIa } from './uso-declarado-de-la-ia.ts';

export interface OpcionesInforme {
  idioma?: Idioma;
  frasesTraducidas?: ReadonlyMap<string, string>;
  politica?: PoliticaReferencias;
  criterioTransversal?: CriterioDigitalTransversal;
  oferta?: OfertaDeFormacion;
  tareasSinEstimacion?: ReadonlySet<string>;
  formacion?: FormacionCalculada | null;
}

function ordenTareas(a: TareaInforme, b: TareaInforme): number {
  return ordenFranja(a.franja) - ordenFranja(b.franja) || b.peso - a.peso || (b.valor ?? 0) - (a.valor ?? 0);
}

interface AmbitoDelInforme {
  entrada: Entrada;
  datos: Datos;
  ocupacion: OcupacionConfirmada;
  lengua: Lengua;
  idioma: Idioma;
}

export function comprobarEntradaInforme(entrada: Entrada, datos: Datos): OcupacionConfirmada {
  const ocupacion = resolverOcupacion(datos, entrada);
  if (!entrada.tareas.length) {
    throw new EntradaInvalida('No hay tareas confirmadas');
  }
  if (entrada.tareas.length > MAX_TAREAS_INFORME) {
    throw new EntradaInvalida(`Hay más de ${MAX_TAREAS_INFORME} tareas`);
  }
  if (new Set(entrada.tareas.map((tarea) => tarea.id)).size !== entrada.tareas.length) {
    throw new EntradaInvalida('Hay tareas repetidas');
  }
  return ocupacion;
}

export function peticionDeFormacion(
  entrada: Entrada,
  datos: Datos,
  opciones: Pick<OpcionesInforme, 'criterioTransversal' | 'oferta'> = {},
): PeticionDeFormacion {
  const ocupacion = comprobarEntradaInforme(entrada, datos);
  const deLasTareas = entrada.tareas.map(
    (tarea) => (tarea.referencia ? datos.oit.tareas[tarea.referencia.tareaOit]?.isco08 : undefined) ?? ocupacion.isco08,
  );
  const otrosGrupos = [...new Set([...(ocupacion.secundario ? [ocupacion.secundario] : []), ...deLasTareas])].filter(
    (grupo) => grupo !== ocupacion.isco08,
  );
  return {
    ocupacion,
    otrosGrupos,
    hoy: entrada.fecha,
    criterio: opciones.criterioTransversal,
    oferta: opciones.oferta ?? OFERTA_POR_DEFECTO,
  };
}

function posicionEnLaOit(datos: Datos, isco: string): Informe['ocupacion']['posicion'] {
  const media = datos.oit.ocupaciones[isco]?.media ?? null;
  if (media === null) {
    return null;
  }
  const medias = Object.values(datos.oit.ocupaciones).flatMap((otra) => (otra.media === null ? [] : [otra.media]));
  const masAltas = medias.filter((otra) => otra > media).length;
  return { masAltas, total: medias.length };
}

function repartoSemana(tareas: TareaInforme[]): Informe['semana'] {
  const pesos = { alta: 0, media: 0, baja: 0, sinDatos: 0 };
  for (const tarea of tareas) {
    pesos[tarea.franja ?? 'sinDatos'] += tarea.peso;
  }
  return { ...reparto5(pesos), pesoTotal: pesos.alta + pesos.media + pesos.baja + pesos.sinDatos };
}

function originalesDeFormacion(formacion: FormacionRelacionada | null): TextoSinTraducir[] {
  if (!formacion) {
    return [];
  }
  const delSepe = formacion.especialidades.flatMap(({ nombre, modalidad, familia, ocupacionOficial }) =>
    [nombre, modalidad, familia, ...(ocupacionOficial ? [ocupacionOficial] : [])].map(enCastellano),
  );
  const cursos = [...formacion.cursos, ...(formacion.consorci?.ediciones ?? [])];
  return [...delSepe, ...cursos.map((curso) => enCatalan(curso.nombre))];
}

function originalesDeTransversal(transversal: FormacionTransversal | null): TextoSinTraducir[] {
  const tramos = transversal ? [transversal, transversal.paraIrMasAlla] : [];
  return tramos
    .filter((tramo) => tramo !== null)
    .flatMap((tramo) => [
      ...tramo.especialidades.flatMap(({ nombre, modalidad }) => [enCastellano(nombre), enCastellano(modalidad)]),
      ...[...tramo.cursos, ...tramo.ediciones, ...tramo.previstas].map((curso) => enCatalan(curso.nombre)),
    ]);
}

function originalesDeOtraFormacion({ citilab, formacionAbierta: abierta }: OtraFormacion): TextoSinTraducir[] {
  const abiertos = abierta ? [...abierta.publica, ...abierta.noPublica] : [];
  return [
    ...(citilab?.cursos ?? []).map((curso) => enCatalan(curso.titulo)),
    ...abiertos.map((curso) => ({ texto: curso.titulo, idioma: curso.idioma })),
    ...(abierta?.cibernarium?.formaciones ?? []).map((formacion) => enCatalan(formacion.titulo)),
    ...(abierta?.cibernarium ? [enCatalan(abierta.cibernarium.fuente)] : []),
  ];
}

function enCastellano(texto: string): TextoSinTraducir {
  return { texto, idioma: 'es' };
}

function enCatalan(texto: string): TextoSinTraducir {
  return { texto, idioma: 'ca' };
}

function catalogoDe(
  entrada: Entrada,
  datos: Datos,
  contexto: Omit<ContextoDelCatalogo, 'otrasOpciones' | 'otrosGrupos' | 'ofertaPrevista'> & {
    otraFormacion: OtraFormacion;
    calculada: FormacionCalculada | null;
  },
  idioma: Idioma,
): Informe['aprendizaje'] {
  const { otraFormacion, calculada, ...delInforme } = contexto;
  const otrasOpciones = delInforme.transversal ? opcionesDeOtraFormacion(otraFormacion) : [];
  const deLaFormacion = {
    otrosGrupos: calculada?.otrosGrupos ?? [],
    ofertaPrevista: calculada?.ofertaPrevista ?? null,
  };
  return catalogoAprendizaje(entrada, datos, { ...delInforme, otrasOpciones, ...deLaFormacion }, idioma);
}

function grupoNombrado(lengua: Lengua, isco08: string) {
  return { isco08, tituloIsco: lengua.tituloIsco(isco08) };
}

function confirmacionDe(
  entrada: Entrada,
  ocupacion: OcupacionConfirmada,
  lengua: Lengua,
): ConfirmacionOcupacion | null {
  const palabra = entrada.ocupacionPersona || null;
  const propuestoPorIa = entrada.grupoPropuestoPorIa === true;
  const soloEsco = ocupacion.esco !== null && palabra === null && ocupacion.secundario === null;
  if (soloEsco && !propuestoPorIa) {
    return null;
  }
  const secundario = ocupacion.secundario === null ? null : grupoNombrado(lengua, ocupacion.secundario);
  const tituloEsco = ocupacion.esco === null ? null : lengua.tituloEsco(ocupacion.esco);
  const grupo = grupoNombrado(lengua, ocupacion.isco08);
  const texto = lengua.textos.confirmacion({ grupo, secundario, tituloEsco, palabra, propuestoPorIa });
  return { texto, palabra, secundario, ...(propuestoPorIa ? { propuestoPorIa: true as const } : {}) };
}

function ocupacionDelInforme(
  datos: Datos,
  entrada: Entrada,
  ocupacion: OcupacionConfirmada,
  lengua: Lengua,
): Informe['ocupacion'] {
  const isco = ocupacion.isco08;
  const oit = datos.oit.ocupaciones[isco];
  const { tituloIsco } = grupoNombrado(lengua, isco);
  const confirmada = confirmacionDe(entrada, ocupacion, lengua);
  const { nivelGradiente, sinNotaPublicada } = lengua.textos;
  return {
    esco: ocupacion.esco,
    titulo: ocupacion.esco === null ? tituloIsco : lengua.tituloEsco(ocupacion.esco),
    isco08: isco,
    tituloIsco,
    media: oit?.media ?? null,
    gradiente: oit?.gradiente ?? null,
    nivel: oit?.gradiente ? (nivelGradiente[oit.gradiente] as string) : sinNotaPublicada,
    posicion: posicionEnLaOit(datos, isco),
    ...(confirmada ? { confirmada } : {}),
  };
}

function datosDelGrupo(
  datos: Datos,
  ocupacion: OcupacionConfirmada,
  lengua: Lengua,
): Pick<Informe, 'contexto' | 'usoDeclaradoIa' | 'fichaBarcelonaActiva'> {
  const ficha = fichaDeBarcelonaActiva(datos.barcelonaActiva, ocupacion.esco);
  return {
    contexto: contextoCataluna(datos, ocupacion.esco, ocupacion.isco08, lengua),
    usoDeclaradoIa: usoDeclaradoDeLaIa(datos, ocupacion.isco08, lengua),
    ...(ficha ? { fichaBarcelonaActiva: ficha } : {}),
  };
}

function fuentesDelPlan(informe: Informe, lengua: Lengua, idioma: Idioma): Informe['aprendizaje']['fuentes'] {
  const idiomasFuentes = new Map(lengua.sinTraducir().map((dato) => [dato.texto, dato.idioma]));
  const fuentes = [...informe.fuentes, ...informe.aprendizaje.fuentes].map((fuente) => fuente.texto);
  return [...new Set(fuentes)].map((texto) => ({ texto, idioma: idiomasFuentes.get(texto) ?? idioma }));
}

interface FormacionDelInforme {
  calculada: FormacionCalculada | null;
  formacion: Informe['formacion'];
  transversal: FormacionTransversal | null;
  otraFormacion: OtraFormacion;
  deLaFormacion: Pick<Informe, 'formacion' | 'formacionTransversal'> & OtraFormacion;
}

function formacionDelInforme({ lengua }: AmbitoDelInforme, opciones: OpcionesInforme): FormacionDelInforme {
  const calculada = opciones.formacion ?? null;
  const formacion = calculada?.formacion ?? null;
  const transversal = calculada?.transversal ?? null;
  const otraFormacion: OtraFormacion = calculada?.otraFormacion ?? {};
  const originales = [
    ...originalesDeFormacion(formacion),
    ...originalesDeTransversal(transversal),
    ...originalesDeOtraFormacion(otraFormacion),
  ];
  for (const { texto, idioma } of originales) {
    lengua.original(texto, idioma);
  }
  return {
    calculada,
    formacion,
    transversal,
    otraFormacion,
    deLaFormacion: { formacion, formacionTransversal: transversal, ...otraFormacion },
  };
}

function oficialesDeLaOcupacion(
  datos: Datos,
  ocupacion: OcupacionConfirmada,
  fecha: string,
  lengua: Lengua,
): Pick<Informe, 'necesidades' | 'acreditacion'> {
  const necesidades = necesidadesDe(datos, ocupacion.esco, ocupacion.isco08, lengua);
  const acreditacion = bloqueDeAcreditacion(datos, ocupacion, fecha, lengua.idioma);
  return { ...(necesidades.length ? { necesidades } : {}), ...(acreditacion ? { acreditacion } : {}) };
}

function hechoSinIa(entrada: Entrada): Pick<Informe, 'sinIa'> {
  if (entrada.sinIa !== true || entrada.grupoPropuestoPorIa === true) {
    return {};
  }
  if (entrada.tareas.some((tarea) => tarea.estimacion)) {
    return {};
  }
  return { sinIa: { tareasPropias: entrada.tareas.filter((tarea) => !tarea.referencia).length } };
}

function traducido(informe: Informe, lengua: Lengua): Informe {
  return {
    ...informe,
    avisos: [...informe.avisos, ...avisosDeTraduccion(lengua)],
    sinTraducir: lengua.sinTraducir(),
  };
}

function conSuMarca(informe: Informe, datos: Datos, { frasesTraducidas }: OpcionesInforme, entrada: Entrada): Informe {
  return {
    ...informe,
    marcaIa: marcaDelInforme(informe, datos, {
      ...(frasesTraducidas ? { frasesTraducidas } : {}),
      tareasOriginales: new Map(entrada.tareas.map((tarea) => [tarea.id, tarea])),
    }),
  };
}

function tareasDelInforme(
  { entrada, datos, ocupacion, lengua }: AmbitoDelInforme,
  opciones: OpcionesInforme,
): { tareas: TareaInforme[]; sinReferencias: boolean } {
  const { politica, tareasSinEstimacion } = opciones;
  const sinReferencias = politica !== undefined && marcasDelGrupo(datos, ocupacion.isco08, politica).sinReferencias;
  const deLasTareas = {
    datos,
    ocupacion,
    lengua,
    sinReferencias,
    ...(tareasSinEstimacion ? { tareasSinEstimacion } : {}),
  };
  const tareas = entrada.tareas.map((tarea) => tareaInforme(deLasTareas, tarea)).sort(ordenTareas);
  return { tareas, sinReferencias };
}

function avisosDelInforme(
  { entrada, datos, ocupacion, lengua }: AmbitoDelInforme,
  tareas: TareaInforme[],
  deLaFormacion: { formacion: Informe['formacion']; sinReferencias: boolean; formacionNoDisponible: boolean },
): string[] {
  return [
    ...avisosInforme(entrada, datos, tareas, { ...deLaFormacion, textos: lengua.textos }),
    ...avisosDeOcupacion(ocupacion, tareas, lengua),
  ];
}

function redactarInforme(ambito: AmbitoDelInforme, opciones: OpcionesInforme): Informe {
  const { entrada, datos, ocupacion, lengua, idioma } = ambito;
  const delInforme = ocupacionDelInforme(datos, entrada, ocupacion, lengua);
  const { tareas, sinReferencias } = tareasDelInforme(ambito, opciones);
  const { tareasSinEstimacion } = opciones;
  const { calculada, formacion, transversal, otraFormacion, deLaFormacion } = formacionDelInforme(ambito, opciones);
  const delGrupo = datosDelGrupo(datos, ocupacion, lengua);
  const { textos } = lengua;
  return {
    version: VERSION_INFORME,
    ...(idioma === IDIOMA_POR_DEFECTO ? {} : { idioma }),
    fecha: entrada.fecha,
    ocupacion: delInforme,
    tareas,
    ...(tareasSinEstimacion?.size ? {} : hechoSinIa(entrada)),
    semana: repartoSemana(tareas),
    hallazgos: hallazgos(tareas, delInforme.posicion, { textos: textos.hallazgos, idioma, sinReferencias }),
    contexto: delGrupo.contexto,
    ...(delGrupo.fichaBarcelonaActiva ? { fichaBarcelonaActiva: delGrupo.fichaBarcelonaActiva } : {}),
    caminos: caminos(tareas, { textos: textos.caminos, idioma }),
    formacion,
    formacionTransversal: transversal,
    usoDeclaradoIa: delGrupo.usoDeclaradoIa,
    ...oficialesDeLaOcupacion(datos, ocupacion, entrada.fecha, lengua),
    ...otraFormacion,
    aprendizaje: catalogoDe(
      entrada,
      datos,
      { ocupacion, tareas, formacion, transversal, otraFormacion, calculada },
      idioma,
    ),
    plan: textos.plan.map((paso) => ({ ...paso })),
    fuentes: fuentesInforme(datos, deLaFormacion, citasDelGrupo(datos, delGrupo, lengua), lengua),
    limites: [...textos.limites],
    avisos: avisosDelInforme(ambito, tareas, { formacion, sinReferencias, formacionNoDisponible: calculada === null }),
    ...(calculada === null ? { formacionNoDisponible: true as const } : {}),
  };
}

export function construirInforme(entrada: Entrada, datos: Datos, opciones: OpcionesInforme = {}): Informe {
  const idioma = opciones.idioma ?? IDIOMA_POR_DEFECTO;
  const ocupacion = comprobarEntradaInforme(entrada, datos);
  const lengua = crearLengua(datos, idioma, opciones.frasesTraducidas);
  const redactado = redactarInforme({ entrada, datos, ocupacion, lengua, idioma }, opciones);
  const informe: Informe = {
    ...redactado,
    aprendizaje: { ...redactado.aprendizaje, fuentes: fuentesDelPlan(redactado, lengua, idioma) },
  };
  return conSuMarca(idioma === IDIOMA_POR_DEFECTO ? informe : traducido(informe, lengua), datos, opciones, entrada);
}
