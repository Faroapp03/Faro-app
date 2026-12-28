import type { AccesoSesionPanel, SesionPanelActiva, SesionPanelInactiva } from '../administracion/sesion.ts';
import type { CambioAbierta, EnvioAbierto, ResultadoAbiertaSesion } from './contrato-abierta.ts';
import type { LoteNuevo } from './contrato-lotes.ts';
import {
  CUESTIONARIO,
  condicionDe,
  type EscalaPregunta,
  esPuntoDeEscala,
  type MetaPregunta,
  PREGUNTAS,
  resumenDe,
  TIPOS_DE_CODIGO,
  type TipoDeCodigo,
} from './cuestionario.ts';

export const MAX_CODIGOS_POR_LOTE = 200;
export const MIN_CODIGOS_POR_LOTE = 3;
export const MAX_LOTES = 50;
export const MAX_RONDAS = 20;
export const NOMBRE_PRIMERA_RONDA = 'Piloto Citilab';
const VERSION_RESULTADOS = 3;
const DIA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const ID_LOTE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const HUELLA = /^[0-9a-f]{64}$/;
export const MAX_NOMBRE_LOTE = 60;
const NO_LLANO = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]/u;
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

export interface Celda {
  readonly pregunta: string;
  readonly valor: string;
}
export interface RespuestaRecibida {
  readonly huella: string;
  readonly tipo: TipoDeCodigo;
  readonly celdas: readonly Celda[];
}
export interface LoteEncuesta {
  readonly id: string;
  readonly numero: number;
  readonly tipo: TipoDeCodigo;
  readonly nombre: string | null;
  readonly emitidos: number;
  readonly consumidos: number;
  readonly sinUsar: number;
}
export interface TotalesTipo {
  readonly emitidos: number;
  readonly consumidos: number;
  readonly sinUsar: number;
}
export interface RecuentoPregunta {
  readonly denominador: number;
  readonly valores: Readonly<Record<string, number>>;
  readonly escala: EscalaPregunta | null;
  readonly meta: MetaPregunta | null;
}
export interface RecuentosTipo {
  readonly respuestas: number;
  readonly preguntas: Readonly<Record<string, RecuentoPregunta>>;
}
export interface RondaEncuesta {
  readonly numero: number;
  readonly nombre: string;
  readonly inicio: string | null;
  readonly cierre: string | null;
  readonly abierta: boolean;
  readonly invitaciones: number;
  readonly respuestas: number;
}
export interface ResultadosEncuesta {
  readonly version: 3;
  readonly ronda: RondaEncuesta;
  readonly rondas: readonly RondaEncuesta[];
  readonly cuestionario: typeof CUESTIONARIO;
  readonly abierta: boolean;
  readonly lotes: readonly LoteEncuesta[];
  readonly totales: Readonly<Record<TipoDeCodigo, TotalesTipo>>;
  readonly recuentos: Readonly<Record<TipoDeCodigo, RecuentosTipo>> | null;
}
export type CuestionarioAnterior = { readonly estado: 'cuestionario_anterior'; readonly sesion: SesionPanelActiva };
export type ResultadoEncuestaSesion =
  | { readonly estado: 'activa'; readonly sesion: SesionPanelActiva; readonly encuesta: ResultadosEncuesta }
  | CuestionarioAnterior
  | SesionPanelInactiva;
export type ResultadoAbrirRonda =
  | { readonly estado: 'activa'; readonly sesion: SesionPanelActiva; readonly encuesta: ResultadosEncuesta }
  | { readonly estado: 'ronda_abierta' | 'lleno'; readonly sesion: SesionPanelActiva }
  | CuestionarioAnterior
  | SesionPanelInactiva;
export type ResultadoCrearLote =
  | { readonly estado: 'creado'; readonly sesion: SesionPanelActiva; readonly lote: LoteEncuesta }
  | { readonly estado: 'encuesta_cerrada' | 'lleno'; readonly sesion: SesionPanelActiva }
  | CuestionarioAnterior
  | SesionPanelInactiva;

