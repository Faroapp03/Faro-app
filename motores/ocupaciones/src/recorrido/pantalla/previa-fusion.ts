import type { Idioma } from '../../../../../src/comun/idioma.ts';
import { normalizar } from '../../../../../src/comun/texto.ts';
import type { Datos } from '../../../../../src/dominio/tipos-paquete.ts';
import modeloEstatico from '../../../modelos/modelo-estatico.json' with { type: 'json' };
import modeloEstaticoSinClasificador from '../../../modelos/modelo-estatico-sin-clasificador.json' with {
  type: 'json',
};
import modeloLexico from '../../../modelos/modelo-lexico.json' with { type: 'json' };
import modeloLexicoSinClasificador from '../../../modelos/modelo-lexico-sin-clasificador.json' with { type: 'json' };
import type { ResultadoDeBusqueda } from '../../busqueda/analisis.ts';
import { buscarConContexto } from '../../busqueda/analisis.ts';
import type { Area } from '../../busqueda/area.ts';
import { DENOMINACIONES_DE_DICCIONARIO } from '../../busqueda/denominaciones-de-diccionario.ts';
import { textoComoEnEsco } from '../../busqueda/ocupaciones.ts';
import { palabrasDe } from '../../busqueda/palabras.ts';
import type { ClasificadorMovil, GrupoProbable } from '../fusion/clasificador-movil.ts';
import {
  comprobarModelo,
  type DecisionDeFusion,
  fusionar,
  type ModeloDeFusion,
  type PreviaDeFusion,
  previaParaElMotor,
  type SimilitudesDeConsulta,
} from '../fusion/faro-fusion.ts';
import type { VectoresMovil } from '../fusion/vectores-movil.ts';
import { CONFIGURACION } from '../preguntas/motor.ts';
import type { Atributos, CandidataBusqueda, Configuracion, PreviaExplicita } from '../preguntas/tipos.ts';
import { type ContextoDePrevia, type Previa, previaLexica, textoDeBusqueda, tituloOcupacion } from './servicio.ts';

type VectoresDeConsulta = (texto: string, idioma: 'es' | 'ca') => readonly SimilitudesDeConsulta[] | null;

interface AjusteDeFusion {
  readonly umbralProponer: number;
  readonly fondoMinimo: number;
  readonly error: number;
  readonly umbralSinRival?: number;
  readonly rivalCercano?: number;
}

interface ModeloConAjuste {
  readonly modelo: ModeloDeFusion;
  readonly modeloSinClasificador?: ModeloDeFusion;
  readonly ajuste: AjusteDeFusion;
}

interface OpcionesDeFusion {
  readonly sinVectores: ModeloConAjuste;
  readonly conVectores?: ModeloConAjuste & { readonly vectores: VectoresDeConsulta };
  readonly atributos?: Atributos;
}

const AJUSTE_LEXICO: AjusteDeFusion = {
  umbralProponer: 0.8,
  umbralSinRival: 0.6,
  rivalCercano: 0.1,
  fondoMinimo: 0.02,
  error: 0.2,
};
const AJUSTE_ESTATICO: AjusteDeFusion = { umbralProponer: 0.5, fondoMinimo: 0.02, error: 0.2 };

const NUNCA = 2;
const YA = 0;
const PUNTOS_NOMBRE_DE_OFICIO = 100;
const GRUPOS_DE_LA_PROPUESTA = 3;
const MASA_PROPUESTA_DIRECTA = 0.8;
const PESO_DEL_AREA = 0.3;

export function oficioVacio(datos: Datos, texto: string, busqueda: ResultadoDeBusqueda): boolean {
  if (!busqueda.lugar) {
    return false;
  }
  const sinLugar = normalizar(textoDeBusqueda(texto)).replace(busqueda.lugar, ' ').trim();
  return !sinLugar || buscarConContexto(datos, sinLugar).candidatas.length === 0;
}

function nombreDeOficioClaro(busqueda: ResultadoDeBusqueda, d: DecisionDeFusion): boolean {
  const masa = d.grupos.slice(0, GRUPOS_DE_LA_PROPUESTA).reduce((s, g) => s + g.p, 0);
  return (
    !busqueda.necesitaPrecision &&
    (busqueda.candidatas[0]?.puntos ?? 0) >= PUNTOS_NOMBRE_DE_OFICIO &&
    masa >= MASA_PROPUESTA_DIRECTA
  );
}

