import type { VerificacionDestino } from '../../administracion/avisos-destino.ts';
import { capturarConfiguracionVigilante } from '../../administracion/configuracion-vigilante.ts';
import { DestinoAvisoInvalido, destinoAvisoDelEntorno } from '../../administracion/envio-aviso.ts';
import { enlaceCorreoDelEntorno, remitenteAvisoDelEntorno } from '../../administracion/envio-aviso-correo.ts';
import type { EstadoAvisosPanel } from '../../administracion/vigilante-panel.js';
import type { AvisosVigilante, CanalAvisoVigilante } from '../../administracion/vigilante-proyeccion.ts';
import type { VariablesDelEntorno } from '../../comun/entorno.ts';
import type { IntentosPorCanal } from './aviso-canales-sqlite.ts';
import type { RegistroAvisoVigilante } from './aviso-vigilante-sqlite.ts';

type EstadoCorreo = Extract<CanalAvisoVigilante, { canal: 'correo' }>['estado'];
type EstadoUrl = Extract<CanalAvisoVigilante, { canal: 'url' }>['estado'];

export function estadoCanalCorreo(variables: VariablesDelEntorno, verificacion: VerificacionDestino): EstadoCorreo {
  const enlace: unknown = (variables as Readonly<Record<string, unknown>>).AVISOS_CORREO;
  const origen = variables.FARO_ADMIN_ORIGEN;
  if (!enlaceCorreoDelEntorno(enlace) || origen === undefined || !URL.canParse(origen)) {
    return 'no-configurado';
  }
  const remitente = remitenteAvisoDelEntorno(variables, origen).estado;
  if (remitente !== 'configurado') {
    return remitente;
  }
  return verificacion === 'sin_destino' ? 'sin-destino' : verificacion;
}
export function estadoCanalUrl(variables: VariablesDelEntorno): EstadoUrl {
  try {
    return destinoAvisoDelEntorno(variables) ? 'configurados' : 'no-configurados';
  } catch (error) {
    if (error instanceof DestinoAvisoInvalido) {
      return 'destino-no-admitido';
    }
    throw error;
  }
}
export function avisosPorCanal(
  entrada: Readonly<{
    variables: VariablesDelEntorno;
    verificacion: VerificacionDestino;
    registro: RegistroAvisoVigilante;
    porCanal: IntentosPorCanal;
  }>,
): AvisosVigilante {
  const { variables, verificacion, registro, porCanal } = entrada;
  const sinIntentosPorCanal = porCanal.correo === undefined && porCanal.url === undefined;
  const intentoUrl = sinIntentosPorCanal ? registro.ultimoIntento : (porCanal.url ?? null);
  return Object.freeze({
    canales: Object.freeze([
      {
        canal: 'correo' as const,
        estado: estadoCanalCorreo(variables, verificacion),
        ultimoIntento: porCanal.correo ?? null,
      },
      { canal: 'url' as const, estado: estadoCanalUrl(variables), ultimoIntento: intentoUrl },
    ]),
  });
}
export function estadoAvisosDeLaLectura(entrada: Parameters<typeof avisosPorCanal>[0]): EstadoAvisosPanel {
  const vigilante = capturarConfiguracionVigilante(entrada.variables);
  const activas = vigilante.invalida || vigilante.configuracion?.habilitado === true;
  return Object.freeze({
    comprobaciones: activas ? 'activas' : 'desactivadas',
    canales: avisosPorCanal(entrada).canales,
  });
}
