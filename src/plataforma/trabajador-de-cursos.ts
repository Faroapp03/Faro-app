import { comprobarMotor, esAusencia, FalloDelMotor, mensajeDe } from './motor-de-cursos.ts';
import {
  aplicarOperacion,
  esGuardado,
  esOrigen,
  type MensajeAlTrabajador,
  type MensajeDelTrabajador,
} from './operaciones-de-cursos.ts';

export interface PlataformaDelTrabajador {
  readonly importar: () => Promise<object>;
  readonly enviar: (mensaje: MensajeDelTrabajador) => void;
}

function exigirArgumentosFactuales(mensaje: Extract<MensajeAlTrabajador, { tipo: 'operacion' }>): void {
  if ('guardarEn' in mensaje || mensaje.argumentos.some(esOrigen) || mensaje.argumentos.some(esGuardado)) {
    throw new Error('Las consultas factuales no aceptan referencias de recursos o archivos');
  }
}

export function iniciarTrabajadorDeCursos({
  importar,
  enviar,
}: PlataformaDelTrabajador): (mensaje: MensajeAlTrabajador) => Promise<void> {
  const guardados = new Map<string, unknown>();
  const motor = Promise.resolve()
    .then(importar)
    .then(comprobarMotor)
    .then(
      (cargado) => {
        enviar({ tipo: 'listo' });
        return cargado;
      },
      (error: unknown) => {
        const ausente = error instanceof FalloDelMotor ? error.motivo === 'ausente' : esAusencia(error);
        enviar({ tipo: 'sin-motor', motivo: ausente ? 'ausente' : 'averiado', detalle: mensajeDe(error) });
        return null;
      },
    );
  return async (mensaje) => {
    if (mensaje.tipo === 'guardar') {
      guardados.set(mensaje.clave, mensaje.valor);
      return;
    }
    const { id } = mensaje;
    try {
      const cargado = await motor;
      if (cargado === null) {
        throw new Error('el motor de cursos no se ha cargado');
      }
      if (mensaje.datos !== null && !guardados.has(mensaje.datos)) {
        throw new Error('El trabajador no tiene los datos de esta consulta');
      }
      exigirArgumentosFactuales(mensaje);
      const datos = mensaje.datos === null ? undefined : guardados.get(mensaje.datos);
      const argumentos = mensaje.argumentos;
      const valor = await aplicarOperacion(cargado, mensaje.nombre, datos, argumentos);
      enviar({ tipo: 'hecho', id, valor });
    } catch (error) {
      enviar({ tipo: 'fallo', id, detalle: mensajeDe(error) });
    }
  };
}
