import type { Idioma } from '../../../../../src/comun/idioma.ts';
import { normalizar } from '../../../../../src/comun/texto.ts';
import { textoDeTareaEn, tituloCnoEn, tituloEscoEn, tituloIscoEn } from '../../../../../src/dominio/datos-en-idioma.ts';
import { ocupacionesDelGrupo } from '../../../../../src/dominio/grupos.ts';
import type { Datos } from '../../../../../src/dominio/tipos-paquete.ts';
import { MAX_BUSQUEDA, MAX_RELATO } from '../../../../../src/seguridad/limites.ts';
import { limpiarDatosPersonales } from '../../../../../src/seguridad/privacidad.ts';
import { textoParaBuscar } from '../../../../../src/seguridad/texto-para-buscar.ts';
import { buscarConContexto, type ResultadoDeBusqueda } from '../../busqueda/analisis.ts';
import type { Area } from '../../busqueda/area.ts';
import { DENOMINACIONES_DE_DICCIONARIO } from '../../busqueda/denominaciones-de-diccionario.ts';
import { palabrasDe } from '../../busqueda/palabras.ts';
import sectores from '../../busqueda/sectores.json' with { type: 'json' };
import { siguientePasoConPropuestas } from '../preguntas/motor.ts';
import { generoDeTexto, tituloEnGenero } from '../preguntas/ocupaciones.ts';
import { PROPUESTA } from '../preguntas/textos.ts';
import type {
  AreaDeTexto,
  Atributos,
  CandidataBusqueda,
  Configuracion,
  Hipotesis,
  OcupacionProbable,
  Opcion,
  Paso,
  Pregunta,
  PreviaExplicita,
  Respuesta,
} from '../preguntas/tipos.ts';
import { quitarCortesia, type TipoDeCortesia } from './cortesia.ts';
import { previaCalibrada } from './previa-fusion.ts';
import {
  aparece,
  formasDeLaTarea,
  formasDelRelato,
  type SimilitudDeTareas,
  similitudLexica,
  type TareaComparable,
} from './tareas.ts';

export interface Versiones {
  readonly es: string;
  readonly ca: string;
}

const LIMITE_CANDIDATAS = 12;
const TAREAS_DE_MUESTRA = 2;
const UMBRAL_PREMARCAR = 1.2;
const UMBRAL_ENLAZAR = 1.2;

function versiones(dato: (idioma: Idioma) => string | null | undefined): Versiones {
  const es = dato('es') ?? '';
  return { es, ca: dato('ca') ?? es };
}

export function tituloGrupo(datos: Datos, isco08: string): Versiones {
  return versiones((idioma) => tituloIscoEn(datos, isco08, idioma)?.texto);
}

export function tituloOcupacion(datos: Datos, esco: string): Versiones {
  return datos.esco.ocupaciones[esco]
    ? versiones((idioma) => tituloEscoEn(datos, esco, idioma).texto)
    : { es: '', ca: '' };
}

function textoTarea(datos: Datos, id: string, campo: 'corto' | 'texto'): Versiones {
  return versiones((idioma) => textoDeTareaEn(datos, id, campo, idioma)?.texto);
}

interface TareaDelGrupo {
  readonly id: string;
  readonly corto: Versiones;
  readonly texto: Versiones;
}

const tareasPorDatos = new WeakMap<Datos, Map<string, TareaDelGrupo[]>>();

function tareaConTextos(datos: Datos, id: string): TareaDelGrupo | null {
  const corto = textoTarea(datos, id, 'corto');
  const texto = textoTarea(datos, id, 'texto');
  if (!(corto.es || texto.es)) {
    return null;
  }
  return { id, corto: corto.es ? corto : texto, texto: texto.es ? texto : corto };
}

function indiceDeTareas(datos: Datos): Map<string, TareaDelGrupo[]> {
  const porGrupo = new Map<string, { indice: number; tarea: TareaDelGrupo }[]>();
  for (const [id, oficial] of Object.entries(datos.oit.tareas)) {
    const tarea = tareaConTextos(datos, id);
    if (tarea) {
      porGrupo.set(oficial.isco08, [...(porGrupo.get(oficial.isco08) ?? []), { indice: oficial.indice, tarea }]);
    }
  }
  return new Map([...porGrupo].map(([g, l]) => [g, l.sort((a, b) => a.indice - b.indice).map((x) => x.tarea)]));
}

