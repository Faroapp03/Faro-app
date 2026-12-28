import { CREDENCIALES_SINTETICAS } from './privado.ts';

export interface ModoDelEnsayo {
  readonly destino: 'privado';
  readonly credenciales: typeof CREDENCIALES_SINTETICAS;
}

export const MOTIVO_OFICIAL =
  'La construcción de destino oficial no se ensaya con ensayo.ts: su Worker exige el portal de acceso general, que ' +
  'este fixture HTTP no reproduce. Ensáyala con node pruebas/navegadores/portal-oficial-miniflare.mjs.';

export const MOTIVO_SIN_DESTINO =
  'La construcción no declara su destino en artefacto.json: vuelve a construirla con herramientas/web/construir.ts.';

export function modoDelEnsayo(destino: unknown): ModoDelEnsayo {
  if (destino === 'privado') {
    return { destino, credenciales: CREDENCIALES_SINTETICAS };
  }
  throw new Error(destino === 'oficial' ? MOTIVO_OFICIAL : MOTIVO_SIN_DESTINO);
}
