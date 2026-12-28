import { fechaConBarras } from '../comun/formato.ts';
import type { Lengua } from './lengua.ts';
import type { OcupacionConfirmada } from './ocupacion-confirmada.ts';
import type { Entrada, TareaEntrada } from './tipos-entrada.ts';
import type { Informe, TareaInforme } from './tipos-informe.ts';
import type { Datos, EstadoTexto } from './tipos-paquete.ts';

const HECHOS_CON_IA: ReadonlySet<EstadoTexto | undefined> = new Set(['redactado con IA', 'traducido con IA']);

interface AvisosDelInforme {
  formacion: Informe['formacion'];
  textos: Lengua['textos'];
  sinReferencias: boolean;
  formacionNoDisponible?: boolean;
}

type OrigenDeLaEstimacion = NonNullable<TareaEntrada['estimacion']>['origen'];

function oficial(texto: string): { texto: string; nivel: 'oficial' } {
  return { texto, nivel: 'oficial' };
}

export function citaOit(datos: Datos, lengua: Lengua): string {
  const { cita, aviso_adaptacion: avisoAdaptacion } = datos.oit.fuente;
  return lengua.original(`${cita} ${avisoAdaptacion} ${datos.textos.aviso_traduccion}`, 'en');
}

function citaNombresCatalanes(datos: Datos, lengua: Lengua): string[] {
  const fuente = datos.catalan?.fuente_grupos;
  if (lengua.idioma !== 'ca' || !fuente) {
    return [];
  }
  return [lengua.textos.fuentes.nombresIdescat(fechaConBarras(fuente.consultado))];
}

function citasCataluna(datos: Datos, lengua: Lengua): string[] {
  if (!datos.cataluna) {
    return [];
  }
  const { censo, observatori } = datos.cataluna.fuentes;
  return [lengua.original(censo, 'es'), lengua.original(observatori, 'ca')];
}

export function citasDelGrupo(
  datos: Datos,
  { contexto, usoDeclaradoIa }: Pick<Informe, 'contexto' | 'usoDeclaradoIa'>,
  lengua: Lengua,
): string[] {
  const citas = [
    contexto.ocupados.some((grupo) => grupo.organismo === 'Idescat') ? datos.ocupados?.fuentes.idescat : undefined,
    contexto.perfil.length ? datos.censo?.fuentes.censo : undefined,
    contexto.salario ? datos.salarios?.fuentes.salarios : undefined,
    usoDeclaradoIa ? datos.tich?.fuentes.tich : undefined,
    usoDeclaradoIa?.noSabianComo ? datos.tich?.motivos_no_uso.fuente : undefined,
  ];
  return citas.filter((cita) => cita !== undefined).map((cita) => lengua.original(cita, 'es'));
}

function citasDeOtraFormacion(
  { citilab, formacionAbierta }: Pick<Informe, 'citilab' | 'formacionAbierta'>,
  textos: Lengua['textos']['fuentes'],
): Informe['fuentes'] {
  return [
    ...(citilab ? [oficial(textos.citilab(fechaConBarras(citilab.consultado)))] : []),
    ...(formacionAbierta
      ? [{ texto: textos.formacionAbierta(formacionAbierta.criterio), nivel: 'faro' as const }]
      : []),
    ...(formacionAbierta?.cibernarium ? [oficial(formacionAbierta.cibernarium.fuente)] : []),
  ];
}

export function fuentesInforme(
  datos: Datos,
  {
    formacion,
    formacionTransversal,
    ...otraFormacion
  }: Pick<Informe, 'formacion' | 'formacionTransversal' | 'citilab' | 'formacionAbierta'>,
  delGrupo: string[],
  lengua: Lengua,
): Informe['fuentes'] {
  const textos = lengua.textos.fuentes;
  const cambra = `${lengua.original(datos.cambra.fuente, 'ca')} ${textos.cifrasVerificadas}`;
  return [
    oficial(citaOit(datos, lengua)),
    { texto: textos.notasPorTarea, nivel: 'complementaria' },
    oficial(textos.esco),
    oficial(textos.ine),
    ...citaNombresCatalanes(datos, lengua).map(oficial),
    ...citasCataluna(datos, lengua).map(oficial),
    ...delGrupo.map(oficial),
    oficial(cambra),
    ...(formacion ? formacion.fuentes.map((fuente) => oficial(lengua.original(fuente, 'es'))) : []),
    ...(formacionTransversal?.certificacion
      ? [oficial(lengua.original(formacionTransversal.certificacion.fuente, 'es'))]
      : []),
    ...citasDeOtraFormacion(otraFormacion, textos),
    { texto: textos.elaboracionFaro, nivel: 'faro' },
  ];
}

export function avisosInforme(
  entrada: Entrada,
  datos: Datos,
  tareas: TareaInforme[],
  { formacion, textos, sinReferencias, formacionNoDisponible = false }: AvisosDelInforme,
): string[] {
  const avisos: string[] = [];
  const { avisos: texto } = textos;
  const hayEstimacionDeOrigen = (origen: OrigenDeLaEstimacion): boolean =>
    entrada.tareas.some((tarea) => tarea.estimacion?.origen === origen);
  const textosConIa = entrada.tareas.some(
    (tarea) => tarea.referencia && HECHOS_CON_IA.has(datos.textos.tareas[tarea.referencia.tareaOit]?.estado),
  );
  if (hayEstimacionDeOrigen('ejemplo')) {
    avisos.push(texto.ejemplo);
  }
  if (hayEstimacionDeOrigen('faro-sin-validar')) {
    avisos.push(texto.sinValidar);
  }
  if (textosConIa) {
    avisos.push(texto.textosConIa);
  }
  if (!datos.cataluna) {
    avisos.push(texto.sinCataluna);
  }
  if (!formacion && !formacionNoDisponible) {
    avisos.push(texto.sinFormacion);
  }
  if (tareas.some((tarea) => tarea.incierta)) {
    avisos.push(texto.inciertas);
  }
  if (tareas.some((tarea) => tarea.evidencia === 'insuficiente')) {
    avisos.push(sinReferencias ? texto.sinReferencias : texto.insuficientes);
  }
  return avisos;
}

export function avisosDeOcupacion(ocupacion: OcupacionConfirmada, tareas: TareaInforme[], lengua: Lengua): string[] {
  if (ocupacion.esco !== null) {
    return [];
  }
  const avisos = [lengua.textos.avisos.grupoSinEsco];
  const sinRelacion = tareas.some((tarea) =>
    tarea.competencias.some((competencia) => competencia.relacion === 'sin-ocupacion'),
  );
  if (sinRelacion) {
    avisos.push(lengua.textos.avisos.competenciasSinOcupacion);
  }
  return avisos;
}

export function avisosDeTraduccion(lengua: Lengua): string[] {
  const { traduccion } = lengua.textos;
  if (!traduccion) {
    return [];
  }
  const avisos: string[] = [];
  if (lengua.hayTraducciones()) {
    avisos.push(traduccion.deFaro);
  }
  if (lengua.sinTraducir().length) {
    avisos.push(traduccion.sinTraducir);
  }
  return avisos;
}