export function tareasDelGrupo(datos: Datos, isco08: string): readonly TareaDelGrupo[] {
  let indice = tareasPorDatos.get(datos);
  if (!indice) {
    indice = indiceDeTareas(datos);
    tareasPorDatos.set(datos, indice);
  }
  return indice.get(isco08) ?? [];
}

export function textoDeBusqueda(texto: string): string {
  return textoParaBuscar(texto, { omitirCorchetes: true }).slice(0, MAX_BUSQUEDA);
}

function textoDelRelato(texto: string): string {
  return limpiarDatosPersonales(texto.slice(0, MAX_RELATO)).texto;
}

const RELLENO_DE_SECTOR = new Set(['sector', 'ramo', 'mundo', 'rama', 'mon']);
const PUNTOS_DEL_SECTOR = 60;
const PASO_DEL_SECTOR = 4;
const OFICIOS_EN_LA_PREGUNTA_DEL_SECTOR = 4;

interface SectorEscrito {
  readonly forma: string;
  readonly ocupaciones: readonly string[];
  readonly frase: { readonly es: string; readonly ca: string };
}

const FORMAS_DE_SECTOR = new Map<string, SectorEscrito>();
for (const s of sectores.sectores) {
  for (const forma of s.formas) {
    const clave = palabrasDe(forma).join(' ');
    if (!FORMAS_DE_SECTOR.has(clave)) {
      FORMAS_DE_SECTOR.set(clave, { forma, ocupaciones: s.ocupaciones, frase: s.frase });
    }
  }
}

function sectorSolo(texto: string): SectorEscrito | null {
  const frase = palabrasDe(textoDeBusqueda(texto))
    .filter((p) => !RELLENO_DE_SECTOR.has(p))
    .join(' ');
  return frase ? (FORMAS_DE_SECTOR.get(frase) ?? null) : null;
}

function conOficiosDelSector(datos: Datos, busqueda: ResultadoDeBusqueda, sector: SectorEscrito): ResultadoDeBusqueda {
  const { area: _area, necesitaPrecision: _precision, ...resto } = busqueda;
  const candidatas = sector.ocupaciones.flatMap((esco, i) => {
    const o = datos.esco.ocupaciones[esco];
    return o
      ? [
          {
            esco,
            titulo: o.titulo,
            isco08: o.isco08,
            tituloIsco: '',
            descripcion: '',
            puntos: PUNTOS_DEL_SECTOR - PASO_DEL_SECTOR * i,
            cno11: [],
          },
        ]
      : [];
  });
  return { ...resto, candidatas, soloSector: sector.forma, fraseDelSector: sector.frase };
}

export function buscar(datos: Datos, texto: string, idioma: Idioma): ResultadoDeBusqueda {
  const busqueda = buscarConContexto(datos, textoDeBusqueda(texto), { idioma, limite: LIMITE_CANDIDATAS });
  const sector = sectorSolo(texto);
  return sector ? conOficiosDelSector(datos, busqueda, sector) : busqueda;
}

interface EntradaPrevia {
  readonly candidatas: readonly CandidataBusqueda[];
  readonly configuracion?: Partial<Configuracion>;
  readonly previa?: PreviaExplicita;
  readonly reserva?: readonly string[];
  readonly reservaEnAlternativas?: boolean;
}

export type Previa = (datos: Datos, busqueda: ResultadoDeBusqueda, contexto: ContextoDePrevia) => EntradaPrevia;

export interface ContextoDePrevia {
  readonly texto: string;
  readonly idioma: Idioma;
  readonly atributos?: Atributos;
  readonly anadido?: string;
  readonly rechazada?: boolean;
  readonly conRespuestas?: boolean;
}

const GRUPOS_POR_TAREAS = 8;
const PUNTOS_POR_PARECIDO = 12;
const MAX_PUNTOS_POR_TAREAS = 60;
const MIN_PALABRAS_RELATO = 3;

const formasPorDatos = new WeakMap<Datos, { grupo: string; formas: string[] }[]>();

