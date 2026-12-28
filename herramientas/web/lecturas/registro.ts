import { readFileSync } from 'node:fs';
import { IDIOMAS, type Idioma } from '../../../src/comun/idioma.ts';
import { esObjeto, esTexto } from '../../../src/comun/json.ts';

const REGISTRO = new URL('../../../datos/lecturas.json', import.meta.url);
export const NIVELES = ['empezar', 'profundizar', 'investigacion'] as const;
export const TIPOS = [
  { tipo: 'guia', segmento: 'guias' },
  { tipo: 'informe', segmento: 'informes' },
  { tipo: 'nota', segmento: 'notas' },
] as const;

export type PorIdioma = Record<Idioma, string>;

export interface Lectura {
  id: string;
  tema?: string;
  tipo: (typeof TIPOS)[number]['tipo'];
  subtipo?: PorIdioma;
  nivel: (typeof NIVELES)[number];
  fuente: string;
  idiomas: string[];
  minutos: number;
  enlace: string | null;
  enlace_ca?: string;
  fecha: { iso: string | null } & PorIdioma;
  consultado: string;
  licencia: string;
  formato?: PorIdioma;
  es: { titulo: string; resumen: string; interes: string };
  ca: { titulo: string; resumen: string; interes: string };
}

export interface Registro {
  textos: Record<string, PorIdioma>;
  temas: Record<string, PorIdioma>;
  lecturas: Lectura[];
}

export class RegistroInvalido extends Error {
  override readonly name = 'RegistroInvalido';
}

function esPorIdioma(valor: unknown): valor is PorIdioma {
  return esObjeto(valor) && IDIOMAS.every((idioma) => esTexto(valor[idioma]));
}
function esTablaPorIdioma(valor: unknown): valor is Record<string, PorIdioma> {
  return esObjeto(valor) && Object.values(valor).every(esPorIdioma);
}
function esLectura(valor: unknown): valor is Lectura {
  if (!esObjeto(valor)) {
    return false;
  }
  const { es, ca, fecha } = valor;
  const textosDe = (lengua: unknown) =>
    esObjeto(lengua) && esTexto(lengua.titulo) && esTexto(lengua.resumen) && esTexto(lengua.interes);
  const opcional = (campo: unknown, tipo: (otro: unknown) => boolean) => campo === undefined || tipo(campo);
  return (
    esTexto(valor.id) &&
    NIVELES.some((nivel) => nivel === valor.nivel) &&
    TIPOS.some(({ tipo }) => tipo === valor.tipo) &&
    [valor.fuente, valor.consultado, valor.licencia].every(esTexto) &&
    Array.isArray(valor.idiomas) &&
    valor.idiomas.every(esTexto) &&
    typeof valor.minutos === 'number' &&
    Number.isInteger(valor.minutos) &&
    valor.minutos > 0 &&
    (valor.enlace === null || esTexto(valor.enlace)) &&
    esObjeto(fecha) &&
    (fecha.iso === null || esTexto(fecha.iso)) &&
    esPorIdioma(fecha) &&
    textosDe(es) &&
    textosDe(ca) &&
    [valor.tema, valor.enlace_ca].every((campo) => opcional(campo, esTexto)) &&
    [valor.formato, valor.subtipo].every((campo) => opcional(campo, esPorIdioma))
  );
}

export function comoRegistro(valor: unknown): Registro {
  const rechazo = (que: string): RegistroInvalido => new RegistroInvalido(`datos/lecturas.json: ${que}`);
  if (!esObjeto(valor)) {
    throw rechazo('no es un objeto');
  }
  const { textos, temas, lecturas } = valor;
  if (!esTablaPorIdioma(textos)) {
    throw rechazo('«textos» debe dar cada clave en es y ca');
  }
  if (!esTablaPorIdioma(temas)) {
    throw rechazo('«temas» debe dar cada clave en es y ca');
  }
  if (!Array.isArray(lecturas)) {
    throw rechazo('«lecturas» debe ser una lista');
  }
  const mal = lecturas.find((lectura) => !esLectura(lectura));
  if (mal !== undefined) {
    throw rechazo(`la lectura ${JSON.stringify(esObjeto(mal) ? mal.id : mal)} no tiene la forma esperada`);
  }
  const ajena = (lecturas as Lectura[]).find(
    ({ idiomas }) => !idiomas.some((codigo) => codigo === 'es' || codigo === 'ca'),
  );
  if (ajena !== undefined) {
    throw rechazo(`la lectura ${JSON.stringify(ajena.id)} no se puede leer en castellano ni en catalán`);
  }
  return { textos, temas, lecturas };
}

export function leerRegistro(): Registro {
  return comoRegistro(JSON.parse(readFileSync(REGISTRO, 'utf8')));
}