function configuracion(directa: boolean, ajuste: AjusteDeFusion): Partial<Configuracion> {
  const umbral = directa ? YA : ajuste.umbralProponer;
  return {
    umbralAfirmar: NUNCA,
    umbralProponer: umbral,
    umbralProponerSinPreguntas: umbral,
    error: ajuste.error,
    ...(directa || ajuste.umbralSinRival === undefined
      ? {}
      : { umbralProponerSinRival: ajuste.umbralSinRival, rivalCercano: ajuste.rivalCercano ?? 0 }),
  };
}

function candidatasConTitulos(datos: Datos, lexicas: readonly CandidataBusqueda[], previa: PreviaDeFusion) {
  const vistas = new Set(lexicas.map((c) => c.esco));
  const nuevas = previa.ocupaciones
    .filter((o) => !vistas.has(o.esco))
    .map((o) => {
      const titulo = tituloOcupacion(datos, o.esco);
      return { esco: o.esco, isco08: o.isco08, puntos: 0, titulo: titulo.es, tituloCa: titulo.ca };
    });
  return [...lexicas, ...nuevas];
}

function conArea(previa: PreviaDeFusion, area: Area | undefined): PreviaDeFusion {
  const total = area?.grupos.reduce((s, g) => s + g.peso, 0) ?? 0;
  if (!(area && total > 0)) {
    return previa;
  }
  const deGrupo = new Map(area.grupos.map((g) => [g.isco08, (PESO_DEL_AREA * g.peso) / total]));
  const enGrupo = new Map<string, number>();
  for (const o of area.ocupaciones) {
    enGrupo.set(o.isco08, (enGrupo.get(o.isco08) ?? 0) + o.peso);
  }
  const mezcla = (antes: Map<string, number>, extra: Map<string, number>) =>
    new Map(
      [...new Set([...antes.keys(), ...extra.keys()])].map((k) => [
        k,
        (1 - PESO_DEL_AREA) * (antes.get(k) ?? 0) + (extra.get(k) ?? 0),
      ]),
    );
  const grupos = mezcla(new Map(previa.grupos.map((g) => [g.isco08, g.p])), deGrupo);
  const isco = new Map([...previa.ocupaciones, ...area.ocupaciones].map((o) => [o.esco, o.isco08]));
  const extraOcu = new Map(
    area.ocupaciones.map((o) => [o.esco, ((deGrupo.get(o.isco08) ?? 0) * o.peso) / (enGrupo.get(o.isco08) || 1)]),
  );
  const ocupaciones = mezcla(new Map(previa.ocupaciones.map((o) => [o.esco, o.p])), extraOcu);
  return {
    grupos: [...grupos].map(([isco08, p]) => ({ isco08, p })),
    fondo: (1 - PESO_DEL_AREA) * previa.fondo,
    ocupaciones: [...ocupaciones].map(([esco, p]) => ({ esco, isco08: isco.get(esco) ?? '', p })),
  };
}

const NOMBRES_DE_DICCIONARIO: ReadonlySet<string> = new Set(
  [...DENOMINACIONES_DE_DICCIONARIO.values()].flatMap((d) => [...d.es, ...d.ca].map((n) => palabrasDe(n).join(' '))),
);

const VERBOS_DE_OFICIO: ReadonlySet<string> = new Set(['hago', 'hace', 'hacia', 'faig', 'fa', 'feia']);

const vocabularioPorDatos = new WeakMap<Datos, ReadonlySet<string>>();

function vocabularioDeOficios(datos: Datos): ReadonlySet<string> {
  const guardado = vocabularioPorDatos.get(datos);
  if (guardado) {
    return guardado;
  }
  const vocabulario = new Set<string>();
  for (const [esco, o] of Object.entries(datos.esco.ocupaciones)) {
    for (const nombre of [o.titulo, ...(o.alternativos ?? []), tituloOcupacion(datos, esco).ca]) {
      for (const palabra of palabrasDe(nombre ?? '')) {
        vocabulario.add(palabra);
      }
    }
  }
  vocabularioPorDatos.set(datos, vocabulario);
  return vocabulario;
}

function esNombreDelDiccionario(comoEnEsco: string): boolean {
  return NOMBRES_DE_DICCIONARIO.has(
    palabrasDe(comoEnEsco)
      .filter((p) => !VERBOS_DE_OFICIO.has(p))
      .join(' '),
  );
}

