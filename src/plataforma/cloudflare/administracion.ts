import { administradorPermitido, type CapacidadAdministradores } from '../../administracion/administradores-http.ts';
import { configuracionAdministrativaDelEntorno } from '../../administracion/configuracion.ts';
import { configuracionActivacionDiferida } from '../../administracion/configuracion-activacion.ts';
import { configuracionActualizacionDiferida } from '../../administracion/configuracion-actualizacion.ts';
import { configuracionProgramadaDiferida } from '../../administracion/configuracion-programada.ts';
import { capturarConfiguracionVigilante } from '../../administracion/configuracion-vigilante.ts';
import {
  type DocumentoControles,
  leerDocumentoControles,
  type PoliticaControles,
} from '../../administracion/controles.ts';
import { FalloDisponibilidad } from '../../administracion/diagnostico-disponibilidad.ts';
import { destinoAvisoDelEntorno } from '../../administracion/envio-aviso.ts';
import { type CanalCorreo, canalCorreoDelEntorno, type EnlaceCorreo } from '../../administracion/envio-aviso-correo.ts';
import { vigilanteConConfiguracionInvalida } from '../../administracion/http-vigilante.ts';
import type { LectorDatosPanel } from '../../administracion/lectura-datos-panel.ts';
import { conPruebaDeCorreo } from '../../administracion/prueba-aviso-correo.ts';
import type { OpcionesDeSocios } from '../../api/socios/servidor-socios.ts';
import type { VariablesDelEntorno } from '../../comun/entorno.ts';
import { AlmacenEncuestaDurable } from '../../encuesta/cliente-durable.ts';
import { type GuardiaAdministrativa, guardiaAdministrativaDelEntorno } from '../acceso-administrativo.ts';
import { AlmacenAvisosDestinoDurable } from '../acceso-publico/avisos-destino-cliente-durable.ts';
import { AlmacenDemandaDurable } from '../acceso-publico/demanda-cliente-durable.ts';
import type { AlmacenPublicoDurable, EspacioAccesoPublicoDurable } from '../acceso-publico/durable.ts';
import type { AlmacenVigilanteDurable } from '../acceso-publico/vigilante-cliente-durable.ts';
import {
  type AdministracionMontada,
  montarAdministracion,
  type OpcionesMontajeAdministrativo,
  politicaInicialAdministrativa,
} from '../administracion.ts';
import { crearServidorWebAdministrativo, type ResponderRecursoAdministrativo } from '../administracion-web.ts';
import { crearAvisoProgramado, type ResultadoAvisoProgramado } from '../aviso-programado.ts';
import { opcionesDelEntorno } from '../configuracion.ts';
import { variablesDelServicio } from '../variables-del-servicio.ts';
import { crearAvisoInicioRechazado } from './aviso-inicio-rechazado.ts';

export interface AdministracionCloudflare {
  readonly responderRecurso: ResponderRecursoAdministrativo;
  readonly responderRecursoConLista: ResponderRecursoAdministrativo;
  readonly obtenerPanel: () => Promise<AdministracionMontada>;
  readonly leerControlesDeFachada: (senal: AbortSignal) => Promise<DocumentoControles>;
  readonly socios: OpcionesDeSocios;
  readonly avisarVigilante?: () => Promise<ResultadoAvisoProgramado>;
}
function panelDiferido(opciones: OpcionesMontajeAdministrativo): () => Promise<AdministracionMontada> {
  let actual: AdministracionMontada | undefined;
  return async () => {
    if (!actual) {
      const montado = await montarAdministracion(opciones);
      actual ??= montado;
    }
    return actual;
  };
}
function lectorDatosRecibidos(almacen: AlmacenPublicoDurable): LectorDatosPanel {
  return async (senal) => {
    senal.throwIfAborted();
    const lectura = await almacen.leerDatosDelPanel();
    senal.throwIfAborted();
    if (lectura === null) {
      throw new FalloDisponibilidad('datos-sin-observacion');
    }
    return { datos: lectura.observacion.datos, deLaActualizacionAnterior: lectura.deLaActualizacionAnterior };
  };
}
function vigilanteCloudflare(almacen: AlmacenVigilanteDurable) {
  return {
    preparar: (acceso: import('../../administracion/sesion.ts').AccesoSesionPanel) =>
      almacen.prepararVigilanteDeSesion(acceso),
    comprobar: (acceso: import('../../administracion/sesion.ts').AccesoSesionPanel, senal: AbortSignal) => {
      senal.throwIfAborted();
      return almacen.comprobarVigilanteDeSesion(acceso);
    },
    historial: (
      acceso: import('../../administracion/sesion.ts').AccesoSesionPanel,
      pagina: import('../../administracion/http-vigilante.ts').PaginaVigilante,
    ) => almacen.historialVigilanteDeSesion(acceso, pagina),
  };
}
function capacidadVigilanteCloudflare(
  almacen: AlmacenVigilanteDurable,
  estado: ReturnType<typeof capturarConfiguracionVigilante>,
) {
  if (estado.invalida) {
    return { vigilante: vigilanteConConfiguracionInvalida() };
  }
  if (estado.configuracion?.habilitado) {
    return { vigilante: vigilanteCloudflare(almacen) };
  }
  return {};
}
function avisosCloudflare(
  variables: VariablesDelEntorno,
  almacenes: Readonly<{ vigilante: AlmacenVigilanteDurable; destino: AlmacenAvisosDestinoDurable }>,
  estado: ReturnType<typeof capturarConfiguracionVigilante>,
  canal: Readonly<{ panel: string; correo: CanalCorreo | undefined }>,
) {
  if (!(estado.configuracion?.habilitado || estado.invalida)) {
    return {};
  }
  const destino = () => destinoAvisoDelEntorno(variables);
  const correo = canal.correo && { canal: canal.correo, destino: () => almacenes.destino.leerDestinoParaAvisar() };
  const avisarVigilante = crearAvisoProgramado({
    autoridad: almacenes.vigilante,
    destino,
    panel: canal.panel,
    ...(correo ? { correo } : {}),
  });
  const avisarInicioRechazado = crearAvisoInicioRechazado(avisarVigilante, destino, correo !== undefined);
  return { avisarVigilante, avisarInicioRechazado };
}
function actualizacionCloudflare(
  configuracion: ReturnType<typeof configuracionActualizacionDiferida>,
  avisarInicioRechazado?: () => Promise<void>,
) {
  if (!configuracion) {
    return {};
  }
  return { actualizacion: { configuracion, ...(avisarInicioRechazado ? { avisarInicioRechazado } : {}) } };
}
function canalCorreoCloudflare(variables: VariablesDelEntorno, origen: string, enlace?: EnlaceCorreo) {
  return {
    panel: new URL('/administracion/', origen).href,
    correo: canalCorreoDelEntorno(variables, origen, enlace),
  };
}
function lectorDeControlesFachada(almacen: AlmacenDemandaDurable, inicial: PoliticaControles) {
  let preparada = false;
  return async (senal: AbortSignal): Promise<DocumentoControles> => {
    senal.throwIfAborted();
    const documento = preparada
      ? leerDocumentoControles(await almacen.leerControles())
      : await almacen.prepararPanel(inicial);
    senal.throwIfAborted();
    preparada = true;
    return documento;
  };
}