export interface AlmacenEncuestaPanel {
  crearLoteDeSesion(acceso: AccesoSesionPanel, lote: LoteNuevo): Promise<ResultadoCrearLote>;
  abrirRondaDeSesion(acceso: AccesoSesionPanel, nombre: string, dia: string): Promise<ResultadoAbrirRonda>;
  cerrarEncuestaDeSesion(acceso: AccesoSesionPanel, dia: string): Promise<ResultadoEncuestaSesion>;
  leerResultadosDeSesion(acceso: AccesoSesionPanel, ronda: number | null): Promise<ResultadoEncuestaSesion>;
  leerAbiertaDeSesion(acceso: AccesoSesionPanel): Promise<ResultadoAbiertaSesion>;
  cambiarAbiertaDeSesion(acceso: AccesoSesionPanel, cambio: CambioAbierta): Promise<ResultadoAbiertaSesion>;
}
export interface AlmacenEncuesta extends AlmacenEncuestaPanel {
  responder(respuesta: RespuestaRecibida): Promise<boolean>;
  responderAbierta(celdas: readonly Celda[]): Promise<EnvioAbierto>;
  abiertaDisponible(): Promise<boolean>;
}

export class EncuestaInvalida extends Error {
  override readonly name = 'EncuestaInvalida';
  constructor() {
    super('Mensaje de encuesta no válido');
  }
}
export function exigirContrato(condicion: boolean): asserts condicion {
  if (!condicion) {
    throw new EncuestaInvalida();
  }
}
export function objetoCerrado(entrada: unknown, claves: readonly string[]): Record<string, unknown> {
  exigirContrato(entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada));
  const prototipo: unknown = Object.getPrototypeOf(entrada);
  exigirContrato(
    (prototipo === Object.prototype || prototipo === null) && Object.getOwnPropertySymbols(entrada).length === 0,
  );
  const propias = Object.getOwnPropertyNames(entrada);
  exigirContrato(propias.length === claves.length && claves.every((clave) => propias.includes(clave)));
  const copia: Record<string, unknown> = {};
  for (const clave of claves) {
    const descriptor = Object.getOwnPropertyDescriptor(entrada, clave);
    exigirContrato(descriptor !== undefined && 'value' in descriptor && descriptor.enumerable === true);
    copia[clave] = descriptor.value;
  }
  return copia;
}
export function entero(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= 0;
}
export function leerTipo(valor: unknown): TipoDeCodigo {
  exigirContrato(valor === 'participante' || valor === 'profesional');
  return valor;
}
export function leerNombreLote(valor: unknown): string | null {
  if (valor === null) {
    return null;
  }
  exigirContrato(typeof valor === 'string' && valor.isWellFormed() && valor === valor.trim());
  exigirContrato(!NO_LLANO.test(valor) && VISIBLE.test(valor));
  const caracteres = [...valor].length;
  exigirContrato(caracteres >= 1 && caracteres <= MAX_NOMBRE_LOTE);
  return valor;
}
export function leerNombreRonda(valor: unknown): string {
  const nombre = leerNombreLote(valor);
  exigirContrato(nombre !== null);
  return nombre;
}
export function leerDia(valor: unknown): string {
  exigirContrato(typeof valor === 'string' && DIA.test(valor));
  const [anio, mes, dia] = valor.split('-').map(Number) as [number, number, number];
  exigirContrato(Date.UTC(anio, mes - 1, dia) <= Date.UTC(anio, mes, 0));
  return valor;
}
export function leerNumeroRonda(valor: unknown): number | null {
  exigirContrato(valor === null || (entero(valor) && valor >= 1));
  return valor;
}
function valorDe(valores: readonly string[], recibido: unknown): string {
  const comoNumero = typeof recibido === 'number' && Number.isSafeInteger(recibido);
  const texto = comoNumero ? String(recibido) : recibido;
  exigirContrato(typeof texto === 'string' && valores.includes(texto) && esPuntoDeEscala(texto) === comoNumero);
  return texto;
}
export function leerRespuestas(tipo: TipoDeCodigo, entrada: unknown): readonly Celda[] {
  const preguntas: Readonly<Record<string, readonly string[]>> = PREGUNTAS[tipo];
  exigirContrato(entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada));
  const elegidos = new Map<string, string>();
  for (const [pregunta, admitidos] of Object.entries(preguntas)) {
    const condicion = condicionDe(tipo, pregunta);
    const anterior = condicion === null ? undefined : elegidos.get(condicion.pregunta);
    if (condicion !== null && (anterior === undefined || !condicion.valores.includes(anterior))) {
      continue;
    }
    const descriptor = Object.getOwnPropertyDescriptor(entrada, pregunta);
    exigirContrato(descriptor !== undefined && 'value' in descriptor);
    elegidos.set(pregunta, valorDe(admitidos, descriptor.value));
  }
  objetoCerrado(entrada, [...elegidos.keys()]);
  return [...elegidos].map(([pregunta, valor]) => ({ pregunta, valor }));
}
export function leerRespuestaRecibida(entrada: unknown): RespuestaRecibida {
  const o = objetoCerrado(entrada, ['huella', 'tipo', 'celdas']);
  exigirContrato(typeof o.huella === 'string' && HUELLA.test(o.huella));
  const tipo = leerTipo(o.tipo);
  return { huella: o.huella, tipo, celdas: leerCeldas(tipo, o.celdas) };
}
export function leerCeldas(tipo: TipoDeCodigo, entrada: unknown): readonly Celda[] {
  exigirContrato(Array.isArray(entrada));
  const respuestas: Record<string, unknown> = Object.create(null);
  const definidas: Readonly<Record<string, readonly string[]>> = PREGUNTAS[tipo];
  for (const dato of entrada) {
    const celda = objetoCerrado(dato, ['pregunta', 'valor']);
    exigirContrato(typeof celda.pregunta === 'string' && typeof celda.valor === 'string');
    exigirContrato(Object.hasOwn(definidas, celda.pregunta) && !Object.hasOwn(respuestas, celda.pregunta));
    respuestas[celda.pregunta] = esPuntoDeEscala(celda.valor) ? Number(celda.valor) : celda.valor;
  }
  return leerRespuestas(tipo, respuestas);
}