export function textoParaVectores(datos: Datos, texto: string, busqueda: ResultadoDeBusqueda): string {
  const comoEnEsco = textoComoEnEsco(textoDeBusqueda(texto));
  if (esNombreDelDiccionario(comoEnEsco)) {
    return '';
  }
  const deOficio = vocabularioDeOficios(datos);
  const deMarcas = new Set(
    busqueda.pistasDeSector.flatMap((p) => (p.marca ? p.palabra.split(' ') : [])).filter((p) => !deOficio.has(p)),
  );
  if (deMarcas.size === 0) {
    return comoEnEsco;
  }
  const sinMarca = normalizar(comoEnEsco)
    .split(' ')
    .filter((p) => p && !deMarcas.has(p))
    .join(' ');
  return palabrasDe(sinMarca).length > 0 ? sinMarca : '';
}

const PUNTOS_DEL_CLASIFICADOR = 100;
const P_MINIMA_DEL_CLASIFICADOR = 0.05;
const GRUPOS_DEL_CLASIFICADOR = 5;
const CLASIFICADOS_SIEMPRE = 2;

const generalDelGrupo = new WeakMap<Datos, Map<string, string>>();

function ocupacionGeneralDelGrupo(datos: Datos, grupo: string): string | undefined {
  let mapa = generalDelGrupo.get(datos);
  if (!mapa) {
    mapa = new Map();
    const niveles = (c: string) => c.split('.').length;
    for (const [esco, o] of Object.entries(datos.esco.ocupaciones)) {
      const antes = mapa.get(o.isco08);
      if (!antes || niveles(esco) < niveles(antes) || (niveles(esco) === niveles(antes) && esco < antes)) {
        mapa.set(o.isco08, esco);
      }
    }
    generalDelGrupo.set(datos, mapa);
  }
  return mapa.get(grupo);
}

function conGruposDelClasificador(
  datos: Datos,
  busqueda: ResultadoDeBusqueda,
  predichos: readonly GrupoProbable[],
): ResultadoDeBusqueda {
  if (predichos.length === 0) {
    return busqueda;
  }
  const candidatas = [...busqueda.candidatas];
  for (const { grupo, p } of predichos) {
    const puntos = PUNTOS_DEL_CLASIFICADOR * p;
    const i = candidatas.findIndex((c) => c.isco08 === grupo);
    if (i >= 0) {
      const c = candidatas[i];
      if (c && c.puntos < puntos) {
        candidatas[i] = { ...c, puntos };
      }
      continue;
    }
    const esco = ocupacionGeneralDelGrupo(datos, grupo);
    if (esco) {
      candidatas.push({
        esco,
        isco08: grupo,
        puntos,
        titulo: tituloOcupacion(datos, esco).es,
        tituloIsco: '',
        descripcion: '',
        cno11: [],
      });
    }
  }
  return { ...busqueda, candidatas };
}

const GRUPOS_CLASIFICADOS = 30;

function clasificacionesDelTexto(texto: string): GrupoProbable[] {
  return clasificador?.predecir(textoComoEnEsco(textoDeBusqueda(texto)), GRUPOS_CLASIFICADOS) ?? [];
}

const P_CONSENSO = 0.8;
const PUNTOS_CONSENSO = 80;

function raiz(palabra: string): string {
  return normalizar(palabra).replace(/[aeo]s?$/, '');
}

function areaDeVerdad(busqueda: ResultadoDeBusqueda): boolean {
  if (!busqueda.area) {
    return false;
  }
  const primeraDelArea = busqueda.area.texto.split(' ')[0] ?? '';
  const primeraDelTitulo = (busqueda.candidatas[0]?.titulo ?? '').split(/[\s/]+/)[0] ?? '';
  return raiz(primeraDelArea) !== raiz(primeraDelTitulo);
}

function consensoDelDiccionario(
  texto: string,
  busqueda: ResultadoDeBusqueda,
  clasificados: readonly GrupoProbable[],
): GrupoProbable | null {
  const lexica = busqueda.candidatas[0];
  if (!lexica || busqueda.necesitaPrecision || busqueda.soloSector || !DENOMINACIONES_DE_DICCIONARIO.has(lexica.esco)) {
    return null;
  }
  if (!esNombreDelDiccionario(textoComoEnEsco(textoDeBusqueda(texto)))) {
    return null;
  }
  const p = clasificados.find((g) => g.grupo === lexica.isco08)?.p ?? 0;
  return { grupo: lexica.isco08, p: Math.max(p, P_CONSENSO) };
}