export function gruposPorTareas(datos: Datos, texto: string): { grupo: string; parecido: number }[] {
  const delRelato = formasDelRelato(textoDelRelato(texto));
  if (delRelato.length < MIN_PALABRAS_RELATO) {
    return [];
  }
  let indice = formasPorDatos.get(datos);
  if (!indice) {
    indice = Object.keys(datos.clasificaciones.isco08_es).flatMap((grupo) =>
      comparables(tareasDelGrupo(datos, grupo)).map((t) => ({ grupo, formas: formasDeLaTarea(t) })),
    );
    formasPorDatos.set(datos, indice);
  }
  const tareas = indice;
  const idf = delRelato.map((formas) => {
    const con = tareas.filter((t) => aparece(formas, t.formas)).length;
    return con === 0 ? 0 : Math.log(1 + tareas.length / con);
  });
  const mejor = new Map<string, number>();
  for (const t of tareas) {
    const p = delRelato.reduce((s, formas, i) => s + (aparece(formas, t.formas) ? (idf[i] ?? 0) : 0), 0);
    if (p > (mejor.get(t.grupo) ?? 0)) {
      mejor.set(t.grupo, p);
    }
  }
  return [...mejor]
    .map(([grupo, parecido]) => ({ grupo, parecido }))
    .sort((a, b) => b.parecido - a.parecido || (a.grupo < b.grupo ? -1 : 1))
    .slice(0, GRUPOS_POR_TAREAS);
}

const VENTAJA_TAREAS_CONTADAS = 12;
const CAIDA_TAREAS_CONTADAS = 3;

function sumarTareasContadas(
  datos: Datos,
  candidatas: readonly CandidataBusqueda[],
  anadido: string,
): CandidataBusqueda[] {
  const grupos = gruposPorTareas(datos, anadido);
  const mejor = grupos[0]?.parecido ?? 0;
  if (!mejor) {
    return [...candidatas];
  }
  const base = Math.max(0, ...candidatas.map((c) => c.puntos));
  const ventaja = new Map(
    grupos.map(({ grupo, parecido }) => [
      grupo,
      base + VENTAJA_TAREAS_CONTADAS * Math.exp(-CAIDA_TAREAS_CONTADAS * (mejor - parecido)),
    ]),
  );
  const subidas = candidatas.map((c) => ({ ...c, puntos: Math.max(c.puntos, ventaja.get(c.isco08) ?? 0) }));
  const nuevas = [...ventaja]
    .filter(([grupo]) => !candidatas.some((c) => c.isco08 === grupo))
    .map(([isco08, puntos]) => ({ isco08, puntos }));
  return [...subidas, ...nuevas];
}

export const previaLexica: Previa = (datos, busqueda, { texto, anadido }) => {
  const candidatas: CandidataBusqueda[] = busqueda.candidatas.map((c) => {
    const ca = tituloOcupacion(datos, c.esco).ca;
    return { esco: c.esco, isco08: c.isco08, puntos: c.puntos, titulo: c.titulo, ...(ca ? { tituloCa: ca } : {}) };
  });
  if (candidatas.length === 0) {
    for (const { grupo, parecido } of gruposPorTareas(datos, texto)) {
      candidatas.push({ isco08: grupo, puntos: Math.min(MAX_PUNTOS_POR_TAREAS, PUNTOS_POR_PARECIDO * parecido) });
    }
  }
  const conTareas = sumarTareasContadas(datos, candidatas, anadido ?? '');
  return { candidatas: conTareas };
};

export interface Lectura {
  readonly lugar?: string;
  readonly sectores: readonly string[];
  readonly correcciones: readonly { readonly de: string; readonly a: string }[];
  readonly necesitaPrecision?: string;
  readonly sinCandidatas: boolean;
  readonly sinComprension: boolean;
  readonly conVectores?: boolean;
  readonly conClasificador?: boolean;
  readonly cortesia?: readonly TipoDeCortesia[];
}

interface HipotesisEnIdiomas {
  readonly grupo: string;
  readonly confianza: number;
  readonly tituloGrupo: Versiones;
  readonly ocupacion?: { readonly esco: string; readonly titulo: Versiones };
}

interface AlternativaEnIdiomas {
  readonly id: string;
  readonly hipotesis: HipotesisEnIdiomas;
}

export type PasoDePantalla =
  | {
      readonly tipo: 'pregunta';
      readonly pregunta: Pregunta;
      readonly numero: number;
      readonly maximo: number;
    }
  | {
      readonly tipo: 'propuesta';
      readonly id: string;
      readonly local: boolean;
      readonly mejor: HipotesisEnIdiomas;
      readonly opciones: readonly Opcion[];
      readonly alternativas: readonly AlternativaEnIdiomas[];
      readonly numero: number;
      readonly maximo: number;
      readonly preguntasHechas: number;
    }
  | {
      readonly tipo: 'decidida';
      readonly grupo: string;
      readonly esco?: string;
      readonly soloGrupo: boolean;
      readonly preguntasHechas: number;
    }
  | { readonly tipo: 'no_encontrada'; readonly preguntasHechas: number };