export function leerLote(entrada: unknown): LoteEncuesta {
  const o = objetoCerrado(entrada, ['id', 'numero', 'tipo', 'nombre', 'emitidos', 'consumidos', 'sinUsar']);
  exigirContrato(typeof o.id === 'string' && ID_LOTE.test(o.id) && entero(o.numero) && o.numero >= 1);
  exigirContrato(entero(o.emitidos) && entero(o.consumidos) && entero(o.sinUsar));
  exigirContrato(o.consumidos + o.sinUsar === o.emitidos);
  return {
    id: o.id,
    numero: o.numero,
    tipo: leerTipo(o.tipo),
    nombre: leerNombreLote(o.nombre),
    emitidos: o.emitidos,
    consumidos: o.consumidos,
    sinUsar: o.sinUsar,
  };
}
function leerTotales(entrada: unknown): TotalesTipo {
  const o = objetoCerrado(entrada, ['emitidos', 'consumidos', 'sinUsar']);
  exigirContrato(
    entero(o.emitidos) && entero(o.consumidos) && entero(o.sinUsar) && o.consumidos + o.sinUsar === o.emitidos,
  );
  return { emitidos: o.emitidos, consumidos: o.consumidos, sinUsar: o.sinUsar };
}
function exigirIgual(recibido: unknown, esperado: EscalaPregunta | MetaPregunta | null): void {
  if (esperado === null) {
    exigirContrato(recibido === null);
    return;
  }
  const campos = Object.entries(esperado);
  const o = objetoCerrado(
    recibido,
    campos.map(([clave]) => clave),
  );
  exigirContrato(campos.every(([clave, valor]) => o[clave] === valor));
}
function leerRecuentoPregunta(
  tipo: TipoDeCodigo,
  pregunta: string,
  entrada: unknown,
  piloto: boolean,
): RecuentoPregunta {
  const admitidos: readonly string[] = (PREGUNTAS[tipo] as Readonly<Record<string, readonly string[]>>)[pregunta] ?? [];
  const r = objetoCerrado(entrada, ['denominador', 'valores', 'escala', 'meta']);
  const v = objetoCerrado(r.valores, admitidos);
  exigirContrato(entero(r.denominador));
  const valores: Record<string, number> = {};
  let suma = 0;
  for (const valor of admitidos) {
    const n = v[valor];
    exigirContrato(entero(n));
    valores[valor] = n;
    suma += n;
  }
  exigirContrato(suma === r.denominador);
  const { escala, meta } = resumenDe(tipo, pregunta, valores);
  exigirIgual(r.escala, escala);
  exigirIgual(r.meta, piloto ? meta : null);
  return { denominador: r.denominador, valores, escala, meta: piloto ? meta : null };
}
export function leerRecuentosTipo(tipo: TipoDeCodigo, entrada: unknown, piloto = true): RecuentosTipo {
  const o = objetoCerrado(entrada, ['respuestas', 'preguntas']);
  exigirContrato(entero(o.respuestas));
  const nombres = Object.keys(PREGUNTAS[tipo]);
  const p = objetoCerrado(o.preguntas, nombres);
  const preguntas: Record<string, RecuentoPregunta> = {};
  for (const pregunta of nombres) {
    preguntas[pregunta] = leerRecuentoPregunta(tipo, pregunta, p[pregunta], piloto);
  }
  return { respuestas: o.respuestas, preguntas };
}
function leerRonda(entrada: unknown): RondaEncuesta {
  const o = objetoCerrado(entrada, ['numero', 'nombre', 'inicio', 'cierre', 'abierta', 'invitaciones', 'respuestas']);
  exigirContrato(entero(o.numero) && o.numero >= 1 && typeof o.abierta === 'boolean');
  exigirContrato(entero(o.invitaciones) && entero(o.respuestas) && o.respuestas <= o.invitaciones);
  const inicio = o.inicio === null ? null : leerDia(o.inicio);
  const cierre = o.cierre === null ? null : leerDia(o.cierre);
  exigirContrato(!o.abierta || cierre === null);
  exigirContrato(inicio === null || cierre === null || inicio <= cierre);
  const nombre = leerNombreRonda(o.nombre);
  return {
    numero: o.numero,
    nombre,
    inicio,
    cierre,
    abierta: o.abierta,
    invitaciones: o.invitaciones,
    respuestas: o.respuestas,
  };
}
function leerRondas(entrada: unknown): RondaEncuesta[] {
  exigirContrato(Array.isArray(entrada) && entrada.length >= 1 && entrada.length <= MAX_RONDAS);
  const rondas = entrada.map(leerRonda);
  exigirContrato(rondas.every((r, i) => i === 0 || (rondas[i - 1] as RondaEncuesta).numero < r.numero));
  exigirContrato(rondas.every((r, i) => !r.abierta || i === rondas.length - 1));
  return rondas;
}
export function leerResultadosEncuesta(entrada: unknown): ResultadosEncuesta {
  const o = objetoCerrado(entrada, [
    'version',
    'ronda',
    'rondas',
    'cuestionario',
    'abierta',
    'lotes',
    'totales',
    'recuentos',
  ]);
  exigirContrato(o.version === VERSION_RESULTADOS && o.cuestionario === CUESTIONARIO && typeof o.abierta === 'boolean');
  const ronda = leerRonda(o.ronda);
  const rondas = leerRondas(o.rondas);
  exigirContrato(rondas.some((r) => JSON.stringify(r) === JSON.stringify(ronda)) && ronda.abierta === o.abierta);
  exigirContrato(Array.isArray(o.lotes) && o.lotes.length <= MAX_LOTES);
  const lotes = o.lotes.map(leerLote);
  exigirContrato(new Set(lotes.map((l) => l.id)).size === lotes.length);
  const t = objetoCerrado(o.totales, TIPOS_DE_CODIGO);
  const totales = { participante: leerTotales(t.participante), profesional: leerTotales(t.profesional) };
  let recuentos: ResultadosEncuesta['recuentos'] = null;
  if (o.recuentos !== null) {
    exigirContrato(!o.abierta);
    const r = objetoCerrado(o.recuentos, TIPOS_DE_CODIGO);
    recuentos = {
      participante: leerRecuentosTipo('participante', r.participante),
      profesional: leerRecuentosTipo('profesional', r.profesional),
    };
  } else {
    exigirContrato(o.abierta);
  }
  const total = (campo: 'emitidos' | 'consumidos') => totales.participante[campo] + totales.profesional[campo];
  exigirContrato(total('emitidos') === ronda.invitaciones && total('consumidos') === ronda.respuestas);
  return {
    version: VERSION_RESULTADOS,
    ronda,
    rondas,
    cuestionario: CUESTIONARIO,
    abierta: o.abierta,
    lotes,
    totales,
    recuentos,
  };
}