function grupoDeConsenso(busqueda: ResultadoDeBusqueda, predichos: readonly GrupoProbable[]): GrupoProbable | null {
  const lexica = busqueda.candidatas[0];
  const clasificada = predichos[0];
  if (!(lexica && clasificada) || busqueda.necesitaPrecision || areaDeVerdad(busqueda) || busqueda.soloSector) {
    return null;
  }
  const coinciden = lexica.isco08 === clasificada.grupo;
  return coinciden && lexica.puntos >= PUNTOS_CONSENSO && clasificada.p >= P_CONSENSO ? clasificada : null;
}

function conProbabilidadDelClasificador(
  previa: PreviaDeFusion,
  consenso: GrupoProbable,
  suya: number,
  deLaCabeza: number,
): PreviaDeFusion {
  const nueva = Math.max(consenso.p, deLaCabeza, suya);
  const otros = suya < 1 ? (1 - nueva) / (1 - suya) : 0;
  const delGrupo = suya > 0 ? nueva / suya : 1;
  const escala = (isco08: string) => (isco08 === consenso.grupo ? delGrupo : otros);
  return {
    grupos: previa.grupos.map((g) => ({ ...g, p: g.isco08 === consenso.grupo ? nueva : g.p * otros })),
    fondo: previa.fondo * otros,
    ocupaciones: previa.ocupaciones.map((o) => ({ ...o, p: o.p * escala(o.isco08) })),
  };
}

function conGrupoEnCabeza(previa: PreviaDeFusion, consenso: GrupoProbable): PreviaDeFusion {
  const suyo = previa.grupos.find((g) => g.isco08 === consenso.grupo);
  const cabeza = [...previa.grupos].sort((a, b) => b.p - a.p)[0];
  if (!(suyo && cabeza)) {
    return previa;
  }
  if (cabeza.p < CONFIGURACION.pMinimaPropuesta) {
    return conProbabilidadDelClasificador(previa, consenso, suyo.p, cabeza.p);
  }
  if (cabeza.isco08 === consenso.grupo) {
    return previa;
  }
  const factor = (isco08: string) => {
    if (isco08 === consenso.grupo) {
      return suyo.p > 0 ? cabeza.p / suyo.p : 1;
    }
    return isco08 === cabeza.isco08 ? suyo.p / cabeza.p : 1;
  };
  return {
    ...previa,
    grupos: previa.grupos.map((g) => ({ ...g, p: g.p * factor(g.isco08) })),
    ocupaciones: previa.ocupaciones.map((o) => ({ ...o, p: o.p * factor(o.isco08) })),
  };
}

function proponerSinPreguntar(
  contexto: ContextoDePrevia,
  busqueda: ResultadoDeBusqueda,
  d: DecisionDeFusion,
  consenso: GrupoProbable | null,
): boolean {
  if (contexto.rechazada || busqueda.soloSector) {
    return false;
  }
  if (consenso !== null) {
    return true;
  }
  return !busqueda.area && (d.esEsta || nombreDeOficioClaro(busqueda, d));
}

function elegir(opciones: OpcionesDeFusion, texto: string, idioma: Idioma) {
  const v = opciones.conVectores;
  const vectores = texto ? v?.vectores(texto, idioma) : null;
  const elegido = v && vectores ? { ...v, vectores } : { ...opciones.sinVectores, vectores: [] };
  return clasificador ? elegido : { ...elegido, modelo: elegido.modeloSinClasificador ?? elegido.modelo };
}

function decidir(
  datos: Datos,
  busqueda: ResultadoDeBusqueda,
  contexto: ContextoDePrevia,
  { elegido, clasificados }: { readonly elegido: Elegido; readonly clasificados: readonly GrupoProbable[] },
) {
  return fusionar(
    {
      lexico: busqueda.candidatas,
      clasificador: clasificados.map((g) => [g.grupo, g.p] as const),
      vectores: elegido.vectores,
      pistas: busqueda.pistasDeSector,
      necesitaPrecision: busqueda.necesitaPrecision,
      idioma: contexto.idioma,
      texto: textoDeBusqueda(contexto.texto),
      oficioVacio: oficioVacio(datos, contexto.texto, busqueda),
    },
    elegido.modelo,
    {
      grupoDe: (esco) => datos.esco.ocupaciones[esco]?.isco08,
      ocupados: (isco08) => elegido.atributos?.grupos[isco08]?.pr,
    },
  );
}