interface PeticionDePaso {
  readonly texto: string;
  readonly idioma: Idioma;
  readonly respuestas: readonly Respuesta[];
  readonly anadido?: string;
}

function enIdiomas(datos: Datos, h: Hipotesis, ocupaciones: readonly OcupacionProbable[] = []): HipotesisEnIdiomas {
  const esco = h.ocupacion?.esco ?? ocupaciones.find((o) => o.grupo === h.grupo)?.esco;
  return {
    grupo: h.grupo,
    confianza: h.confianza,
    tituloGrupo: tituloGrupo(datos, h.grupo),
    ...(esco && datos.esco.ocupaciones[esco] ? { ocupacion: { esco, titulo: tituloOcupacion(datos, esco) } } : {}),
  };
}

function sinComprension(busqueda: ResultadoDeBusqueda, sinTareas: boolean): boolean {
  const dicho = (busqueda as ResultadoDeBusqueda & { sinComprension?: boolean }).sinComprension === true;
  return (dicho || busqueda.candidatas.length === 0) && sinTareas;
}

export function lectura(busqueda: ResultadoDeBusqueda, sinTareas = true): Lectura {
  return {
    ...(busqueda.lugar ? { lugar: busqueda.lugar } : {}),
    sectores: [...new Set(busqueda.pistasDeSector.map((p) => p.sector))],
    correcciones: busqueda.correcciones ?? [],
    ...(busqueda.necesitaPrecision ? { necesitaPrecision: busqueda.necesitaPrecision } : {}),
    sinCandidatas: busqueda.candidatas.length === 0,
    sinComprension: sinComprension(busqueda, sinTareas),
  };
}

function opcionesLocales(idioma: Idioma): Opcion[] {
  return [
    { id: 'si', texto: PROPUESTA.si[idioma] },
    { id: 'no', texto: PROPUESTA.no[idioma] },
  ];
}

function raizSinGenero(nombre: string): string {
  return normalizar(nombre)
    .split(' ')
    .map((p) => p.replace(/[aeo]$/, ''))
    .join(' ');
}

function palabrasEnA(nombre: string): number {
  return normalizar(nombre)
    .split(' ')
    .filter((p) => p.endsWith('a')).length;
}

function paresDeGenero(nombres: readonly string[]): string[] {
  const pares: string[] = [];
  for (const [i, a] of nombres.entries()) {
    for (const b of nombres.slice(i + 1)) {
      if (raizSinGenero(a) === raizSinGenero(b) && palabrasEnA(a) !== palabrasEnA(b)) {
        pares.push(palabrasEnA(a) > palabrasEnA(b) ? `${b}/${a}` : `${a}/${b}`);
      }
    }
  }
  return pares;
}

function conGenero(paso: PasoDePantalla, texto: string): PasoDePantalla {
  if (paso.tipo !== 'propuesta') {
    return paso;
  }
  const hipotesis = [paso.mejor, ...paso.alternativas.map((a) => a.hipotesis)];
  const deDiccionario = (esco: string) => {
    const d = DENOMINACIONES_DE_DICCIONARIO.get(esco);
    return d ? [...paresDeGenero(d.es), ...paresDeGenero(d.ca)] : [];
  };
  const titulos = hipotesis.flatMap((h) =>
    h.ocupacion ? [h.ocupacion.titulo.es, h.ocupacion.titulo.ca, ...deDiccionario(h.ocupacion.esco)] : [],
  );
  const genero = generoDeTexto(texto, titulos);
  if (!genero) {
    return paso;
  }
  const enGenero = (h: HipotesisEnIdiomas): HipotesisEnIdiomas =>
    h.ocupacion
      ? {
          ...h,
          ocupacion: {
            ...h.ocupacion,
            titulo: {
              es: tituloEnGenero(h.ocupacion.titulo.es, genero, 'es'),
              ca: tituloEnGenero(h.ocupacion.titulo.ca, genero, 'ca'),
            },
          },
        }
      : h;
  return {
    ...paso,
    mejor: enGenero(paso.mejor),
    alternativas: paso.alternativas.map((a) => ({ ...a, hipotesis: enGenero(a.hipotesis) })),
  };
}

