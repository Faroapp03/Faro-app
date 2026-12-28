import { MS_POR_MINUTO } from '../comun/tiempo.ts';
import {
  type AlmacenAvisosDestinoPanel,
  type DestinoAvisos,
  type ResultadoLecturaDestino,
  type ResumenDestinoAvisos,
  resumenDe,
} from './avisos-destino.ts';
import {
  type CanalCorreo,
  enviarTextoPorCorreo,
  type MotivoCorreoNoEnviado,
  type ResultadoEnvioCorreo,
} from './envio-aviso-correo.ts';
import { textoDePrueba } from './mensaje-aviso-correo.ts';
import type { AccesoSesionPanel, SesionPanelActiva, SesionPanelInactiva } from './sesion.ts';

const MINUTOS_ENTRE_PRUEBAS = 10;
export const ESPERA_ENTRE_PRUEBAS_MS = MINUTOS_ENTRE_PRUEBAS * MS_POR_MINUTO;
export type MotivoPruebaNoEnviada = MotivoCorreoNoEnviado | 'canal-no-configurado' | 'limite-de-pruebas';
export type ResultadoPrueba =
  | Exclude<ResultadoEnvioCorreo, Readonly<{ resultado: 'no-enviado' }>>
  | Readonly<{ resultado: 'no-enviado'; motivo: MotivoPruebaNoEnviada }>;
export type ResultadoPruebaAviso =
  | Readonly<{ estado: 'activa'; sesion: SesionPanelActiva; prueba: ResultadoPrueba; destino: ResumenDestinoAvisos }>
  | SesionPanelInactiva;
export interface PruebaAvisos {
  enviarAvisoDePruebaDeSesion(acceso: AccesoSesionPanel): Promise<ResultadoPruebaAviso>;
}
export interface OpcionesPrueba {
  readonly canal: CanalCorreo | undefined;
  readonly panel: string;
  readonly ahora?: () => number;
}
type LecturaActiva = Extract<ResultadoLecturaDestino, { estado: 'activa' }>;

function probar(canal: CanalCorreo, panel: string, destino: DestinoAvisos): Promise<ResultadoPrueba> {
  if (destino.correo === null) {
    return Promise.resolve({ resultado: 'no-enviado', motivo: 'sin-destino' });
  }
  return enviarTextoPorCorreo(canal, destino.correo, textoDePrueba(panel));
}
async function verificar(
  almacen: AlmacenAvisosDestinoPanel,
  acceso: AccesoSesionPanel,
  destino: DestinoAvisos,
): Promise<SesionPanelInactiva | ResumenDestinoAvisos> {
  if (destino.correo === null || destino.verificacion === 'verificado') {
    return resumenDe(destino);
  }
  const resultado = await almacen.verificarDestinoAvisosDeSesion(acceso, destino.revision, destino.correo);
  return 'sesion' in resultado ? resultado.destino : resultado;
}
async function probarDentroDeLaSesion(
  almacen: AlmacenAvisosDestinoPanel,
  canal: CanalCorreo,
  panel: string,
  { acceso, lectura }: Readonly<{ acceso: AccesoSesionPanel; lectura: LecturaActiva }>,
): Promise<ResultadoPruebaAviso> {
  const prueba = await probar(canal, panel, lectura.destino);
  if (prueba.resultado !== 'enviado') {
    return { estado: 'activa', sesion: lectura.sesion, prueba, destino: resumenDe(lectura.destino) };
  }
  const destino = await verificar(almacen, acceso, lectura.destino);
  return 'estado' in destino ? destino : { estado: 'activa', sesion: lectura.sesion, prueba, destino };
}
export function conPruebaDeCorreo(
  almacen: AlmacenAvisosDestinoPanel,
  { canal, panel, ahora = Date.now }: OpcionesPrueba,
): AlmacenAvisosDestinoPanel & PruebaAvisos {
  let ultimaPrueba = Number.NEGATIVE_INFINITY;
  return {
    leerDestinoAvisosDeSesion: (acceso) => almacen.leerDestinoAvisosDeSesion(acceso),
    cambiarDestinoAvisosDeSesion: (acceso, revision, correo) =>
      almacen.cambiarDestinoAvisosDeSesion(acceso, revision, correo),
    quitarDestinoAvisosDeSesion: (acceso, revision) => almacen.quitarDestinoAvisosDeSesion(acceso, revision),
    verificarDestinoAvisosDeSesion: (acceso, revision, correo) =>
      almacen.verificarDestinoAvisosDeSesion(acceso, revision, correo),
    async enviarAvisoDePruebaDeSesion(acceso) {
      const lectura = await almacen.leerDestinoAvisosDeSesion(acceso);
      if (lectura.estado !== 'activa') {
        return lectura;
      }
      const responder = (motivo: MotivoPruebaNoEnviada): ResultadoPruebaAviso => ({
        estado: 'activa',
        sesion: lectura.sesion,
        prueba: { resultado: 'no-enviado', motivo },
        destino: resumenDe(lectura.destino),
      });
      if (!canal) {
        return responder('canal-no-configurado');
      }
      const instante = ahora();
      const conDireccion = lectura.destino.correo !== null;
      if (conDireccion && instante - ultimaPrueba < ESPERA_ENTRE_PRUEBAS_MS) {
        return responder('limite-de-pruebas');
      }
      if (conDireccion) {
        ultimaPrueba = instante;
      }
      return probarDentroDeLaSesion(almacen, canal, panel, { acceso, lectura });
    },
  };
}
export function tienePrueba(almacen: AlmacenAvisosDestinoPanel): almacen is AlmacenAvisosDestinoPanel & PruebaAvisos {
  return typeof (almacen as Partial<PruebaAvisos>).enviarAvisoDePruebaDeSesion === 'function';
}
