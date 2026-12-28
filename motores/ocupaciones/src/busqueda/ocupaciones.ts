import type { Idioma } from '../../../../src/comun/idioma.ts';
import type { Datos } from '../../../../src/dominio/tipos-paquete.ts';
import { type Area, areaDeLaBusqueda } from './area.ts';
import { type Consulta, type Correccion, consultasDe, posicionesCandidatas } from './consulta.ts';
import { delSector, type PistaDeSector, partirOficioYLugar, pistasDeSector, type TextoPartido } from './contexto.ts';
import { marcaDeSigla, SIGLAS_SOLO_EN_MAYUSCULAS } from './denominaciones-de-diccionario.ts';
import { conFrasesDeDiccionario } from './frases-de-diccionario.ts';
import { frecuenciaDeLosGrupos } from './frecuencia.ts';
import { precisionQueFalta } from './genericas.ts';
import { escritoEnCatalan, type Indice, indiceDe, type OcupacionIndexada, reservaCatalana } from './indice.ts';
import { type MarcaEncontrada, marcasDelTexto, pistaDeLaMarca } from './marcas.ts';
import { formaComun, palabrasDe, sinPresentacion } from './palabras.ts';
import { PUNTOS_FRASE_EXACTA, puntuarFormas } from './puntuacion.ts';

const PUNTOS_MINIMOS = 20;
const FACTOR_DE_UN_DECIMAL = 10;

const LIMITE_BUSQUEDA = 8;
const LIMITE_VARIAS = 6;
const BONO_PRIMER_GRUPO = 30;
const BONO_SEGUNDO_GRUPO = 20;
const BONO_TERCER_GRUPO = 10;
const BONO_GRUPO = Object.freeze([BONO_PRIMER_GRUPO, BONO_SEGUNDO_GRUPO, BONO_TERCER_GRUPO]);
const BONIFICADAS_POR_GRUPO = 2;
const BONO_SECTOR = 8;
const BONO_FRECUENCIA = 25;
const PUNTOS_DE_LA_MARCA = PUNTOS_MINIMOS + 5;
const BONO_AREA = 15;

export interface Candidata {
  esco: string;
  titulo: string;
  isco08: string;
  tituloIsco: string;
  descripcion: string;
  puntos: number;
}

function redondearPuntos(puntos: number): number {
  return Math.round(puntos * FACTOR_DE_UN_DECIMAL) / FACTOR_DE_UN_DECIMAL;
}

function candidata(datos: Datos, esco: string, puntos: number): Candidata {
  const ocupacion = datos.esco.ocupaciones[esco] as Datos['esco']['ocupaciones'][string];
  return {
    esco,
    titulo: ocupacion.titulo,
    isco08: ocupacion.isco08,
    tituloIsco: datos.clasificaciones.isco08_es[ocupacion.isco08] ?? ocupacion.isco08,
    descripcion: ocupacion.descripcion ?? '',
    puntos: redondearPuntos(puntos),
  };
}

function ordenar(a: Candidata, b: Candidata): number {
  return b.puntos - a.puntos || a.titulo.length - b.titulo.length;
}

function puntuarEn(catalogo: Indice, texto: string, partido: TextoPartido): PuntosDeUnIndice {
  const formas = consultasDe(catalogo, texto, partido);
  const posiciones = new Set(formas.flatMap((forma) => posicionesCandidatas(catalogo, forma)));
  const puntos = new Map<string, number>();
  for (const posicion of [...posiciones].sort((a, b) => a - b)) {
    const ocupacion = catalogo.ocupaciones[posicion] as OcupacionIndexada;
    const suyos = puntuarFormas(ocupacion, formas);
    if (suyos > 0) {
      puntos.set(ocupacion.esco, suyos);
    }
  }
  const comprension = Math.max(0, ...formas.map(parteConocida));
  return { puntos, correcciones: formas.flatMap((forma) => forma.correcciones), comprension };
}

function parteConocida(consulta: Consulta): number {
  const { oficio } = consulta;
  return oficio.length ? oficio.filter((palabra) => consulta.peso(palabra) > 0).length / oficio.length : 1;
}

interface PuntosDeUnIndice {
  puntos: Map<string, number>;
  correcciones: Correccion[];
  comprension: number;
}

const MINIMO_SIN_COMPRENSION = 0.5;

