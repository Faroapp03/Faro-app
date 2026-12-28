import { aBase64Url } from '../../comun/base64url.js';
import { sha256Hex } from '../../comun/huella.ts';

const SECRETO_BYTES = 32;
const CARACTERES_DE_LA_HUELLA = 64;
const MAX_HUELLAS_POR_SOCIO = 2;
const HUELLA_DE_NADIE = '0'.repeat(CARACTERES_DE_LA_HUELLA);
export const CARACTERES_DE_LA_CREDENCIAL = CARACTERES_DE_LA_HUELLA;

export interface Socio {
  readonly id: string;
  readonly huellas: readonly string[];
  readonly consultasPorHora: number;
}

export interface SocioAutenticado {
  readonly socio: Socio;
  readonly credencial: string;
}

function igualesEnTiempoConstante(uno: string, otro: string): boolean {
  let diferencia = uno.length ^ otro.length;
  const largo = Math.max(uno.length, otro.length);
  for (let i = 0; i < largo; i++) {
    diferencia |= (uno.charCodeAt(i) || 0) ^ (otro.charCodeAt(i) || 0);
  }
  return diferencia === 0;
}

export function huellaDelSecreto(secreto: string): string {
  return sha256Hex(secreto);
}

export function secretoNuevo(): string {
  return aBase64Url(crypto.getRandomValues(new Uint8Array(SECRETO_BYTES)));
}

export function autenticarSocio(socio: Socio | null, secreto: string): SocioAutenticado | null {
  const huellas = socio?.huellas ?? [];
  const presentada = huellaDelSecreto(secreto);
  let coincidente: string | null = null;
  for (let i = 0; i < MAX_HUELLAS_POR_SOCIO; i++) {
    const huella = huellas[i] ?? HUELLA_DE_NADIE;
    if (igualesEnTiempoConstante(presentada, huella) && i < huellas.length) {
      coincidente = huella;
    }
  }
  return socio && coincidente !== null ? { socio, credencial: coincidente } : null;
}
