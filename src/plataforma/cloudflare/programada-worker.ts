import {
  type ConfiguracionProgramada,
  configuracionProgramadaDelEntorno,
} from '../../administracion/configuracion-programada.ts';
import { capturarConfiguracionVigilante } from '../../administracion/configuracion-vigilante.ts';
import {
  anotarFalloProgramado,
  FalloProgramadoAnotado,
  type FaseProgramada,
  motivoDeLaCausa,
} from '../../administracion/fallo-programado.ts';
import {
  CRON_TRIGGER_MADRID,
  CRONS_MADRID,
  cronFisicoMadrid,
  esEventoMadrid,
} from '../../administracion/horario-madrid.ts';
import { PLAZO_PANEL_MS } from '../../administracion/http.ts';
import {
  leerSolicitudTrabajoProgramado,
  type SolicitudTrabajoProgramado,
} from '../../administracion/programacion-trabajos.ts';
import { comprobarEventoProgramado } from '../../administracion/programada.ts';
import { dentroDelPlazo } from '../../api/plazo.ts';
import { MS_POR_MINUTO } from '../../comun/tiempo.ts';
import type { AdministracionMontada } from '../administracion.ts';
import { RegistroAvisoFallido } from '../aviso-programado.ts';

export interface EventoProgramadoWorker {
  readonly scheduledTime: number;
  readonly cron: string;
  readonly noRetry?: () => void;
}
type PanelProgramado = Pick<AdministracionMontada, 'ejecutarProgramada' | 'registrarFalloProgramado'>;
class PanelNoPreparado extends FalloProgramadoAnotado {}

function eventoMadrid(
  eventoEn: number,
  cron: string,
  configuracion: ConfiguracionProgramada,
): SolicitudTrabajoProgramado | null | undefined {
  if (cron === CRON_TRIGGER_MADRID) {
    const fisico = cronFisicoMadrid(eventoEn);
    const previsto = configuracion.version === 2 ? esEventoMadrid(eventoEn, fisico) : fisico === configuracion.cron;
    if (configuracion.version === 1 && configuracion.cron !== CRONS_MADRID[1]) {
      return undefined;
    }
    return previsto ? leerSolicitudTrabajoProgramado({ eventoEn, cron: fisico }) : null;
  }
  if (configuracion.version === 2 && cron === CRONS_MADRID[1] && cronFisicoMadrid(eventoEn) === cron) {
    return esEventoMadrid(eventoEn, cron) ? leerSolicitudTrabajoProgramado({ eventoEn, cron }) : null;
  }
  return undefined;
}

