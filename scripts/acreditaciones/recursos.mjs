let recursos;

export async function cargarDatos() {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('Descompresión no disponible');
  }
  const respuesta = await fetch(new URL(import.meta.archivoDatos, import.meta.url), {
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    integrity: import.meta.integridadDatos,
  });
  if (!respuesta.ok || !respuesta.body) {
    throw new Error('Paquete no disponible');
  }
  const flujo = respuesta.body.pipeThrough(new DecompressionStream('gzip'));
  const [datos, archivos] = await new Response(flujo).json();
  recursos = archivos;
  return datos;
}

export function recurso(indice) {
  const archivo = recursos[indice];
  if (archivo === undefined) {
    throw new Error('Recurso incompleto');
  }
  return archivo;
}

export function liberarRecursos() {
  recursos = undefined;
}
