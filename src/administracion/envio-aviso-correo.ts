import { dentroDelPlazo } from '../api/plazo.ts';
import type { VariablesDelEntorno } from '../comun/entorno.ts';
import type { CuerpoAvisoVigilante } from './aviso-vigilante.ts';
import type { DestinoAvisos } from './avisos-destino.ts';
import { type MotivoFalloAviso, PLAZO_AVISO_MS } from './envio-aviso.ts';
import { motivoDeLaCausa } from './fallo-programado.ts';
import {
  CabeceraNoAdmitida,
  direccionParaCabecera,
  type MensajeCorreo,
  mensajeParaElEnlace,
  type TextoAviso,
  textoDelAviso,
} from './mensaje-aviso-correo.ts';

export interface EnlaceCorreo {
  send(mensaje: MensajeCorreo): Promise<unknown>;
}
export function enlaceCorreoDelEntorno(enlace: unknown): EnlaceCorreo | undefined {
  const valido =
    typeof enlace === 'object' && enlace !== null && typeof (enlace as { send?: unknown }).send === 'function';
  return valido ? (enlace as EnlaceCorreo) : undefined;
}
export interface CanalCorreo {
  readonly enlace: EnlaceCorreo;
  readonly remitente: string;
}
export type MotivoCorreoNoEnviado = 'sin-destino' | 'destino-sin-verificar' | 'destino-no-admitido';
export type MotivoFalloCorreo =
  | 'remitente-no-configurado'
  | 'destinatario-no-permitido'
  | 'limite-alcanzado'
  | 'rechazo-del-destino'
  | 'error-temporal'
  | 'plazo-agotado'
  | 'envio-rechazado';
export type ResultadoEnvioCorreo =
  | Readonly<{ resultado: 'enviado' }>
  | Readonly<{ resultado: 'fallido'; motivo: MotivoFalloCorreo }>
  | Readonly<{ resultado: 'no-enviado'; motivo: MotivoCorreoNoEnviado }>;
export type EstadoCanalCorreo = 'no-configurado' | 'configurado' | 'remitente-no-admitido';

const CODIGOS_DEL_ENLACE: ReadonlyMap<string, MotivoFalloCorreo> = new Map([
  ['E_SENDER_NOT_VERIFIED', 'remitente-no-configurado'],
  ['E_SENDER_DOMAIN_NOT_AVAILABLE', 'remitente-no-configurado'],
  ['E_SENDER_DOMAIN_NOT_CONFIGURED', 'remitente-no-configurado'],
  ['E_EMAIL_SENDING_NOT_READY', 'remitente-no-configurado'],
  ['E_ACCOUNT_SUSPENDED', 'remitente-no-configurado'],
  ['E_RECIPIENT_NOT_ALLOWED', 'destinatario-no-permitido'],
  ['E_RECIPIENT_PLAN_RESTRICTED', 'destinatario-no-permitido'],
  ['E_RECIPIENT_SUPPRESSED', 'destinatario-no-permitido'],
  ['E_RATE_LIMIT_EXCEEDED', 'limite-alcanzado'],
  ['E_DAILY_LIMIT_EXCEEDED', 'limite-alcanzado'],
  ['E_DELIVERY_FAILED', 'rechazo-del-destino'],
  ['E_INTERNAL_SERVER_ERROR', 'error-temporal'],
]);

export function remitenteAvisoDelEntorno(
  variables: VariablesDelEntorno,
  origen: string,
): Readonly<{ estado: EstadoCanalCorreo; remitente?: string }> {
  const texto = variables.FARO_AVISO_REMITENTE;
  if (texto === undefined || texto === '') {
    return { estado: 'no-configurado' };
  }
  const servicio = new URL(origen).hostname;
  try {
    const remitente = direccionParaCabecera(texto);
    const dominio = remitente.slice(remitente.indexOf('@') + 1);
    return dominio === servicio || dominio.endsWith(`.${servicio}`)
      ? { estado: 'configurado', remitente }
      : { estado: 'remitente-no-admitido' };
  } catch (error) {
    if (error instanceof CabeceraNoAdmitida) {
      return { estado: 'remitente-no-admitido' };
    }
    throw error;
  }
}
export function canalCorreoDelEntorno(
  variables: VariablesDelEntorno,
  origen: string,
  enlace: EnlaceCorreo | undefined,
): CanalCorreo | undefined {
  const { remitente } = remitenteAvisoDelEntorno(variables, origen);
  return enlace && remitente ? { enlace, remitente } : undefined;
}
export function motivoDelRechazo(causa: unknown): MotivoFalloCorreo {
  if (motivoDeLaCausa(causa) === 'plazo-agotado') {
    return 'plazo-agotado';
  }
  const codigo = causa instanceof Error ? (causa as Error & { code?: unknown }).code : undefined;
  return (typeof codigo === 'string' && CODIGOS_DEL_ENLACE.get(codigo)) || 'envio-rechazado';
}
export function motivoParaElRegistro(motivo: MotivoFalloCorreo): MotivoFalloAviso {
  return motivo === 'plazo-agotado' ? 'plazo-agotado' : 'respuesta-no-admitida';
}
export async function enviarTextoPorCorreo(
  canal: CanalCorreo,
  correo: string,
  texto: TextoAviso,
): Promise<ResultadoEnvioCorreo> {
  let mensaje: MensajeCorreo;
  try {
    mensaje = mensajeParaElEnlace(texto, { remitente: canal.remitente, destino: correo });
  } catch (error) {
    if (error instanceof CabeceraNoAdmitida) {
      return { resultado: 'no-enviado', motivo: 'destino-no-admitido' };
    }
    throw error;
  }
  try {
    await dentroDelPlazo(() => canal.enlace.send(mensaje), PLAZO_AVISO_MS);
    return { resultado: 'enviado' };
  } catch (causa) {
    return { resultado: 'fallido', motivo: motivoDelRechazo(causa) };
  }
}
export function enviarAvisoPorCorreo(
  canal: CanalCorreo,
  destino: DestinoAvisos,
  cuerpo: CuerpoAvisoVigilante,
): Promise<ResultadoEnvioCorreo> {
  if (destino.correo === null || destino.verificacion === 'sin_destino') {
    return Promise.resolve({ resultado: 'no-enviado', motivo: 'sin-destino' });
  }
  if (destino.verificacion !== 'verificado') {
    return Promise.resolve({ resultado: 'no-enviado', motivo: 'destino-sin-verificar' });
  }
  return enviarTextoPorCorreo(canal, destino.correo, textoDelAviso(cuerpo));
}
