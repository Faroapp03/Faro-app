import { MOTIVOS_FALLO_AVISO, type ResultadoEnvioAviso } from './envio-aviso.ts';
import { type MotivoFalloCorreo, motivoParaElRegistro } from './envio-aviso-correo.ts';
import { exigirTrabajo, objetoTrabajo } from './estado-trabajos.js';
import { MOTIVOS_FALLO_CORREO_PANEL } from './vigilante-panel.js';

export type MotivoFalloCanalCorreo = MotivoFalloCorreo | 'destino-no-admitido';
export type EnvioPorCanal =
  | Readonly<{ canal: 'url'; envio: ResultadoEnvioAviso }>
  | Readonly<{
      canal: 'correo';
      envio: Readonly<{ resultado: 'enviado' }> | Readonly<{ resultado: 'fallido'; motivo: MotivoFalloCanalCorreo }>;
    }>;

function leerEnvio(entrada: unknown, motivos: readonly string[]) {
  const conMotivo = entrada !== null && typeof entrada === 'object' && 'motivo' in entrada;
  const o = objetoTrabajo(entrada, conMotivo ? 'motivo,resultado' : 'resultado');
  if (o.resultado === 'enviado' && !conMotivo) {
    return Object.freeze({ resultado: 'enviado' as const });
  }
  exigirTrabajo(o.resultado === 'fallido' && typeof o.motivo === 'string' && motivos.includes(o.motivo));
  return Object.freeze({ resultado: 'fallido' as const, motivo: o.motivo as string });
}
export function leerEnviosPorCanal(entrada: unknown): readonly EnvioPorCanal[] {
  exigirTrabajo(Array.isArray(entrada) && entrada.length >= 1 && entrada.length <= 2);
  const envios = entrada.map((valor) => {
    const o = objetoTrabajo(valor, 'canal,envio');
    exigirTrabajo(o.canal === 'correo' || o.canal === 'url');
    const motivos = o.canal === 'correo' ? MOTIVOS_FALLO_CORREO_PANEL : MOTIVOS_FALLO_AVISO;
    return Object.freeze({ canal: o.canal, envio: leerEnvio(o.envio, motivos) }) as EnvioPorCanal;
  });
  exigirTrabajo(new Set(envios.map((e) => e.canal)).size === envios.length);
  return Object.freeze(envios);
}
function envioCompartido(envio: EnvioPorCanal): ResultadoEnvioAviso {
  if (envio.canal === 'url' || envio.envio.resultado === 'enviado') {
    return envio.envio as ResultadoEnvioAviso;
  }
  const motivo = envio.envio.motivo;
  return { resultado: 'fallido', motivo: motivo === 'destino-no-admitido' ? motivo : motivoParaElRegistro(motivo) };
}
export function resultadoDeLosCanales(envios: readonly EnvioPorCanal[]): ResultadoEnvioAviso {
  const entregado = envios.find((e) => e.envio.resultado === 'enviado');
  const elegido = entregado ?? envios[0];
  exigirTrabajo(elegido !== undefined);
  return envioCompartido(elegido);
}