async function validarEvento(
  evento: EventoProgramadoWorker,
  variables: Record<string, string>,
  seguimiento: { fase: FaseProgramada },
): Promise<SolicitudTrabajoProgramado | undefined> {
  return dentroDelPlazo(async () => {
    const configuracion = configuracionProgramadaDelEntorno(variables);
    if (!configuracion || (!configuracion.habilitada && configuracion.version !== 2)) {
      return undefined;
    }
    seguimiento.fase = 'validacion';
    const instante = evento.scheduledTime;
    if (!Number.isSafeInteger(instante) || instante > Date.now()) {
      throw new Error('El instante del evento programado no es válido');
    }
    const eventoEn = instante - (instante % MS_POR_MINUTO);
    const madrid = eventoMadrid(eventoEn, evento.cron, configuracion);
    if (madrid === null || !configuracion.habilitada) {
      return undefined;
    }
    return comprobarEventoProgramado(madrid ?? { eventoEn, cron: evento.cron }, configuracion);
  }, PLAZO_PANEL_MS);
}
async function prepararPanel(obtenerPanel: () => Promise<PanelProgramado>) {
  const panel = await dentroDelPlazo(() => obtenerPanel(), PLAZO_PANEL_MS);
  if (!panel.ejecutarProgramada) {
    throw new Error('La programación no está disponible');
  }
  return { ...panel, ejecutarProgramada: panel.ejecutarProgramada };
}
async function anotarAntesDelPanel(
  obtenerPanel: () => Promise<PanelProgramado>,
  evento: EventoProgramadoWorker,
  fase: FaseProgramada,
  causa: unknown,
): Promise<FalloProgramadoAnotado> {
  const fallo = { eventoEn: evento.scheduledTime, fase, motivo: motivoDeLaCausa(causa) };
  let panel: PanelProgramado | undefined;
  try {
    panel = await dentroDelPlazo(() => obtenerPanel(), PLAZO_PANEL_MS);
  } catch {
    panel = undefined;
  }
  const registro = panel?.registrarFalloProgramado;
  const registrado = await anotarFalloProgramado(registro ? { registrarFalloProgramado: registro } : undefined, fallo);
  return new FalloProgramadoAnotado(fase, registrado, causa);
}
async function atender(
  evento: EventoProgramadoWorker,
  variables: Record<string, string>,
  obtenerPanel: () => Promise<PanelProgramado>,
): Promise<void> {
  const seguimiento: { fase: FaseProgramada } = { fase: 'configuracion' };
  let solicitud: SolicitudTrabajoProgramado | undefined;
  try {
    solicitud = await validarEvento(evento, variables, seguimiento);
  } catch (causa) {
    throw await anotarAntesDelPanel(obtenerPanel, evento, seguimiento.fase, causa);
  }
  if (!solicitud) {
    return;
  }
  let panel: Awaited<ReturnType<typeof prepararPanel>>;
  try {
    panel = await prepararPanel(obtenerPanel);
  } catch (causa) {
    throw new PanelNoPreparado('preparacion', false, causa);
  }
  await panel.ejecutarProgramada(solicitud);
}
export interface MontajeProgramado {
  readonly obtenerPanel: () => Promise<PanelProgramado>;
  readonly prepararAviso: () => Promise<(() => Promise<unknown>) | undefined>;
}
function vigilanteQueAvisa(variables: Record<string, string>): boolean {
  const { configuracion, invalida } = capturarConfiguracionVigilante(variables);
  if (invalida) {
    console.error('Faro: la configuración del vigilante no es válida.', {
      fase: 'aviso',
      motivo: 'configuracion-vigilante',
    });
  }
  return invalida || configuracion?.habilitado === true;
}
async function avisarSinTumbar(prepararAviso: MontajeProgramado['prepararAviso']): Promise<void> {
  try {
    const avisar = await dentroDelPlazo(() => prepararAviso(), PLAZO_PANEL_MS);
    await avisar?.();
  } catch (error) {
    if (error instanceof RegistroAvisoFallido) {
      console.error('Faro: el envío del aviso del vigilante no se ha podido registrar.', {
        fase: 'aviso',
        envio: error.envio,
      });
      return;
    }
    console.error('Faro: el aviso del vigilante no se ha podido preparar.', { fase: 'aviso' });
  }
}
export async function atenderEventoProgramado(
  evento: EventoProgramadoWorker,
  variables: Record<string, string>,
  montaje: MontajeProgramado,
): Promise<void> {
  let fallo: unknown;
  try {
    evento.noRetry?.();
    await atender(evento, variables, montaje.obtenerPanel);
  } catch (error) {
    fallo = error;
  }
  if (vigilanteQueAvisa(variables) && !(fallo instanceof PanelNoPreparado)) {
    await avisarSinTumbar(montaje.prepararAviso);
  }
  if (fallo !== undefined) {
    const causa =
      fallo instanceof FalloProgramadoAnotado
        ? { fase: fallo.fase, registrado: fallo.registrado }
        : { fase: 'recepcion', registrado: false };
    console.error('Faro: la actualización programada ha fallado.', causa);
    throw new Error('La actualización programada no está disponible', { cause: causa });
  }
}
