const ACEPTA_HTML = /(?:^|,)\s*text\/html(?:\s*[;,]|$)/i;

export interface PeticionLeida {
  readonly method: string;
  readonly headers: Pick<Headers, 'get'>;
}

export function esNavegacion(peticion: Pick<PeticionLeida, 'headers'>): boolean {
  const modo = peticion.headers.get('sec-fetch-mode');
  const destino = peticion.headers.get('sec-fetch-dest');
  if (modo === 'navigate' || destino === 'document') {
    return true;
  }
  const reenviada = (modo === null || modo === 'same-origin') && (destino === null || destino === 'empty');
  return reenviada && ACEPTA_HTML.test(peticion.headers.get('accept') ?? '');
}

export function esCargaDePagina(peticion: PeticionLeida): boolean {
  return peticion.method === 'GET' && esNavegacion(peticion);
}
