import { type AccesoSesionPanel, leerEstadoSesionPanel, type SesionPanelActiva } from './sesion.ts';

export const RETENCION_REGISTRO_PANEL_MS = 7_776_000_000;
export const FILAS_LECTURA_REGISTRO_PANEL = 100;
export const RUTA_REGISTRO_PANEL_DURABLE = '/panel/registro';
const ALFABETO_ID = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LARGO_ID = 8;
const ID_ENTRADA = /^E-[0-9A-HJKMNP-TV-Z]{8}$/;
const ID_SESION = /^S-[0-9A-HJKMNP-TV-Z]{8}$/;
const HUELLA = /^[0-9a-f]{64}$/;
const CORREO_MAX_BYTES = 254;
const PARTE_LOCAL = String.raw`[\x21\x23-\x3F\x41-\x5B\x5D-\x7E]+`;
const ETIQUETA_DOMINIO = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?';
const CORREO = new RegExp(String.raw`^${PARTE_LOCAL}@${ETIQUETA_DOMINIO}(?:\.${ETIQUETA_DOMINIO})*$`);
const CODIFICADOR = new TextEncoder();

export const TIPOS_REGISTRO_PANEL = [
  'entrada',
  'sesion-abierta',
  'sesion-cerrada',
  'sesion-caducada',
  'sesion-retomada',
  'apertura-rechazada',
  'administrador-anadido',
  'administrador-retirado',
  'cloudflare-actualizado',
  'cloudflare-fallido',
] as const;
export type TipoRegistroPanel = (typeof TIPOS_REGISTRO_PANEL)[number];
export type MotivoCaducidad = 'inactividad' | 'duracion';
export const TIPOS_CON_TOPE_REGISTRO_PANEL: readonly TipoRegistroPanel[] = ['entrada', 'apertura-rechazada'];
export const MAX_FILAS_CON_TOPE_REGISTRO_PANEL = 2000;

export interface IdentidadPanel {
  readonly huellaPrincipal: string;
  readonly correo: string;
  readonly huellaEntrada: string;
}
export interface OcupacionPanel {
  readonly correo: string | null;
  readonly desde: number;
  readonly cierrePorInactividadEn: number;
  readonly limiteEn: number;
  readonly idSesion: string | null;
  readonly idEntrada: string | null;
  readonly propia: boolean;
}
export interface BienvenidaPanel {
  readonly correo: string;
  readonly idEntrada: string;
  readonly entradaEn: number;
  readonly ocupacion: OcupacionPanel | null;
}
export type ResultadoAperturaUnica =
  | {
      readonly estado: 'abierta';
      readonly idSesion: string;
      readonly idEntrada: string;
      readonly sesion: SesionPanelActiva;
    }
  | { readonly estado: 'ocupada'; readonly ocupacion: OcupacionPanel };
export interface FilaRegistroPanel {
  readonly instante: number;
  readonly tipo: TipoRegistroPanel;
  readonly correo: string;
  readonly idEntrada: string | null;
  readonly idSesion: string | null;
  readonly motivo: MotivoCaducidad | null;
  readonly titular: string | null;
}

export class DatosSesionUnicaNoValidos extends Error {
  override readonly name = 'DatosSesionUnicaNoValidos';
  constructor() {
    super('Datos de la sesión única no válidos');
  }
}
function exigir(condicion: boolean): asserts condicion {
  if (!condicion) {
    throw new DatosSesionUnicaNoValidos();
  }
}

export function crearIdLegible(
  prefijo: 'E' | 'S',
  aleatorio: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (bytes) => crypto.getRandomValues(bytes),
): string {
  const bytes = aleatorio(new Uint8Array(LARGO_ID));
  let id = `${prefijo}-`;
  for (const byte of bytes) {
    id += ALFABETO_ID[byte % ALFABETO_ID.length];
  }
  return id;
}
export function esIdEntrada(valor: unknown): valor is string {
  return typeof valor === 'string' && ID_ENTRADA.test(valor);
}
export function esIdSesion(valor: unknown): valor is string {
  return typeof valor === 'string' && ID_SESION.test(valor);
}
export function esCorreoVerificado(valor: unknown): valor is string {
  return typeof valor === 'string' && CODIFICADOR.encode(valor).byteLength <= CORREO_MAX_BYTES && CORREO.test(valor);
}
function bytesFilaRegistroMaxima(): number {
  const correo = `${'a'.repeat(CORREO_MAX_BYTES - '@b'.length)}@b`;
  const tipo = TIPOS_REGISTRO_PANEL.reduce((largo, actual) => (actual.length > largo.length ? actual : largo));
  const fila: FilaRegistroPanel = {
    instante: Number.MAX_SAFE_INTEGER,
    tipo,
    correo,
    idEntrada: `E-${'0'.repeat(LARGO_ID)}`,
    idSesion: `S-${'0'.repeat(LARGO_ID)}`,
    motivo: 'inactividad',
    titular: correo,
  };
  return CODIFICADOR.encode(JSON.stringify(fila)).byteLength;
}
export const MAX_RESPUESTA_REGISTRO_PANEL = FILAS_LECTURA_REGISTRO_PANEL * (bytesFilaRegistroMaxima() + 1) + 1;
export function leerIdentidadPanel(entrada: unknown): IdentidadPanel {
  exigir(entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada));
  const copia = entrada as Record<string, unknown>;
  exigir(Object.keys(copia).sort().join(',') === 'correo,huellaEntrada,huellaPrincipal');
  exigir(typeof copia.huellaPrincipal === 'string' && HUELLA.test(copia.huellaPrincipal));
  exigir(typeof copia.huellaEntrada === 'string' && HUELLA.test(copia.huellaEntrada));
  exigir(esCorreoVerificado(copia.correo));
  return { huellaPrincipal: copia.huellaPrincipal, correo: copia.correo, huellaEntrada: copia.huellaEntrada };
}