function almacenesAdministrativos(espacio: EspacioAccesoPublicoDurable | undefined) {
  if (!espacio) {
    throw new Error('La administración requiere REGISTRO_SOCIOS');
  }
  return {
    almacen: new AlmacenDemandaDurable(espacio),
    destinoAvisos: new AlmacenAvisosDestinoDurable(espacio),
    encuesta: new AlmacenEncuestaDurable(espacio),
  };
}

function recursosAdministrativos(
  configuracion: Parameters<typeof crearServidorWebAdministrativo>[0]['configuracion'],
  guardia: GuardiaAdministrativa,
  almacen: CapacidadAdministradores['almacen'],
  obtenerPanel: AdministracionCloudflare['obtenerPanel'],
): ResponderRecursoAdministrativo {
  return crearServidorWebAdministrativo({
    configuracion,
    guardiaAdministrativa: async (peticion) => {
      const principal = await guardia(peticion);
      if (!principal?.correo) {
        return null;
      }
      await obtenerPanel();
      const capacidad = { almacen, administradores: configuracion.administradores };
      return (await administradorPermitido(capacidad, principal)) ? principal : null;
    },
  });
}

export function prepararAdministracionCloudflare(
  variables: VariablesDelEntorno,
  espacio: EspacioAccesoPublicoDurable | undefined,
  enlaceCorreo?: EnlaceCorreo,
): AdministracionCloudflare {
  const configuracion = configuracionAdministrativaDelEntorno(variables);
  if (!configuracion) {
    throw new Error('La administración no está habilitada');
  }
  const guardiaAdministrativa = guardiaAdministrativaDelEntorno(variables);
  const activacionHabilitada = configuracionActivacionDiferida(variables);
  const actualizacion = configuracionActualizacionDiferida(variables, configuracion.origen);
  const programada = configuracionProgramadaDiferida(variables);
  opcionesDelEntorno(variablesDelServicio(variables));
  const { almacen, destinoAvisos, encuesta } = almacenesAdministrativos(espacio);
  const estadoVigilante = capturarConfiguracionVigilante(variables);
  const correo = canalCorreoCloudflare(variables, configuracion.origen, enlaceCorreo);
  const avisos = avisosCloudflare(variables, { vigilante: almacen, destino: destinoAvisos }, estadoVigilante, correo);
  const inicial = politicaInicialAdministrativa(variables);
  const obtenerPanel = panelDiferido({
    configuracion,
    guardiaAdministrativa,
    ...capacidadVigilanteCloudflare(almacen, estadoVigilante),
    almacen,
    sesion: almacen,
    secciones: almacen,
    recorrido: almacen,
    instituciones: almacen,
    accesos: almacen,
    encuesta,
    avisos: conPruebaDeCorreo(destinoAvisos, { canal: correo.correo, panel: correo.panel }),
    trabajos: almacen,
    leerDatosConProcedencia: lectorDatosRecibidos(almacen),
    almacenActivacion: almacen,
    ...(activacionHabilitada ? { activacionHabilitada } : {}),
    demanda: { almacen, configuracion: variables.FARO_ACTUALIZACION_DEMANDA },
    ...actualizacionCloudflare(actualizacion, avisos.avisarInicioRechazado),
    ...(programada ? { programada: { configuracion: programada, almacen } } : {}),
    inicial,
  });
  return {
    obtenerPanel,
    leerControlesDeFachada: lectorDeControlesFachada(almacen, inicial),
    ...(avisos.avisarVigilante ? { avisarVigilante: avisos.avisarVigilante } : {}),
    socios: { almacen, instituciones: almacen, accesos: almacen },
    responderRecurso: crearServidorWebAdministrativo({ configuracion, guardiaAdministrativa }),
    responderRecursoConLista: recursosAdministrativos(configuracion, guardiaAdministrativa, almacen, obtenerPanel),
  };
}
