import catalogo from './medios.json';

function tramoUnico(cabecera, total) {
  const partes = /^bytes=(\d*)-(\d*)$/i.exec(cabecera ?? '');
  if (!partes || (!partes[1] && !partes[2])) {
    return null;
  }
  const primero = partes[1] ? Number(partes[1]) : Math.max(0, total - Number(partes[2]));
  const ultimo = partes[1] && partes[2] ? Math.min(Number(partes[2]), total - 1) : total - 1;
  if (primero > ultimo) {
    return { imposible: true };
  }
  return { offset: primero, length: ultimo - primero + 1 };
}

export default {
  async fetch(request, env) {
    const ruta = new URL(request.url).pathname;
    const medio = catalogo[ruta];
    if (!medio) {
      return new Response(null, { status: 404 });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const etiqueta = `"${medio.sha256}"`;
    const headers = new Headers({
      'Content-Type': 'video/mp4',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Accept-Ranges': 'bytes',
      ETag: etiqueta,
    });
    const fallo = () => new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    const mismaVersion = !request.headers.has('If-Range') || request.headers.get('If-Range') === etiqueta;
    const tramo =
      request.method === 'GET' && mismaVersion ? tramoUnico(request.headers.get('Range'), medio.bytes) : null;
    const criterios = (request.headers.get('If-None-Match') ?? '').split(',').map((x) => x.trim().replace(/^W\//, ''));
    const verificar =
      request.method === 'HEAD' || criterios.includes(etiqueta) || criterios.includes('*') || tramo?.imposible;
    const objeto = verificar
      ? await env.VIDEOS.head(medio.key)
      : await env.VIDEOS.get(medio.key, tramo ? { range: tramo } : {});
    return responder({ request, medio, headers, etiqueta, criterios, tramo, objeto, fallo });
  },
};

const COMPLETO = 200;
const PARCIAL = 206;

function responder({ request, medio, headers, etiqueta, criterios, tramo, objeto, fallo }) {
  if (!objeto || objeto.size !== medio.bytes) {
    return fallo();
  }
  if (criterios.includes(etiqueta) || criterios.includes('*')) {
    return new Response(null, { status: 304, headers });
  }
  if (tramo?.imposible) {
    headers.set('Content-Range', `bytes */${medio.bytes}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Length', String(tramo?.length ?? medio.bytes));
  if (tramo) {
    headers.set('Content-Range', `bytes ${tramo.offset}-${tramo.offset + tramo.length - 1}/${medio.bytes}`);
  }
  return new Response(request.method === 'HEAD' ? null : objeto.body, { status: tramo ? PARCIAL : COMPLETO, headers });
}