const OCUPACIONES_DE_UN_GRUPO_HETEROGENEO = 4;

const primerNivelPorDatos = new WeakMap<Datos, ReadonlyMap<string, number>>();

function ocupacionesDePrimerNivel(datos: Datos): ReadonlyMap<string, number> {
  const guardadas = primerNivelPorDatos.get(datos);
  if (guardadas) {
    return guardadas;
  }
  const cuantas = new Map<string, number>();
  for (const [codigo, { isco08 }] of Object.entries(datos.esco.ocupaciones)) {
    if (codigo.split('.').length === 2) {
      cuantas.set(isco08, (cuantas.get(isco08) ?? 0) + 1);
    }
  }
  primerNivelPorDatos.set(datos, cuantas);
  return cuantas;
}

function conEtiquetasDeGrupo(paso: PasoDePantalla, datos: Datos, atributos: Atributos, idioma: Idioma): PasoDePantalla {
  if (paso.tipo !== 'pregunta' || paso.pregunta.tipo !== 'grupo') {
    return paso;
  }
  const cuantas = ocupacionesDePrimerNivel(datos);
  const opciones = paso.pregunta.opciones.map((o) => {
    const heterogeneo = (cuantas.get(o.id) ?? 0) >= OCUPACIONES_DE_UN_GRUPO_HETEROGENEO;
    const etiqueta = heterogeneo ? atributos.etiquetas4[o.id]?.[idioma] : undefined;
    return etiqueta ? { ...o, texto: etiqueta } : o;
  });
  return { ...paso, pregunta: { ...paso.pregunta, opciones } };
}

function pasoEnIdiomas(datos: Datos, paso: Paso, idioma: Idioma): PasoDePantalla {
  switch (paso.tipo) {
    case 'pregunta':
      return { tipo: 'pregunta', pregunta: paso.pregunta, numero: paso.numero, maximo: paso.maximo };
    case 'propuesta':
      return {
        tipo: 'propuesta',
        id: paso.id,
        local: false,
        mejor: enIdiomas(datos, paso.propuesta),
        opciones: paso.opciones,
        alternativas: paso.alternativas.map((a) => ({ id: a.id, hipotesis: enIdiomas(datos, a.hipotesis) })),
        numero: paso.numero,
        maximo: paso.maximo,
        preguntasHechas: paso.preguntasHechas,
      };
    default:
      return pasoDeResultado(datos, paso, idioma);
  }
}

function pasoDeResultado(datos: Datos, paso: Extract<Paso, { tipo: 'resultado' }>, idioma: Idioma): PasoDePantalla {
  const { mejor, preguntasHechas } = paso;
  if (paso.motivo === 'confirmada' || paso.motivo === 'confirmada_grupo') {
    const soloGrupo = paso.motivo === 'confirmada_grupo';
    const esco = soloGrupo ? undefined : mejor.ocupacion?.esco;
    return { tipo: 'decidida', grupo: mejor.grupo, soloGrupo, preguntasHechas, ...(esco ? { esco } : {}) };
  }
  if (paso.motivo === 'no_encontrada' || !mejor.grupo) {
    return { tipo: 'no_encontrada', preguntasHechas };
  }
  return {
    tipo: 'propuesta',
    id: 'local',
    local: true,
    mejor: enIdiomas(datos, mejor, paso.ocupaciones),
    opciones: opcionesLocales(idioma),
    alternativas: paso.alternativas
      .filter((h) => h.grupo)
      .map((h) => ({
        id: `alt:${h.grupo}:${h.ocupacion?.esco ?? ''}`,
        hipotesis: enIdiomas(datos, h, paso.ocupaciones),
      })),
    numero: paso.rechazos + 1,
    maximo: paso.rechazos + 1,
    preguntasHechas,
  };
}

const PREPOSICIONES_DE_LUGAR = new Set(['en', 'a', 'al', 'con', 'amb']);
const ANTES_DEL_AREA = new Set([
  ...PREPOSICIONES_DE_LUGAR,
  ...['el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas', 'del', 'els', 'les', 'uns', 'unes', 'l'],
]);

