import { recortarEnPalabras } from '../comun/recorte.ts';
import { textoDeTareaEn } from './datos-en-idioma.ts';
import { EntradaInvalida } from './errores.ts';
import { franja, franjasDelMargen, PESOS } from './franjas.ts';
import { ocupacionesDelGrupo } from './grupos.ts';
import type { Lengua } from './lengua.ts';
import type { OcupacionConfirmada } from './ocupacion-confirmada.ts';
import type { TextosInforme } from './textos-informe.ts';
import type { Entrada, TareaEntrada } from './tipos-entrada.ts';
import type { Competencia, TareaInforme } from './tipos-informe.ts';
import type { Datos, DatosOit, EstadoTexto } from './tipos-paquete.ts';

const MAX_CARACTERES_CITA = 80;

type Estimacion = NonNullable<TareaEntrada['estimacion']>;
type ReferenciaOit = NonNullable<TareaEntrada['referencia']>;
type TareaOitConNota = DatosOit['tareas'][string] & { nota: number };

export interface Ambito {
  datos: Datos;
  ocupacion: OcupacionConfirmada;
  lengua: Lengua;
  sinReferencias: boolean;
  tareasSinEstimacion?: ReadonlySet<string>;
}

type Comun = Pick<TareaInforme, 'id' | 'texto' | 'tiempo' | 'peso'>;

const titulosPorDatos = new WeakMap<Datos, Map<string, string>>();

function tituloPorUri(datos: Datos): Map<string, string> {
  const guardados = titulosPorDatos.get(datos);
  if (guardados) {
    return guardados;
  }
  const titulos = new Map(datos.esco.competencias.map(([uri, titulo]) => [uri, titulo]));
  titulosPorDatos.set(datos, titulos);
  return titulos;
}

function relacionSegunEsco(codigo: 'e' | 'o' | undefined): Competencia['relacion'] {
  if (codigo === 'e') {
    return 'esencial';
  }
  if (codigo === 'o') {
    return 'opcional';
  }
  return 'propuesta-faro';
}

function relacionesConLaOcupacion(datos: Datos, esco: string | null): Map<string, 'e' | 'o'> | null {
  if (esco === null) {
    return null;
  }
  const propias = new Map<string, 'e' | 'o'>();
  const ocupacion = datos.esco.ocupaciones[esco] as Datos['esco']['ocupaciones'][string];
  for (const [indice, relacion] of ocupacion.competencias) {
    const competencia = datos.esco.competencias[indice] as Datos['esco']['competencias'][number];
    propias.set(competencia[0], relacion);
  }
  return propias;
}

function competencias(ambito: Ambito, esco: string | null, uris: string[]): Competencia[] {
  if (!uris.length) {
    return [];
  }
  const { datos, lengua } = ambito;
  const propias = relacionesConLaOcupacion(datos, esco);
  const porUri = tituloPorUri(datos);
  return uris.map((uri) => {
    const titulo = porUri.get(uri);
    if (!titulo) {
      throw new EntradaInvalida(`Competencia ESCO desconocida: ${uri}`);
    }
    const relacion = propias ? relacionSegunEsco(propias.get(uri)) : 'sin-ocupacion';
    return { uri, titulo: lengua.original(titulo, 'es'), relacion };
  });
}

function escoDeLaTarea(ocupacion: OcupacionConfirmada, isco: string): string | null {
  return isco === ocupacion.secundario ? null : ocupacion.esco;
}

function competenciasDeTareaOficial(ambito: Ambito, tareaOit: string, isco: string): Competencia[] {
  const { datos, ocupacion } = ambito;
  const porOcupacion = datos.textos.competencias_por_ocupacion;
  const esco = escoDeLaTarea(ocupacion, isco);
  const propias = esco === null ? [] : (porOcupacion[esco]?.[tareaOit] ?? []);
  if (propias.length) {
    return competencias(ambito, esco, propias);
  }
  const delGrupo = ocupacionesDelGrupo(datos, isco).flatMap(
    (ocupacion) => porOcupacion[ocupacion.esco]?.[tareaOit] ?? [],
  );
  return competencias(ambito, esco, [...new Set(delGrupo)]).map((competencia) => ({
    ...competencia,
    alcance: 'grupo',
  }));
}

