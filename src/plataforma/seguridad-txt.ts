import type { VariablesDelEntorno } from '../comun/entorno.ts';
import { ESTADO_HTTP } from '../comun/estados-http.ts';
import { diaUtc } from '../comun/tiempo.ts';

export const RUTA_SECURITY_TXT = '/.well-known/security.txt';
export const CADUCA_POR_DEFECTO = '2027-10-01T00:00:00.000Z';
const IDIOMAS = 'es, ca, en';

export interface DatosDeSeguridad {
  readonly contacto: string;
  readonly politica: string | null;
  readonly caduca: string;
}

const CONTACTO_MAILTO = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ESPACIO = /\s/;

function direccionValida(valor: string | undefined, admiteCorreo: boolean): string | null {
  const texto = valor?.trim() ?? '';
  if (admiteCorreo && CONTACTO_MAILTO.test(texto)) {
    return texto;
  }
  try {
    return new URL(texto).protocol === 'https:' && !ESPACIO.test(texto) ? texto : null;
  } catch {
    return null;
  }
}

const FECHA_CON_ZONA = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

function fechaValida(valor: string | undefined): string | null {
  const texto = valor?.trim() ?? '';
  const dia = FECHA_CON_ZONA.exec(texto)?.[1];
  if (!dia) {
    return null;
  }
  const calendario = new Date(`${dia}T00:00:00.000Z`);
  if (Number.isNaN(calendario.getTime()) || diaUtc(calendario.getTime()) !== dia) {
    return null;
  }
  const fecha = new Date(texto === dia ? `${dia}T00:00:00.000Z` : texto);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
}

export function datosDeSeguridad(variables: VariablesDelEntorno, ahora: number = Date.now()): DatosDeSeguridad | null {
  const contacto = direccionValida(variables.FARO_SEGURIDAD_CONTACTO, true);
  if (!contacto) {
    return null;
  }
  const politicaIndicada = variables.FARO_SEGURIDAD_POLITICA?.trim();
  const fechaIndicada = variables.FARO_SEGURIDAD_CADUCA?.trim();
  const politica = direccionValida(politicaIndicada, false);
  const caduca = fechaIndicada ? fechaValida(fechaIndicada) : CADUCA_POR_DEFECTO;
  if ((politicaIndicada && !politica) || !caduca || Date.parse(caduca) <= ahora) {
    return null;
  }
  return { contacto, politica, caduca };
}

export function textoDeSecurityTxt(datos: DatosDeSeguridad, origen: string): string {
  const lineas = [
    `Contact: ${datos.contacto}`,
    `Expires: ${datos.caduca}`,
    ...(datos.politica ? [`Policy: ${datos.politica}`] : []),
    `Preferred-Languages: ${IDIOMAS}`,
    `Canonical: ${origen}${RUTA_SECURITY_TXT}`,
  ];
  return `${lineas.join('\n')}\n`;
}

export function respuestaDeSecurityTxt(datos: DatosDeSeguridad | null, origen: string): Response {
  if (!datos) {
    return new Response(null, { status: ESTADO_HTTP.noEncontrado, headers: { 'cache-control': 'no-store' } });
  }
  return new Response(textoDeSecurityTxt(datos, origen), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' },
  });
}