type Elegido = ReturnType<typeof elegir> & { readonly atributos: Atributos | undefined };

function previaDeFusion(opciones: OpcionesDeFusion): Previa {
  return (datos, busqueda, contexto) => {
    const lexica = previaLexica(datos, busqueda, contexto);
    const elegido = {
      ...elegir(
        opciones,
        busqueda.soloSector ? '' : textoParaVectores(datos, contexto.texto, busqueda),
        contexto.idioma,
      ),
      atributos: contexto.atributos ?? opciones.atributos,
    };
    const clasificados = clasificacionesDelTexto(contexto.texto);
    const predichos = clasificados
      .slice(0, GRUPOS_DEL_CLASIFICADOR)
      .filter((g, i) => g.p >= P_MINIMA_DEL_CLASIFICADOR || i < CLASIFICADOS_SIEMPRE);
    const d = decidir(datos, conGruposDelClasificador(datos, busqueda, predichos), contexto, { elegido, clasificados });
    if (d.grupos.length === 0) {
      return lexica;
    }
    const consenso = contexto.rechazada
      ? null
      : (consensoDelDiccionario(contexto.texto, busqueda, clasificados) ?? grupoDeConsenso(busqueda, predichos));
    const directa = proponerSinPreguntar(contexto, busqueda, d, consenso);
    const conAreaYa = conArea(previaParaElMotor(d), busqueda.area);
    const base = consenso ? conGrupoEnCabeza(conAreaYa, consenso) : conAreaYa;
    const previa = conSueloDelClasificador(base, contexto);
    return {
      candidatas: candidatasConTitulos(datos, lexica.candidatas, previa),
      previa: { ...previa, fondo: Math.max(previa.fondo, elegido.ajuste.fondoMinimo) },
      configuracion: configuracion(directa, elegido.ajuste),
      reserva: clasificados.map((g) => g.grupo),
      reservaEnAlternativas: elegido.vectores.length === 0,
    };
  };
}

const GRUPOS_DEL_SUELO = 10;
const SUELO_DEL_CLASIFICADOR = 0.01;

function conSueloDelClasificador<T extends PreviaExplicita>(previa: T, contexto: ContextoDePrevia): T {
  if (!contexto.conRespuestas) {
    return previa;
  }
  const predichos = clasificador?.predecir(textoComoEnEsco(textoDeBusqueda(contexto.texto)), GRUPOS_DEL_SUELO) ?? [];
  const nuevos = predichos.map((g) => g.grupo).filter((g) => !previa.grupos.some((x) => x.isco08 === g));
  if (nuevos.length === 0) {
    return previa;
  }
  const total = previa.grupos.reduce((s, g) => s + g.p, 0);
  return {
    ...previa,
    grupos: [...previa.grupos, ...nuevos.map((isco08) => ({ isco08, p: SUELO_DEL_CLASIFICADOR * total }))],
  } as T;
}

export const VECTORES_EN_LA_PANTALLA = true;

let tabla: Pick<VectoresMovil, 'similitudes'> | null = null;

export function usarVectores(cargada: Pick<VectoresMovil, 'similitudes'> | null): void {
  tabla = cargada;
}

export const CLASIFICADOR_EN_LA_PANTALLA = true;

let clasificador: Pick<ClasificadorMovil, 'predecir'> | null = null;

export function usarClasificador(cargado: Pick<ClasificadorMovil, 'predecir'> | null): void {
  clasificador = cargado;
}

interface EstadoDeLaIa {
  readonly conVectores: boolean;
  readonly conClasificador: boolean;
}

export function estadoDeLaIa(): EstadoDeLaIa {
  return { conVectores: tabla !== null, conClasificador: clasificador !== null };
}

export const previaCalibrada: Previa = previaDeFusion({
  sinVectores: {
    modelo: comprobarModelo(modeloLexico),
    modeloSinClasificador: comprobarModelo(modeloLexicoSinClasificador),
    ajuste: AJUSTE_LEXICO,
  },
  conVectores: {
    modelo: comprobarModelo(modeloEstatico),
    modeloSinClasificador: comprobarModelo(modeloEstaticoSinClasificador),
    ajuste: AJUSTE_ESTATICO,
    vectores: (texto, idioma) => (tabla ? [tabla.similitudes(texto, idioma)] : null),
  },
});