function origenEstimacion(estimacion: Estimacion, textos: TextosInforme['origen']): string {
  const incierta = estimacion.incierta ? textos.incierta : '';
  if (estimacion.origen === 'ejemplo') {
    return `${incierta}${textos.ejemplo}`;
  }
  const margen = estimacion.origen === 'faro' ? textos.margenMedido : textos.margenProvisional;
  if (estimacion.referencias === 'oit') {
    return `${incierta}${textos.metodoOit(margen)}`;
  }
  if (estimacion.referencias === 'subgrupo') {
    return `${incierta}${textos.subgrupo}`;
  }
  return `${incierta}${textos.rubrica(margen)}`;
}

function nombreDe(tarea: TareaEntrada): string {
  return tarea.texto.trim().replace(/[\s.;:]+$/, '');
}

export function comprobarReferenciaOit(
  ambito: Pick<Ambito, 'datos' | 'ocupacion'>,
  tarea: TareaEntrada,
  referencia: ReferenciaOit,
): TareaOitConNota {
  const { isco08, secundario } = ambito.ocupacion;
  const oit = ambito.datos.oit.tareas[referencia.tareaOit];
  if (!oit || oit.nota === null) {
    throw new EntradaInvalida(`Tarea OIT sin nota: ${referencia.tareaOit}`);
  }
  const esDeSusGrupos = oit.isco08 === isco08 || oit.isco08 === secundario;
  if (referencia.relacion === 'propia' && !esDeSusGrupos) {
    throw new EntradaInvalida(`La tarea ${tarea.id} no pertenece a la ocupación ${isco08}`);
  }
  return { ...oit, nota: oit.nota };
}

function origenOficial(
  ambito: Ambito,
  oit: TareaOitConNota,
  relacion: ReferenciaOit['relacion'],
  cita: string,
): string {
  const textos = ambito.lengua.textos.origen;
  const citada = { cita, indice: oit.indice, isco08: oit.isco08, titulo: '' };
  if (relacion !== 'propia') {
    return textos.oficialEquivalente(citada);
  }
  if (ambito.ocupacion.secundario !== null) {
    return textos.oficialDelGrupo({ ...citada, titulo: ambito.lengua.tituloIsco(oit.isco08) });
  }
  return textos.oficialPropia(citada);
}

function citaOficial(lengua: Lengua, textoCorto: string | null, textoIngles: string): string {
  if (textoCorto !== null) {
    return textoCorto;
  }
  return lengua.original(recortarEnPalabras(textoIngles, MAX_CARACTERES_CITA), 'en');
}

const REDACCION_MANUAL: EstadoTexto = 'redacción manual';

export function esRedaccionManual(estado: EstadoTexto | undefined): boolean {
  return estado === REDACCION_MANUAL;
}

function textosDeLaTareaOficial(
  ambito: Ambito,
  tareaOit: string,
): Pick<TareaInforme, 'iaPodria' | 'loTuyo' | 'textosIa'> {
  const { datos, lengua } = ambito;
  const texto = datos.textos.tareas[tareaOit];
  const frase = (campo: 'ia_podria' | 'lo_tuyo') => {
    const dato = textoDeTareaEn(datos, tareaOit, campo, lengua.idioma);
    return dato ? lengua.fraseDeIa(dato) : null;
  };
  const iaPodria = frase('ia_podria');
  const loTuyo = frase('lo_tuyo');
  const traducidos = lengua.idioma !== 'es' && iaPodria?.idioma === lengua.idioma;
  return {
    iaPodria: iaPodria ? lengua.usar(iaPodria) : null,
    loTuyo: loTuyo ? lengua.usar(loTuyo) : null,
    textosIa: !!texto?.ia_podria && (!esRedaccionManual(texto.estado) || traducidos),
  };
}

function tareaConNotaOit(ambito: Ambito, tarea: TareaEntrada, referencia: ReferenciaOit, comun: Comun): TareaInforme {
  const { lengua } = ambito;
  const oit = comprobarReferenciaOit(ambito, tarea, referencia);
  const cita = citaOficial(lengua, lengua.textoDeTarea(referencia.tareaOit, 'corto'), oit.texto_en);
  return {
    ...comun,
    nombre: nombreDe(tarea),
    valor: oit.nota,
    margen: oit.margen,
    franja: franja(oit.nota),
    franjasPosibles: franjasDelMargen(oit.margen),
    evidencia: 'estimacion-oit',
    incierta: false,
    origenValor: origenOficial(ambito, oit, referencia.relacion, cita),
    referencia: {
      tareaOit: referencia.tareaOit,
      isco08: oit.isco08,
      ocupacion: lengua.tituloIsco(oit.isco08),
      relacion: referencia.relacion,
    },
    ...textosDeLaTareaOficial(ambito, referencia.tareaOit),
    competencias: competenciasDeTareaOficial(ambito, referencia.tareaOit, oit.isco08),
  };
}