const ABREVIATURAS: readonly (readonly [RegExp, string])[] = [[/\bRR\.?\s*HH\b\.?/giu, 'recursos humanos']];

function sinAbreviaturas(texto: string): string {
  return ABREVIATURAS.reduce((resto, [abreviatura, entera]) => resto.replace(abreviatura, entera), texto);
}

const SIGLA_CON_PUNTOS = /(?<![\p{L}\p{N}.])\p{L}(?:\.\p{L})+\.?(?![\p{L}\p{N}])/gu;

function siglasSinPuntos(texto: string): string {
  return texto.replace(SIGLA_CON_PUNTOS, (sigla) => sigla.replaceAll('.', ''));
}

export function textoComoEnEsco(texto: string): string {
  return conFrasesDeDiccionario(sinAbreviaturas(siglasEnMayusculas(siglasSinPuntos(texto))));
}

const SIGLA_EN_MAYUSCULAS = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${SIGLAS_SOLO_EN_MAYUSCULAS.join('|')})(?![\\p{L}\\p{N}])`,
  'gu',
);

function siglasEnMayusculas(texto: string): string {
  const sola = SIGLAS_SOLO_EN_MAYUSCULAS.includes(texto.trim());
  if (SIGLAS_SOLO_EN_MAYUSCULAS.length === 0 || (!sola && texto === texto.toUpperCase())) {
    return texto;
  }
  return texto.replace(SIGLA_EN_MAYUSCULAS, (sigla) => marcaDeSigla(sigla));
}

export interface OpcionesDeBusqueda {
  idioma?: Idioma;
}

export interface BusquedaCompleta {
  candidatas: Candidata[];
  partido: TextoPartido;
  pistasDeSector: PistaDeSector[];
  necesitaPrecision?: string;
  correcciones: Correccion[];
  idiomasBuscados: Idioma[];
  area?: Area;
  sinComprension?: true;
}

function fusionar(resultados: readonly PuntosDeUnIndice[]): Map<string, number> {
  const fusion = new Map<string, number>();
  for (const { puntos, comprension } of resultados) {
    const factor = resultados.length > 1 ? MINIMO_SIN_COMPRENSION + (1 - MINIMO_SIN_COMPRENSION) * comprension : 1;
    for (const [esco, suyos] of puntos) {
      fusion.set(esco, Math.max(fusion.get(esco) ?? 0, suyos * factor));
    }
  }
  return fusion;
}

function sinTitulosRepetidos(candidatas: readonly Candidata[]): Candidata[] {
  const vistos = new Set<string>();
  return candidatas.filter((candidata) => {
    if (vistos.has(candidata.titulo)) {
      return false;
    }
    vistos.add(candidata.titulo);
    return true;
  });
}

function sinLasMarcas(partido: TextoPartido, marcas: readonly MarcaEncontrada[]): TextoPartido {
  const quitar = (parte: string) =>
    marcas
      .reduce((resto, { forma }) => ` ${resto} `.replaceAll(` ${forma} `, ' '), parte)
      .replace(/\s+/gu, ' ')
      .trim();
  return marcas.length ? { oficio: quitar(partido.oficio), lugar: quitar(partido.lugar) } : partido;
}

function sinRepetir(correcciones: readonly Correccion[]): Correccion[] {
  const vistas = new Map(correcciones.map((correccion) => [`${correccion.de}→${correccion.a}`, correccion]));
  return [...vistas.values()];
}

export function buscarConTodo(
  datos: Datos,
  textoEscrito: string,
  limite: number = LIMITE_BUSQUEDA,
  opciones: OpcionesDeBusqueda = {},
): BusquedaCompleta {
  const texto = textoComoEnEsco(textoEscrito);
  const entera = buscarSinArea(datos, texto, opciones);
  const area = areaDeLaBusqueda(
    datos,
    indiceDe(datos),
    sinPresentacion(entera.partido.oficio),
    entera.hayNombreIdentico,
  );
  if (area) {
    return terminar(entera, limite, area);
  }
  const conArea = areaYResto(datos, texto, opciones);
  return conArea ? terminar(conArea.resto, limite, conArea.area) : terminar(entera, limite);
}

interface BusquedaSinRecortar extends Omit<BusquedaCompleta, 'area' | 'sinComprension'> {
  hayNombreIdentico: boolean;
}

function terminar(busqueda: BusquedaSinRecortar, limite: number, area?: Area): BusquedaCompleta {
  const { hayNombreIdentico: _identico, candidatas, ...resto } = busqueda;
  const finales = sinTitulosRepetidos([...candidatas].sort(ordenar)).slice(0, limite);
  return {
    ...(area ? { area } : {}),
    ...(finales.length ? {} : { sinComprension: true as const }),
    ...resto,
    candidatas: finales,
  };
}

const ENTRE_FRASES = /[.;:\n]+/u;

function areaYResto(
  datos: Datos,
  texto: string,
  opciones: OpcionesDeBusqueda,
): { area: Area; resto: BusquedaSinRecortar } | undefined {
  const frases = texto.split(ENTRE_FRASES).filter((frase) => palabrasDe(frase).length);
  if (frases.length < 2) {
    return undefined;
  }
  for (const [i, frase] of frases.entries()) {
    const sola = buscarSinArea(datos, frase, opciones);
    const area = areaDeLaBusqueda(datos, indiceDe(datos), sinPresentacion(sola.partido.oficio), sola.hayNombreIdentico);
    if (!area) {
      continue;
    }
    const resto = buscarSinArea(datos, frases.filter((_, j) => j !== i).join('. '), opciones);
    if (!resto.candidatas.length) {
      return undefined;
    }
    const delArea = new Set(area.ocupaciones.map(({ esco }) => esco));
    const candidatas = resto.candidatas.map((encontrada) =>
      delArea.has(encontrada.esco)
        ? { ...encontrada, puntos: redondearPuntos(encontrada.puntos + BONO_AREA) }
        : encontrada,
    );
    return { area, resto: { ...resto, candidatas, pistasDeSector: [...sola.pistasDeSector, ...resto.pistasDeSector] } };
  }
  return undefined;
}

function buscarSinArea(datos: Datos, texto: string, { idioma = 'es' }: OpcionesDeBusqueda): BusquedaSinRecortar {
  const marcas = marcasDelTexto(texto);
  const partido = sinLasMarcas(partirOficioYLugar(texto), marcas);
  const pistas = [
    ...pistasDeSector(partido),
    ...marcas.map((marca) => pistaDeLaMarca(marca, (esco) => datos.esco.ocupaciones[esco]?.isco08)),
  ];
  const necesitaPrecision = precisionQueFalta(partido.oficio);
  const enCastellano = puntuarEn(indiceDe(datos), texto, partido);
  const resultados = [enCastellano];
  const idiomasBuscados: Idioma[] = ['es'];
  const reserva = reservaCatalana(datos);
  if (reserva && (idioma === 'ca' || escritoEnCatalan(reserva, texto))) {
    resultados.push(puntuarEn(reserva.indice, texto, partido));
    idiomasBuscados.push('ca');
  }
  const candidatas: Candidata[] = [];
  const frecuencia = frecuenciaDeLosGrupos(datos);
  const fusion = fusionar(resultados);
  for (const [esco, puntos] of fusion) {
    if (puntos < PUNTOS_MINIMOS) {
      continue;
    }
    const { isco08 } = datos.esco.ocupaciones[esco] as Datos['esco']['ocupaciones'][string];
    const bonos = (delSector(isco08, pistas) ? BONO_SECTOR : 0) + BONO_FRECUENCIA * (frecuencia.get(isco08) ?? 0);
    candidatas.push(candidata(datos, esco, puntos + bonos));
  }
  const encontradas = new Set(candidatas.map(({ esco }) => esco));
  for (const esco of marcas.flatMap((marca) => marca.actividad.ocupaciones)) {
    if (!encontradas.has(esco) && datos.esco.ocupaciones[esco]) {
      candidatas.push(candidata(datos, esco, PUNTOS_DE_LA_MARCA));
      encontradas.add(esco);
    }
  }
  return {
    candidatas,
    hayNombreIdentico: [...fusion.values()].some((puntos) => puntos >= PUNTOS_FRASE_EXACTA),
    partido,
    pistasDeSector: pistas,
    ...(necesitaPrecision ? { necesitaPrecision } : {}),
    correcciones: sinRepetir(resultados.flatMap((resultado) => resultado.correcciones)),
    idiomasBuscados,
  };
}

function sumarBusquedas(datos: Datos, terminos: string[]): Map<string, Candidata> {
  const suma = new Map<string, Candidata>();
  for (const termino of terminos) {
    for (const encontrada of buscarOcupaciones(datos, termino, LIMITE_BUSQUEDA)) {
      const previa = suma.get(encontrada.esco);
      const puntos = previa ? redondearPuntos(previa.puntos + encontrada.puntos) : encontrada.puntos;
      suma.set(encontrada.esco, previa ? { ...previa, puntos } : encontrada);
    }
  }
  return suma;
}

function mejoresDelGrupo(
  datos: Datos,
  grupo: string,
  busquedas: Consulta[][],
): { ocupacion: OcupacionIndexada; puntos: number }[] {
  const { ocupaciones, porGrupo } = indiceDe(datos);
  const largoDelTitulo = (esco: string) =>
    (datos.esco.ocupaciones[esco] as Datos['esco']['ocupaciones'][string]).titulo.length;
  return (porGrupo.get(grupo) ?? [])
    .map((posicion) => ocupaciones[posicion] as OcupacionIndexada)
    .map((ocupacion) => ({
      ocupacion,
      puntos: busquedas.reduce((suma, formas) => suma + puntuarFormas(ocupacion, formas), 0),
    }))
    .sort((a, b) => b.puntos - a.puntos || largoDelTitulo(a.ocupacion.esco) - largoDelTitulo(b.ocupacion.esco))
    .slice(0, BONIFICADAS_POR_GRUPO);
}

function bonificarGrupos(datos: Datos, suma: Map<string, Candidata>, terminos: string[], grupos: string[]): void {
  const catalogo = indiceDe(datos);
  const busquedas = terminos.map((termino) => consultasDe(catalogo, termino)).filter((formas) => formas.length);
  const validos = [...new Set(grupos)].filter((grupo) => catalogo.porGrupo.has(grupo)).slice(0, BONO_GRUPO.length);
  for (const [orden, grupo] of validos.entries()) {
    for (const { ocupacion, puntos } of mejoresDelGrupo(datos, grupo, busquedas)) {
      const previa = suma.get(ocupacion.esco);
      suma.set(
        ocupacion.esco,
        candidata(datos, ocupacion.esco, (previa?.puntos ?? puntos) + (BONO_GRUPO[orden] as number)),
      );
    }
  }
}

function palabrasDeOficio(datos: Datos, texto: string): string[] {
  return [...new Set(palabrasDe(texto))].filter(
    (palabra) => (buscarOcupaciones(datos, palabra, 1)[0]?.puntos ?? 0) >= PUNTOS_FRASE_EXACTA,
  );
}

function conAlgunOficio(datos: Datos, oficios: string[]): Set<string> {
  const formas = new Set(oficios.map(formaComun));
  const indices = [indiceDe(datos), reservaCatalana(datos)?.indice].filter((indice) => indice !== undefined);
  return new Set(
    indices.flatMap((indice) =>
      indice.ocupaciones
        .filter((ocupacion) => ocupacion.nombres.some((nombre) => nombre.some((palabra) => formas.has(palabra))))
        .map((ocupacion) => ocupacion.esco),
    ),
  );
}

export function prepararBuscador(datos: Datos): void {
  indiceDe(datos);
  reservaCatalana(datos);
}

export function buscarOcupaciones(
  datos: Datos,
  texto: string,
  limite: number = LIMITE_BUSQUEDA,
  opciones: OpcionesDeBusqueda = {},
): Candidata[] {
  return buscarConTodo(datos, texto, limite, opciones).candidatas;
}

function buscarVarias(
  datos: Datos,
  terminos: string[],
  limite: number = LIMITE_VARIAS,
  grupos: string[] = [],
): Candidata[] {
  const suma = sumarBusquedas(datos, terminos);
  bonificarGrupos(datos, suma, terminos, grupos);
  return [...suma.values()].sort(ordenar).slice(0, limite);
}

export function buscarEnElRelato(
  datos: Datos,
  texto: string,
  limite: number = LIMITE_BUSQUEDA,
  opciones: OpcionesDeBusqueda = {},
): Candidata[] {
  const enElTexto = buscarOcupaciones(datos, texto, limite, opciones);
  if (enElTexto.length) {
    return enElTexto;
  }
  const oficios = palabrasDeOficio(datos, texto);
  if (!oficios.length) {
    return [];
  }
  const delOficio = conAlgunOficio(datos, oficios);
  return buscarVarias(datos, oficios, limite).filter((candidata) => delOficio.has(candidata.esco));
}
