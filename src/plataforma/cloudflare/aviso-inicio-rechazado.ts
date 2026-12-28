import { DestinoAvisoInvalido } from '../../administracion/envio-aviso.ts';
import { RegistroAvisoFallido, type ResultadoAvisoProgramado } from '../aviso-programado.ts';

function hayDestino(destino: () => URL | undefined): boolean {
  try {
    return destino() !== undefined;
  } catch (error) {
    if (error instanceof DestinoAvisoInvalido) {
      return true;
    }
    throw error;
  }
}
export function crearAvisoInicioRechazado(
  avisar: () => Promise<ResultadoAvisoProgramado>,
  destino: () => URL | undefined,
  hayCorreo = false,
): () => Promise<void> {
  return async () => {
    try {
      if (hayCorreo || hayDestino(destino)) {
        await avisar();
      }
    } catch (error) {
      if (error instanceof RegistroAvisoFallido) {
        console.error('Faro: el envío del aviso del vigilante no se ha podido registrar.', {
          fase: 'aviso',
          origen: 'inicio-rechazado',
          envio: error.envio,
        });
        return;
      }
      console.error('Faro: el aviso del vigilante no se ha podido preparar.', {
        fase: 'aviso',
        origen: 'inicio-rechazado',
      });
    }
  };
}