function motivoEstimacionInvalida(estimacion: Estimacion): 'margen' | 'escala' | null {
  const dentroDelMargen = estimacion.margen[0] <= estimacion.valor && estimacion.valor <= estimacion.margen[1];
  if (!dentroDelMargen) {
    return 'margen';
  }
  if ([estimacion.valor, ...estimacion.margen].some((nota) => !Number.isFinite(nota) || nota < 0 || nota > 1)) {
    return 'escala';
  }
  return null;
}

function comprobarEstimacion(tarea: TareaEntrada, estimacion: Estimacion): void {
  const motivo = motivoEstimacionInvalida(estimacion);
  if (motivo === 'margen') {
    throw new EntradaInvalida(`Estimación fuera de su margen: ${tarea.id}`);
  }
  if (motivo === 'escala') {
    throw new EntradaInvalida(`Estimación fuera de escala 0–1: ${tarea.id}`);
  }
}

export function prepararEstimacionesParaInforme(entrada: Entrada): {
  entrada: Entrada;
  tareasSinEstimacion: ReadonlySet<string>;
} {
  const tareasSinEstimacion = new Set<string>();
  const tareas = entrada.tareas.map((tarea) => {
    const { estimacion, ...sinEstimacion } = tarea;
    if (tarea.referencia || !estimacion || motivoEstimacionInvalida(estimacion) === null) {
      return tarea;
    }
    tareasSinEstimacion.add(tarea.id);
    return sinEstimacion;
  });
  return { entrada: tareasSinEstimacion.size ? { ...entrada, tareas } : entrada, tareasSinEstimacion };
}

function tareaConEstimacion(ambito: Ambito, tarea: TareaEntrada, estimacion: Estimacion, comun: Comun): TareaInforme {
  comprobarEstimacion(tarea, estimacion);
  const { lengua } = ambito;
  const enCastellano = (texto: string | undefined): string | null =>
    texto === undefined ? null : lengua.usar(lengua.fraseDeIa({ texto, idioma: 'es' }));
  const deEjemplo = estimacion.origen === 'ejemplo';
  return {
    ...comun,
    valor: estimacion.valor,
    margen: estimacion.margen,
    franja: franja(estimacion.valor),
    franjasPosibles: franjasDelMargen(estimacion.margen),
    evidencia: 'estimacion-faro',
    nombre: nombreDe(tarea),
    incierta: estimacion.incierta ?? false,
    origenValor: origenEstimacion(estimacion, lengua.textos.origen),
    ...(deEjemplo ? { ejemplo: true } : {}),
    referencia: null,
    iaPodria: enCastellano(estimacion.iaPodria),
    loTuyo: enCastellano(estimacion.loTuyo),
    textosIa: !deEjemplo && !!(estimacion.iaPodria || estimacion.loTuyo),
    competencias: competencias(ambito, ambito.ocupacion.esco, estimacion.competencias ?? []),
  };
}

function tareaSinNota(ambito: Ambito, tarea: TareaEntrada, comun: Comun): TareaInforme {
  const { origen } = ambito.lengua.textos;
  const estimacionNoDisponible = ambito.tareasSinEstimacion?.has(tarea.id) ?? false;
  let origenValor = ambito.sinReferencias ? origen.sinReferencias : origen.insuficiente;
  if (estimacionNoDisponible) {
    origenValor = origen.estimacionNoDisponible;
  }
  return {
    ...comun,
    nombre: nombreDe(tarea),
    valor: null,
    margen: null,
    franja: null,
    evidencia: 'insuficiente',
    incierta: false,
    origenValor,
    ...(estimacionNoDisponible ? { motivoSinNota: 'estimacion-no-disponible' as const } : {}),
    referencia: null,
    iaPodria: null,
    loTuyo: null,
    textosIa: false,
    competencias: [],
  };
}

export function tareaInforme(ambito: Ambito, tarea: TareaEntrada): TareaInforme {
  const comun: Comun = { id: tarea.id, texto: tarea.texto, tiempo: tarea.tiempo, peso: PESOS[tarea.tiempo] };
  if (tarea.referencia) {
    return tareaConNotaOit(ambito, tarea, tarea.referencia, comun);
  }
  if (tarea.estimacion) {
    return tareaConEstimacion(ambito, tarea, tarea.estimacion, comun);
  }
  return tareaSinNota(ambito, tarea, comun);
}
