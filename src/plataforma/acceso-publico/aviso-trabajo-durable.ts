import { validarOrigenAdministrativo } from '../../administracion/configuracion.ts';
import { configuracionProgramadaDelEntorno } from '../../administracion/configuracion-programada.ts';
import { capturarConfiguracionVigilante } from '../../administracion/configuracion-vigilante.ts';
import { destinoAvisoDelEntorno } from '../../administracion/envio-aviso.ts';
import { canalCorreoDelEntorno, enlaceCorreoDelEntorno } from '../../administracion/envio-aviso-correo.ts';
import { leerResultadoTransicionTrabajo } from '../../administracion/trabajos.ts';
import type { VariablesDelEntorno } from '../../comun/entorno.ts';
import { crearAvisoProgramado } from '../aviso-programado.ts';
import type { AlmacenSesionAvisosSqlite } from './avisos-destino-durable.ts';
import { RUTA_CIERRE_SIN_RECIBO_DURABLE } from './cierre-sin-recibo-durable.ts';

const RESULTADO_DE_LA_RUTA = new Map([
  ['/trabajos/recibo', 'rechazado'],
  [RUTA_CIERRE_SIN_RECIBO_DURABLE, 'ejecucion-sin-recibo'],
  ['/trabajos/sin-recibo', 'ejecucion-sin-recibo'],
  ['/trabajos/despacho', 'despacho-rechazado'],
]);

type AlmacenAvisos = Pick<
  AlmacenSesionAvisosSqlite,
  'prepararAvisoVigilante' | 'reservarEnvioAviso' | 'registrarEnvioAviso' | 'leerDestinoParaAvisar'
>;

async function avisar(almacen: AlmacenAvisos, variables: VariablesDelEntorno) {
  const { configuracion, invalida } = capturarConfiguracionVigilante(variables);
  if (!invalida && !configuracion?.habilitado) {
    return;
  }
  const origen = validarOrigenAdministrativo(variables.FARO_ADMIN_ORIGEN ?? '', false);
  const panel = new URL('/administracion/', origen).href;
  const politica =
    configuracion && !invalida
      ? { configuracion, programada: configuracionProgramadaDelEntorno(variables) }
      : { configuracionNoValida: true as const };
  const preparado = await almacen.prepararAvisoVigilante(politica, panel);
  if (!preparado) {
    return;
  }
  const canal = canalCorreoDelEntorno(variables, origen, enlaceCorreoDelEntorno(variables.AVISOS_CORREO));
  await crearAvisoProgramado({
    panel,
    autoridad: {
      prepararAvisoVigilante: async () => preparado,
      reservarEnvioAviso: (siguiente) => almacen.reservarEnvioAviso(siguiente),
      registrarEnvioAviso: (entrada) => almacen.registrarEnvioAviso(entrada),
    },
    destino: () => destinoAvisoDelEntorno(variables),
    ...(canal && { correo: { canal, destino: () => almacen.leerDestinoParaAvisar() } }),
  })();
}

export function avisarTrabajoDurable(
  estado: { waitUntil?: (tarea: Promise<unknown>) => void },
  almacen: AlmacenAvisos,
  variables: VariablesDelEntorno,
  { ruta, resultado }: Readonly<{ ruta: string; resultado: unknown }>,
): void {
  const esperado = RESULTADO_DE_LA_RUTA.get(ruta);
  if (!esperado || !estado.waitUntil || resultado === undefined) {
    return;
  }
  const fallo = () =>
    console.error('Faro: no se pudo registrar el aviso de cierre.', { fase: 'aviso', origen: 'cierre-trabajo' });
  try {
    const transicion = leerResultadoTransicionTrabajo(resultado);
    const trabajo = transicion.trabajos.ultimoTrabajo;
    if (
      transicion.estado === 'aplicado' &&
      trabajo?.estado === 'terminado' &&
      trabajo.resultado?.resultado === esperado
    ) {
      estado.waitUntil(avisar(almacen, variables).catch(fallo));
    }
  } catch {
    fallo();
  }
}