export function fraseDelArea(texto: string, area: Pick<Area, 'texto'>): string | undefined {
  const palabras = texto.trim().split(/\s+/u);
  const delArea = palabrasDe(area.texto);
  const inicio = palabras.findIndex((palabra) => partesDe(palabra).includes(delArea[0] ?? ''));
  if (inicio < 0) {
    return undefined;
  }
  const fin = finDelArea(palabras, inicio, delArea);
  let desde = inicio;
  while (desde > 0 && partesDe(palabras[desde - 1] ?? '').every((parte) => ANTES_DEL_AREA.has(parte))) {
    desde -= 1;
  }
  if (!PREPOSICIONES_DE_LUGAR.has(partesDe(palabras[desde] ?? '')[0] ?? '')) {
    return undefined;
  }
  return palabras
    .slice(desde, fin + 1)
    .join(' ')
    .replace(/[.,;:!?…]+$/u, '')
    .toLocaleLowerCase();
}

function partesDe(palabra: string): string[] {
  return normalizar(palabra).split(' ');
}

function finDelArea(palabras: readonly string[], inicio: number, delArea: readonly string[]): number {
  const ultima = delArea.at(-1) ?? '';
  const hasta = Math.min(palabras.length, inicio + 2 * delArea.length);
  for (let i = inicio; i < hasta; i++) {
    if (partesDe(palabras[i] ?? '').includes(ultima)) {
      return i;
    }
  }
  return inicio;
}

function areaConTitulos(datos: Datos, area: Area, texto: string, idioma: Idioma): AreaDeTexto {
  const frase = fraseDelArea(texto, area);
  const deSiempre = { es: `en ${area.texto}`, ca: `a ${area.texto}` };
  return {
    ...area,
    ...(frase ? { frase: { ...deSiempre, [idioma]: frase } } : {}),
    ocupaciones: area.ocupaciones.map((o) => {
      const titulo = tituloOcupacion(datos, o.esco);
      return { ...o, titulo: titulo.es, tituloCa: titulo.ca };
    }),
  };
}

function areaDelMotor(
  datos: Datos,
  busqueda: ResultadoDeBusqueda,
  texto: string,
  idioma: Idioma,
): { area?: AreaDeTexto } {
  if (busqueda.soloSector) {
    const ocupaciones = busqueda.candidatas.slice(0, OFICIOS_EN_LA_PREGUNTA_DEL_SECTOR).map((c) => ({
      esco: c.esco,
      isco08: c.isco08,
      titulo: c.titulo,
      tituloCa: tituloOcupacion(datos, c.esco).ca,
    }));
    return {
      area: {
        nombre: busqueda.soloSector,
        ...(busqueda.fraseDelSector ? { frase: busqueda.fraseDelSector } : {}),
        ocupaciones,
      },
    };
  }
  return busqueda.area ? { area: areaConTitulos(datos, busqueda.area, texto, idioma) } : {};
}

function sinCortesia(peticion: PeticionDePaso): { peticion: PeticionDePaso; cortesia: readonly TipoDeCortesia[] } {
  const { texto, cortesia } = quitarCortesia(peticion.texto);
  if (cortesia.length === 0) {
    return { peticion, cortesia };
  }
  const anadido = peticion.anadido ? quitarCortesia(peticion.anadido).texto : '';
  const { anadido: _anadido, ...resto } = peticion;
  return { peticion: { ...resto, texto, ...(anadido ? { anadido } : {}) }, cortesia };
}

function pasoDeCortesia(cortesia: readonly TipoDeCortesia[]): { lectura: Lectura; paso: PasoDePantalla } {
  return {
    lectura: { sectores: [], correcciones: [], sinCandidatas: true, sinComprension: true, cortesia },
    paso: { tipo: 'no_encontrada', preguntasHechas: 0 },
  };
}

