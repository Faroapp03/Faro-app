import { type AccesoSesionPanel, leerEstadoSesionPanel, type SesionPanelInactiva } from './sesion.ts';
import { esCorreoVerificado } from './sesion-unica.ts';

export const MAX_ADMINISTRADORES = 50;
export const MAX_ADMINISTRADORES_INICIALES = 10;
const BYTES_POR_ADMINISTRADOR = 1800;
const BYTES_ENVOLTORIO = 512;
export const MAX_RESPUESTA_ADMINISTRADORES = MAX_ADMINISTRADORES * BYTES_POR_ADMINISTRADOR + BYTES_ENVOLTORIO;
export const ESTADOS_ADMINISTRADOR = ['pendiente', 'activo', 'retirada-pendiente'] as const;
export type EstadoAdministrador = (typeof ESTADOS_ADMINISTRADOR)[number];

export interface Administrador {
  readonly correo: string;
  readonly estado: EstadoAdministrador;
  readonly anadidoPor: string | null;
  readonly anadidoEn: number;
  readonly ultimaEntrada: number | null;
  readonly segundoFactor: boolean | null;
}
export interface EntradaAdministrador {
  readonly correo: string | null;
  readonly segundoFactor: boolean;
}
export type DecisionAutorizacion = 'autorizado' | 'sin-lista' | 'denegado';

export type SincronizacionAccess = 'correcta' | 'fallida' | 'sin-configurar';
export type CambioAdministradores =
  | {
      readonly operacion: 'anadir';
      readonly autor: string;
      readonly correo: string;
      readonly access: Exclude<SincronizacionAccess, 'fallida'>;
    }
  | {
      readonly operacion: 'retirar';
      readonly autor: string;
      readonly correo: string;
      readonly esperarAccess: boolean;
    }
  | {
      readonly operacion: 'confirmar-retirada';
      readonly autor: string;
      readonly correo: string;
      readonly access: Exclude<SincronizacionAccess, 'sin-configurar'>;
    }
  | { readonly operacion: 'anotar-fallo-alta'; readonly autor: string; readonly correo: string };
export type MotivoRechazoCambio =
  | 'correo_no_valido'
  | 'administrador_duplicado'
  | 'lista_llena'
  | 'alta_propia_primero'
  | 'administrador_no_encontrado'
  | 'ultimo_activo';
export type ResultadoCambioAdministradores =
  | { readonly estado: 'activa'; readonly administradores: readonly Administrador[] }
  | { readonly estado: 'rechazado'; readonly motivo: MotivoRechazoCambio };

export interface AlmacenAdministradores {
  autorizarAdministrador(entrada: EntradaAdministrador, siembra: readonly string[]): Promise<DecisionAutorizacion>;
  leerAdministradores(): Promise<readonly Administrador[]>;
  cambiarAdministradores(
    acceso: AccesoSesionPanel,
    cambio: CambioAdministradores,
  ): Promise<ResultadoCambioAdministradores | SesionPanelInactiva>;
}

