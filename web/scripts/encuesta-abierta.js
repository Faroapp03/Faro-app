const PLAZO_ESTADO_MS = 3000;
const MARCA = 'faro-encuesta-abierta';
const REGISTRADA = 200;
const SOLICITUD_INCORRECTA = 400;
const OCULTA = 403;
const DEMASIADOS_ENVIOS = 429;
const RECHAZOS = new Set([SOLICITUD_INCORRECTA, OCULTA, DEMASIADOS_ENVIOS]);
export const ENLACE_ENCUESTA_ABIERTA = 'encuesta.html?modo=abierta';

export async function consultarEncuestaAbierta() {
  try {
    const respuesta = await fetch('/encuesta/estado-abierta', {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(PLAZO_ESTADO_MS),
    });
    return respuesta.ok && (await respuesta.json())?.disponible === true;
  } catch {
    return false;
  }
}

export function estadoEncuestaAbierta() {
  try {
    const marca = localStorage.getItem(MARCA);
    if (marca === 'enviada' || marca === 'pendiente') {
      return marca;
    }
    return navigator.locks ? 'disponible' : 'sin-almacenamiento';
  } catch {
    return 'sin-almacenamiento';
  }
}

/**
 * @param {() => Promise<number>} enviar
 * @returns {Promise<number|'enviada'|'pendiente'|'sin-almacenamiento'>}
 */
export async function enviarEncuestaAbierta(enviar) {
  try {
    return await navigator.locks.request(MARCA, async () => {
      const estado = estadoEncuestaAbierta();
      if (estado !== 'disponible') {
        return estado;
      }
      localStorage.setItem(MARCA, 'pendiente');
      try {
        const resultado = await enviar();
        if (resultado === REGISTRADA) {
          localStorage.setItem(MARCA, 'enviada');
          return resultado;
        }
        if (RECHAZOS.has(resultado)) {
          localStorage.removeItem(MARCA);
          return resultado;
        }
      } catch {}
      return 'pendiente';
    });
  } catch {
    return 'sin-almacenamiento';
  }
}