export function pasoDePantalla(
  datos: Datos,
  atributos: Atributos,
  peticionEscrita: PeticionDePaso,
  previa: Previa = previaCalibrada,
): { lectura: Lectura; paso: PasoDePantalla } {
  const { peticion, cortesia } = sinCortesia(peticionEscrita);
  if (cortesia.length > 0 && !/[\p{L}\p{N}]/u.test(peticion.texto)) {
    return pasoDeCortesia(cortesia);
  }
  const busqueda = buscar(datos, peticion.texto, peticion.idioma);
  const entrada = previa(datos, busqueda, {
    texto: peticion.texto,
    idioma: peticion.idioma,
    atributos,
    ...(peticion.anadido ? { anadido: peticion.anadido } : {}),
    ...(peticion.respuestas.some((r) => r.pregunta.startsWith('propuesta:') && r.opcion === 'no')
      ? { rechazada: true }
      : {}),
    ...(peticion.respuestas.length > 0 ? { conRespuestas: true } : {}),
  });
  const paso = siguientePasoConPropuestas(atributos, {
    candidatas: entrada.candidatas,
    idioma: peticion.idioma,
    texto: peticion.texto,
    respuestas: peticion.respuestas,
    pistas: busqueda.pistasDeSector,
    ...(busqueda.necesitaPrecision ? { necesitaPrecision: busqueda.necesitaPrecision } : {}),
    ...areaDelMotor(datos, busqueda, peticion.texto, peticion.idioma),
    ...(entrada.configuracion ? { configuracion: entrada.configuracion } : {}),
    ...(entrada.previa ? { previa: entrada.previa } : {}),
    ...(entrada.reserva ? { reserva: entrada.reserva } : {}),
    ...(entrada.reservaEnAlternativas ? { reservaEnAlternativas: true } : {}),
  });
  return {
    lectura: lectura(busqueda, gruposPorTareas(datos, peticion.texto).length === 0),
    paso: conEtiquetasDeGrupo(
      conGenero(pasoEnIdiomas(datos, paso, peticion.idioma), peticion.texto),
      datos,
      atributos,
      peticion.idioma,
    ),
  };
}

interface OcupacionEnLista {
  readonly esco: string;
  readonly titulo: Versiones;
  readonly grupo: string;
  readonly tituloGrupo: Versiones;
  readonly tareas: readonly Versiones[];
}

function muestraDeTareas(datos: Datos, isco08: string): Versiones[] {
  return tareasDelGrupo(datos, isco08)
    .slice(0, TAREAS_DE_MUESTRA)
    .map((t) => t.corto);
}

export function buscarAMano(datos: Datos, escrito: string, idioma: Idioma): OcupacionEnLista[] {
  const texto = quitarCortesia(escrito).texto;
  return buscar(datos, texto, idioma).candidatas.map((c) => ({
    esco: c.esco,
    titulo: tituloOcupacion(datos, c.esco),
    grupo: c.isco08,
    tituloGrupo: tituloGrupo(datos, c.isco08),
    tareas: muestraDeTareas(datos, c.isco08),
  }));
}

export interface Familia {
  readonly codigo: string;
  readonly gran: string;
  readonly oficial: Versiones;
  readonly grupos: readonly string[];
}

const familiasPorDatos = new WeakMap<Datos, Familia[]>();
const SUBGRUPO = 3;
const SUBGRUPO_PRINCIPAL = 2;
const GRAN_GRUPO = 1;
const CIFRAS_DE_RESPALDO = [SUBGRUPO, SUBGRUPO_PRINCIPAL, GRAN_GRUPO] as const;

function familiasDelGrupo(datos: Datos, isco08: string): Set<string> {
  const correspondencia = datos.clasificaciones.isco08_a_cno11;
  const propias = correspondencia[isco08] ?? [];
  const delPrefijo = (cifras: number) =>
    Object.entries(correspondencia)
      .filter(([g]) => g !== isco08 && g.startsWith(isco08.slice(0, cifras)))
      .flatMap(([, e]) => e);
  const enlaces = [propias, ...CIFRAS_DE_RESPALDO.map(delPrefijo)].find((e) => e.length) ?? [];
  return new Set(enlaces.map(({ cno11 }) => cno11.slice(0, 2)));
}

function ordenDeFamilia(codigo: string): string {
  return codigo === '00' ? '99z' : codigo;
}

export function familias(datos: Datos): readonly Familia[] {
  const guardadas = familiasPorDatos.get(datos);
  if (guardadas) {
    return guardadas;
  }
  const porFamilia = new Map<string, Set<string>>();
  for (const isco08 of Object.keys(datos.clasificaciones.isco08_es)) {
    if (/^\d{4}$/.test(isco08) && tareasDelGrupo(datos, isco08).length > 0) {
      for (const familia of familiasDelGrupo(datos, isco08)) {
        porFamilia.set(familia, (porFamilia.get(familia) ?? new Set()).add(isco08));
      }
    }
  }
  const lista = Object.entries(datos.clasificaciones.cno11)
    .filter(([codigo, v]) => v.nivel === '2' && /^\d{2}$/.test(codigo))
    .map(([codigo, v]) => ({
      codigo,
      gran: v.padre,
      oficial: versiones((idioma) => tituloCnoEn(datos, codigo, idioma)?.texto),
      grupos: [...(porFamilia.get(codigo) ?? [])].sort(),
    }))
    .sort((a, b) => ordenDeFamilia(a.codigo).localeCompare(ordenDeFamilia(b.codigo)));
  familiasPorDatos.set(datos, lista);
  return lista;
}

