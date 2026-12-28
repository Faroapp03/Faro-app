import type { AvisoPreparado, CuerpoAvisoVigilante, EstadoAvisoVigilante } from '../administracion/aviso-vigilante.ts';
import type { DestinoAvisos } from '../administracion/avisos-destino.ts';
import { DestinoAvisoInvalido, enviarAviso, type ResultadoEnvioAviso } from '../administracion/envio-aviso.ts';
import { type CanalCorreo, enviarAvisoPorCorreo } from '../administracion/envio-aviso-correo.ts';
import { type EnvioPorCanal, resultadoDeLosCanales } from '../administracion/envio-por-canal.ts';
import { PLAZO_PANEL_MS } from '../administracion/http.ts';
import { dentroDelPlazo } from '../api/plazo.ts';

export const PLAZO_REGISTRO_AVISO_MS = 3000;
export class RegistroAvisoFallido extends Error {
  readonly envio: ResultadoEnvioAviso['resultado'];
  constructor(envio: ResultadoEnvioAviso['resultado'], causa: unknown) {
    super('El envío del aviso no se ha podido registrar', { cause: causa });
    this.envio = envio;
  }
}

export interface AutoridadAvisos {
  prepararAvisoVigilante(panel: string): Promise<AvisoPreparado | null>;
  reservarEnvioAviso?(siguiente: EstadoAvisoVigilante): Promise<boolean>;
  registrarEnvioAviso(
    entrada: Readonly<{
      envio: ResultadoEnvioAviso;
      siguiente: EstadoAvisoVigilante;
      canales: readonly EnvioPorCanal[];
    }>,
  ): Promise<unknown>;
}
export type ResultadoAvisoProgramado = 'no-configurados' | 'sin-aviso' | 'enviado' | 'fallido';
export interface OpcionesAvisoProgramado {
  readonly autoridad: AutoridadAvisos;
  readonly destino: () => URL | undefined;
  readonly panel: string;
  readonly pedir?: typeof fetch;
  readonly correo?: Readonly<{ canal: CanalCorreo; destino: () => Promise<DestinoAvisos> }>;
}
function leerDestino(destino: OpcionesAvisoProgramado['destino']): URL | undefined | DestinoAvisoInvalido {
  try {
    return destino();
  } catch (error) {
    if (error instanceof DestinoAvisoInvalido) {
      return error;
    }
    throw error;
  }
}
type Envio = (cuerpo: CuerpoAvisoVigilante) => Promise<EnvioPorCanal>;
async function envioPorCorreo(correo: OpcionesAvisoProgramado['correo']): Promise<Envio | undefined> {
  if (!correo) {
    return undefined;
  }
  const destino = await dentroDelPlazo(() => correo.destino(), PLAZO_PANEL_MS);
  if (destino.verificacion !== 'verificado') {
    return undefined;
  }
  return async (cuerpo) => {
    const envio = await enviarAvisoPorCorreo(correo.canal, destino, cuerpo);
    if (envio.resultado === 'enviado') {
      return { canal: 'correo', envio };
    }
    const motivo = envio.resultado === 'no-enviado' ? 'destino-no-admitido' : envio.motivo;
    return { canal: 'correo', envio: { resultado: 'fallido', motivo } };
  };
}
function envioPorUrl(url: URL | undefined | DestinoAvisoInvalido, pedir?: typeof fetch): Envio | undefined {
  if (url === undefined) {
    return undefined;
  }
  return async (cuerpo) => ({
    canal: 'url',
    envio:
      url instanceof DestinoAvisoInvalido
        ? { resultado: 'fallido', motivo: 'destino-no-admitido' }
        : await enviarAviso(url, cuerpo, pedir),
  });
}
async function enviarPorLosCanales(envios: readonly Envio[], cuerpo: CuerpoAvisoVigilante) {
  const resultados: EnvioPorCanal[] = [];
  for (const enviar of envios) {
    resultados.push(await enviar(cuerpo));
  }
  return resultados;
}
export function crearAvisoProgramado({ autoridad, destino, panel, pedir, correo }: OpcionesAvisoProgramado) {
  return async (): Promise<ResultadoAvisoProgramado> => {
    const preparado = await dentroDelPlazo(() => autoridad.prepararAvisoVigilante(panel), PLAZO_PANEL_MS);
    const envios = [await envioPorCorreo(correo), envioPorUrl(leerDestino(destino), pedir)].filter(
      (envio): envio is Envio => envio !== undefined,
    );
    if (envios.length === 0) {
      return 'no-configurados';
    }
    if (preparado === null) {
      return 'sin-aviso';
    }
    const reservar = autoridad.reservarEnvioAviso?.bind(autoridad);
    if (reservar && !(await dentroDelPlazo(() => reservar(preparado.siguiente), PLAZO_PANEL_MS))) {
      return 'sin-aviso';
    }
    const canales = await enviarPorLosCanales(envios, preparado.cuerpo);
    const envio = resultadoDeLosCanales(canales);
    try {
      await dentroDelPlazo(
        () => autoridad.registrarEnvioAviso({ envio, siguiente: preparado.siguiente, canales }),
        PLAZO_REGISTRO_AVISO_MS,
      );
    } catch (causa) {
      throw new RegistroAvisoFallido(envio.resultado, causa);
    }
    return envio.resultado;
  };
}
