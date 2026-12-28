import { MAX_RELATO } from '../../src/seguridad/limites.ts';
import { urlDeGuion } from '../confianza.js';

const ESPERA_MS = 15_000;
const REPOSO_MS = 60_000;
let hilo;
let listo = false;
let enCurso = null;
let secuencia = 0;
let reposo;
const pendientes = new Map();
const error = (nombre) => new DOMException('Buscador local de ocupaciones', nombre);

function terminar(id, fallo, filas) {
  const solicitud = pendientes.get(id);
  if (!solicitud) {
    return;
  }
  pendientes.delete(id);
  clearTimeout(solicitud.plazo);
  solicitud.signal?.removeEventListener('abort', solicitud.cancelar);
  if (fallo) {
    solicitud.rechazar(fallo);
  } else {
    solicitud.resolver(filas);
  }
  if (hilo && !pendientes.size) {
    clearTimeout(reposo);
    reposo = setTimeout(cerrar, REPOSO_MS);
  }
}

function detener(nombre) {
  clearTimeout(reposo);
  hilo?.terminate();
  hilo = undefined;
  listo = false;
  enCurso = null;
  for (const id of pendientes.keys()) {
    terminar(id, error(nombre));
  }
}

export function cerrar() {
  detener('AbortError');
}

function despachar() {
  if (!listo || enCurso !== null || !pendientes.size) {
    return;
  }
  const [id, solicitud] = pendientes.entries().next().value;
  enCurso = id;
  try {
    hilo.postMessage({ id, texto: solicitud.texto, idioma: solicitud.idioma });
  } catch {
    detener('OperationError');
  }
}

function crearHilo() {
  const actual = new Worker(urlDeGuion(new URL(import.meta.archivoHilo, import.meta.url)), {
    type: 'module',
    name: 'Faro · Ocupaciones',
  });
  actual.onerror = () => {
    if (hilo === actual) {
      detener('NotSupportedError');
    }
  };
  actual.onmessageerror = actual.onerror;
  actual.onmessage = ({ data }) => {
    if (hilo !== actual) {
      return;
    }
    if (data.listo) {
      listo = true;
    } else if (data.id === enCurso) {
      enCurso = null;
      terminar(data.id, data.error ? error('OperationError') : null, data.resultados);
    } else {
      detener('NotSupportedError');
      return;
    }
    despachar();
  };
  return actual;
}

export async function buscar(texto, idioma = 'es', { signal, timeoutMs = ESPERA_MS } = {}) {
  if (signal?.aborted) {
    throw error('AbortError');
  }
  if (typeof texto !== 'string' || (idioma !== 'es' && idioma !== 'ca')) {
    return [];
  }
  const entrada = texto.slice(0, MAX_RELATO);
  if (!entrada.trim()) {
    return [];
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw error('TimeoutError');
  }
  clearTimeout(reposo);
  try {
    hilo ??= crearHilo();
  } catch {
    throw error('NotSupportedError');
  }
  const id = ++secuencia;
  return new Promise((resolver, rechazar) => {
    const cancelar = () => terminar(id, error('AbortError'));
    const plazo = setTimeout(
      () => {
        if (!listo || enCurso === id || (enCurso !== null && !pendientes.has(enCurso))) {
          detener('TimeoutError');
        } else {
          terminar(id, error('TimeoutError'));
        }
      },
      Math.min(timeoutMs, REPOSO_MS),
    );
    pendientes.set(id, { texto: entrada, idioma, signal, cancelar, plazo, resolver, rechazar });
    signal?.addEventListener('abort', cancelar, { once: true });
    despachar();
  });
}