interface GrupoEnLista {
  readonly isco08: string;
  readonly titulo: Versiones;
  readonly tareas: readonly Versiones[];
}

export function gruposDeFamilia(datos: Datos, codigo: string): GrupoEnLista[] {
  const familia = familias(datos).find((f) => f.codigo === codigo);
  return (familia?.grupos ?? [])
    .map((isco08) => ({ isco08, titulo: tituloGrupo(datos, isco08), tareas: muestraDeTareas(datos, isco08) }))
    .sort((a, b) => a.titulo.es.localeCompare(b.titulo.es, 'es'));
}

interface TareaDelResultado extends TareaDelGrupo {
  readonly parecido: number;
  readonly premarcada: boolean;
}

export interface Resultado {
  readonly grupo: string;
  readonly tituloGrupo: Versiones;
  readonly ocupacion?: { readonly esco: string; readonly titulo: Versiones; readonly descripcion: string };
  readonly ocupacionesDelGrupo: readonly { readonly esco: string; readonly titulo: Versiones }[];
  readonly tareas: readonly TareaDelResultado[];
}

function comparables(tareas: readonly TareaDelGrupo[]): TareaComparable[] {
  return tareas.map((t) => ({ id: t.id, textos: [t.corto.es, t.corto.ca, t.texto.es, t.texto.ca] }));
}

const REDONDEO = 100;

export function resultado(
  datos: Datos,
  peticion: {
    readonly grupo: string;
    readonly esco?: string;
    readonly texto: string;
    readonly elegidas?: readonly string[];
  },
  similitud: SimilitudDeTareas = similitudLexica,
): Resultado | null {
  const tareas = tareasDelGrupo(datos, peticion.grupo);
  if (!datos.clasificaciones.isco08_es[peticion.grupo] || tareas.length === 0) {
    return null;
  }
  const parecidos = similitud(textoDelRelato(peticion.texto), comparables(tareas));
  const ordenadas = tareas
    .map((t, i) => {
      const parecido = Math.round((parecidos[i] ?? 0) * REDONDEO) / REDONDEO;
      const elegida = peticion.elegidas?.includes(t.id) ?? false;
      return { ...t, parecido, premarcada: elegida || parecido >= UMBRAL_PREMARCAR, orden: i };
    })
    .sort((a, b) => Number(b.premarcada) - Number(a.premarcada) || b.parecido - a.parecido || a.orden - b.orden)
    .map(({ orden: _orden, ...t }) => t);
  const ocupacion = peticion.esco ? datos.esco.ocupaciones[peticion.esco] : undefined;
  return {
    grupo: peticion.grupo,
    tituloGrupo: tituloGrupo(datos, peticion.grupo),
    ...(ocupacion && peticion.esco && ocupacion.isco08 === peticion.grupo
      ? {
          ocupacion: {
            esco: peticion.esco,
            titulo: tituloOcupacion(datos, peticion.esco),
            descripcion: ocupacion.descripcion ?? '',
          },
        }
      : {}),
    ocupacionesDelGrupo: ocupacionesDelGrupo(datos, peticion.grupo).map((o) => ({
      esco: o.esco,
      titulo: tituloOcupacion(datos, o.esco),
    })),
    tareas: ordenadas,
  };
}

export function enlazar(
  datos: Datos,
  peticion: { readonly grupo: string; readonly tarea: string },
  similitud: SimilitudDeTareas = similitudLexica,
): { readonly tarea: TareaDelGrupo; readonly parecido: number } | null {
  const tareas = tareasDelGrupo(datos, peticion.grupo);
  const parecidos = similitud(textoDelRelato(peticion.tarea), comparables(tareas));
  let mejor = -1;
  parecidos.forEach((p, i) => {
    if (p >= UMBRAL_ENLAZAR && (mejor < 0 || p > (parecidos[mejor] ?? 0))) {
      mejor = i;
    }
  });
  const tarea = tareas[mejor];
  return tarea ? { tarea, parecido: Math.round((parecidos[mejor] ?? 0) * REDONDEO) / REDONDEO } : null;
}
