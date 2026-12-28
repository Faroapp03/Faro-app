const PREFIJO_WWW = 'www.';
const REDIRECCION_PERMANENTE = 301;

export function redireccionAlDominioPrincipal(url: URL): Response | null {
  if (!url.hostname.startsWith(PREFIJO_WWW)) {
    return null;
  }
  const principal = new URL(url);
  principal.protocol = 'https:';
  principal.hostname = url.hostname.slice(PREFIJO_WWW.length);
  return Response.redirect(principal, REDIRECCION_PERMANENTE);
}

export function respuestaDeRutaCanonica(url: URL): Response | null {
  try {
    const ruta = decodeURIComponent(url.pathname);
    if (/%[0-9a-f]{2}/i.test(ruta)) {
      return new Response(null, { status: 400 });
    }
  } catch {
    return new Response(null, { status: 400 });
  }
  return redireccionAlDominioPrincipal(url);
}