export class DatosAdministradoresNoValidos extends Error {
  override readonly name = 'DatosAdministradoresNoValidos';
  constructor() {
    super('Datos de administradores no válidos');
  }
}
function exigir(condicion: boolean): asserts condicion {
  if (!condicion) {
    throw new DatosAdministradoresNoValidos();
  }
}
export function correoDeAdministrador(valor: unknown): string | null {
  if (typeof valor !== 'string') {
    return null;
  }
  const correo = valor.trim().toLowerCase();
  return esCorreoVerificado(correo) ? correo : null;
}
function instante(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= 0;
}
function leerAdministrador(entrada: unknown): Administrador {
  exigir(entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada));
  exigir(Object.getPrototypeOf(entrada) === Object.prototype);
  const copia = { ...(entrada as Record<string, unknown>) };
  exigir(Object.keys(copia).sort().join(',') === 'anadidoEn,anadidoPor,correo,estado,segundoFactor,ultimaEntrada');
  exigir(correoDeAdministrador(copia.correo) === copia.correo);
  exigir(ESTADOS_ADMINISTRADOR.includes(copia.estado as EstadoAdministrador));
  exigir(copia.anadidoPor === null || correoDeAdministrador(copia.anadidoPor) === copia.anadidoPor);
  exigir(instante(copia.anadidoEn) && (copia.ultimaEntrada === null || instante(copia.ultimaEntrada)));
  exigir(copia.segundoFactor === null || typeof copia.segundoFactor === 'boolean');
  return {
    correo: copia.correo as string,
    estado: copia.estado as EstadoAdministrador,
    anadidoPor: copia.anadidoPor as string | null,
    anadidoEn: copia.anadidoEn,
    ultimaEntrada: copia.ultimaEntrada,
    segundoFactor: copia.segundoFactor,
  };
}
export const RUTAS_ADMINISTRADORES_DURABLE = Object.freeze({
  autorizar: '/panel/administradores/autorizar',
  leer: '/panel/administradores/leer',
  cambiar: '/panel/administradores/cambiar',
});
export function leerEntradaAdministrador(valor: unknown): EntradaAdministrador {
  if (
    valor === null ||
    typeof valor !== 'object' ||
    Object.keys(valor).sort().join(',') !== 'correo,segundoFactor' ||
    typeof (valor as Record<string, unknown>).segundoFactor !== 'boolean'
  ) {
    throw new DatosAdministradoresNoValidos();
  }
  const copia = valor as Record<string, unknown>;
  const correo = copia.correo === null ? null : correoDeAdministrador(copia.correo);
  if (correo !== copia.correo) {
    throw new DatosAdministradoresNoValidos();
  }
  return { correo, segundoFactor: copia.segundoFactor as boolean };
}
export function leerSiembraAdministradores(valor: unknown): readonly string[] {
  if (!Array.isArray(valor) || valor.length > MAX_ADMINISTRADORES_INICIALES) {
    throw new DatosAdministradoresNoValidos();
  }
  return valor.map((correo) => {
    if (correoDeAdministrador(correo) !== correo) {
      throw new DatosAdministradoresNoValidos();
    }
    return correo as string;
  });
}
export function leerListaAdministradores(entrada: unknown): readonly Administrador[] {
  exigir(Array.isArray(entrada) && entrada.length <= MAX_ADMINISTRADORES);
  const lista = entrada.map(leerAdministrador);
  exigir(new Set(lista.map((fila) => fila.correo)).size === lista.length);
  return lista;
}
export function leerDecisionAutorizacion(entrada: unknown): DecisionAutorizacion {
  exigir(entrada === 'autorizado' || entrada === 'sin-lista' || entrada === 'denegado');
  return entrada;
}
const MOTIVOS: readonly MotivoRechazoCambio[] = [
  'correo_no_valido',
  'administrador_duplicado',
  'lista_llena',
  'alta_propia_primero',
  'administrador_no_encontrado',
  'ultimo_activo',
];
export function leerResultadoCambioAdministradores(
  entrada: unknown,
): ResultadoCambioAdministradores | SesionPanelInactiva {
  exigir(entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada));
  const copia = entrada as Record<string, unknown>;
  if (copia.estado !== 'activa' && copia.estado !== 'rechazado') {
    const sesion = leerEstadoSesionPanel(copia);
    exigir(sesion.estado !== 'activa');
    return sesion;
  }
  if (copia.estado === 'rechazado') {
    exigir(Object.keys(copia).sort().join(',') === 'estado,motivo');
    exigir(MOTIVOS.includes(copia.motivo as MotivoRechazoCambio));
    return { estado: 'rechazado', motivo: copia.motivo as MotivoRechazoCambio };
  }
  exigir(copia.estado === 'activa' && Object.keys(copia).sort().join(',') === 'administradores,estado');
  return { estado: 'activa', administradores: leerListaAdministradores(copia.administradores) };
}
export function leerCambioAdministradores(entrada: unknown): CambioAdministradores {
  exigir(entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada));
  const copia = entrada as Record<string, unknown>;
  const autor = correoDeAdministrador(copia.autor);
  const correo = correoDeAdministrador(copia.correo);
  exigir(autor !== null && autor === copia.autor && correo !== null && correo === copia.correo);
  const claves = Object.keys(copia).sort().join(',');
  if (copia.operacion === 'anotar-fallo-alta') {
    exigir(claves === 'autor,correo,operacion');
    return { operacion: copia.operacion, autor, correo };
  }
  if (copia.operacion === 'anadir') {
    exigir(claves === 'access,autor,correo,operacion');
    exigir(copia.access === 'correcta' || copia.access === 'sin-configurar');
    return { operacion: 'anadir', autor, correo, access: copia.access };
  }
  if (copia.operacion === 'retirar') {
    exigir(claves === 'autor,correo,esperarAccess,operacion' && typeof copia.esperarAccess === 'boolean');
    return { operacion: 'retirar', autor, correo, esperarAccess: copia.esperarAccess };
  }
  exigir(copia.operacion === 'confirmar-retirada' && claves === 'access,autor,correo,operacion');
  exigir(copia.access === 'correcta' || copia.access === 'fallida');
  return { operacion: 'confirmar-retirada', autor, correo, access: copia.access };
}

export function vigentes(lista: readonly Administrador[]): readonly Administrador[] {
  return lista.filter((fila) => fila.estado !== 'retirada-pendiente');
}
export function rechazoDeAlta(
  lista: readonly Administrador[],
  autor: string,
  entrada: string,
): MotivoRechazoCambio | null {
  const correo = correoDeAdministrador(entrada);
  if (correo === null) {
    return 'correo_no_valido';
  }
  if (lista.some((fila) => fila.correo === correo)) {
    return 'administrador_duplicado';
  }
  if (lista.length >= MAX_ADMINISTRADORES) {
    return 'lista_llena';
  }
  return lista.length === 0 && correo !== autor ? 'alta_propia_primero' : null;
}
export function rechazoDeRetirada(lista: readonly Administrador[], entrada: string): MotivoRechazoCambio | null {
  const correo = correoDeAdministrador(entrada);
  const fila = lista.find((candidata) => candidata.correo === correo);
  if (correo === null || fila === undefined || fila.estado === 'retirada-pendiente') {
    return 'administrador_no_encontrado';
  }
  const otrosActivos = lista.filter((candidata) => candidata.estado === 'activo' && candidata.correo !== correo);
  return otrosActivos.length === 0 ? 'ultimo_activo' : null;
}