export interface AlmacenSesionUnica {
  recibirEnPanel(identidad: IdentidadPanel): Promise<BienvenidaPanel>;
  abrirSesionUnica(
    acceso: AccesoSesionPanel,
    identidad: IdentidadPanel,
    retomar: boolean,
  ): Promise<ResultadoAperturaUnica>;
  leerRegistroPanel(): Promise<readonly FilaRegistroPanel[]>;
}

function registro(entrada: unknown, esperadas: string): Record<string, unknown> {
  exigir(entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada));
  exigir(Object.getPrototypeOf(entrada) === Object.prototype);
  const copia = { ...(entrada as Record<string, unknown>) };
  exigir(Object.keys(copia).sort().join(',') === esperadas);
  return copia;
}
function instante(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= 0;
}
function leerOcupacion(entrada: unknown): OcupacionPanel {
  const copia = registro(entrada, 'cierrePorInactividadEn,correo,desde,idEntrada,idSesion,limiteEn,propia');
  exigir(copia.idSesion === null || (copia.propia === true && esIdSesion(copia.idSesion)));
  exigir(copia.idEntrada === null || (copia.propia === true && esIdEntrada(copia.idEntrada)));
  exigir(copia.correo === null || esCorreoVerificado(copia.correo));
  exigir(instante(copia.desde) && instante(copia.cierrePorInactividadEn) && instante(copia.limiteEn));
  exigir(copia.cierrePorInactividadEn > copia.desde && copia.limiteEn > copia.desde);
  exigir(typeof copia.propia === 'boolean');
  return {
    correo: copia.correo,
    desde: copia.desde,
    cierrePorInactividadEn: copia.cierrePorInactividadEn,
    limiteEn: copia.limiteEn,
    idSesion: copia.idSesion,
    idEntrada: copia.idEntrada,
    propia: copia.propia,
  };
}
export function leerBienvenidaPanel(entrada: unknown): BienvenidaPanel {
  const copia = registro(entrada, 'correo,entradaEn,idEntrada,ocupacion');
  exigir(esCorreoVerificado(copia.correo) && esIdEntrada(copia.idEntrada) && instante(copia.entradaEn));
  return {
    correo: copia.correo,
    idEntrada: copia.idEntrada,
    entradaEn: copia.entradaEn,
    ocupacion: copia.ocupacion === null ? null : leerOcupacion(copia.ocupacion),
  };
}
export function leerResultadoAperturaUnica(entrada: unknown): ResultadoAperturaUnica {
  exigir(entrada !== null && typeof entrada === 'object' && 'estado' in entrada);
  if (entrada.estado === 'ocupada') {
    const copia = registro(entrada, 'estado,ocupacion');
    return { estado: 'ocupada', ocupacion: leerOcupacion(copia.ocupacion) };
  }
  const copia = registro(entrada, 'estado,idEntrada,idSesion,sesion');
  exigir(copia.estado === 'abierta' && esIdSesion(copia.idSesion) && esIdEntrada(copia.idEntrada));
  const sesion = leerEstadoSesionPanel(copia.sesion);
  exigir(sesion.estado === 'activa');
  return { estado: 'abierta', idSesion: copia.idSesion, idEntrada: copia.idEntrada, sesion };
}
function leerFilaRegistroPanel(entrada: unknown): FilaRegistroPanel {
  const copia = registro(entrada, 'correo,idEntrada,idSesion,instante,motivo,tipo,titular');
  exigir(instante(copia.instante) && TIPOS_REGISTRO_PANEL.includes(copia.tipo as TipoRegistroPanel));
  exigir(esCorreoVerificado(copia.correo) && (copia.titular === null || esCorreoVerificado(copia.titular)));
  exigir(copia.idEntrada === null || esIdEntrada(copia.idEntrada));
  exigir(copia.idSesion === null || esIdSesion(copia.idSesion));
  exigir(copia.motivo === null || copia.motivo === 'inactividad' || copia.motivo === 'duracion');
  return {
    instante: copia.instante,
    tipo: copia.tipo as TipoRegistroPanel,
    correo: copia.correo,
    idEntrada: copia.idEntrada,
    idSesion: copia.idSesion,
    motivo: copia.motivo,
    titular: copia.titular,
  };
}
export function leerRegistroPanel(entrada: unknown): readonly FilaRegistroPanel[] {
  exigir(Array.isArray(entrada) && entrada.length <= FILAS_LECTURA_REGISTRO_PANEL);
  return entrada.map(leerFilaRegistroPanel);
}
