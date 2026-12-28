// título y el tipo de enlace (© Unión Europea, correspondencia EURES ESCO ↔ CO-SISPE; títulos del SEPE). Son las

import type { Datos } from '../../../../src/dominio/tipos-paquete.ts';

const ENLACES_QUE_NOMBRAN = new Set(['exacta', 'estrecha']);
const TERMINACION_SUELTA = /^(a|as|o|os)$/;
const MAX_LETRAS_SIN_SINGULAR = 3;
const CIFRAS_CNO = 4;
const SIN_SINGULAR = /(is|us|ss)$/;

export function formasCompletas(titulo: string): string[] {
  const formas = titulo
    .split('/')
    .map((forma) => forma.trim())
    .filter(Boolean);
  const larga = formas.reduce(
    (mayor, forma) => (forma.split(/\s+/).length > mayor.split(/\s+/).length ? forma : mayor),
    '',
  );
  const palabrasDeLaLarga = larga.split(/\s+/);
  const completas: string[] = [];
  for (const forma of formas) {
    const palabras = forma.split(/\s+/);
    if (TERMINACION_SUELTA.test(palabras[0] as string)) {
      continue;
    }
    completas.push(
      palabras.length === 1 && palabrasDeLaLarga.length > 1 ? [forma, ...palabrasDeLaLarga.slice(1)].join(' ') : forma,
    );
  }
  return completas;
}

function enSingular(palabra: string): string {
  if (palabra.length <= MAX_LETRAS_SIN_SINGULAR || SIN_SINGULAR.test(palabra) || !palabra.endsWith('s')) {
    return palabra;
  }
  if (/[lnrdjy]es$/.test(palabra)) {
    return palabra.slice(0, -2);
  }
  if (palabra.endsWith('ces')) {
    return `${palabra.slice(0, -'ces'.length)}z`;
  }
  return palabra.slice(0, -1);
}

export function nombreDelSepe(titulo: string): string {
  return enPluralDelSepe(titulo).split(/\s+/).filter(Boolean).map(enSingular).join(' ');
}

function enPluralDelSepe(titulo: string): string {
  return titulo
    .toLocaleLowerCase('es')
    .replace(/\([^)]*\)?/gu, ' ')
    .replace(/,?\s*excepto\b.*$/u, '')
    .replace(/,?\s*en general\b/gu, ' ')
    .replace(/\by\/o\b/gu, 'y')
    .replace(/-/gu, ' ')
    .replace(/[.,]+$/u, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

export interface DelSepe {
  nombres: string[];
  cno11: string[];
}

const sepePorDatos = new WeakMap<Datos, ReadonlyMap<string, DelSepe>>();

export function delSepe(datos: Datos): ReadonlyMap<string, DelSepe> {
  const guardado = sepePorDatos.get(datos);
  if (guardado) {
    return guardado;
  }
  const porOcupacion = new Map<string, DelSepe>();
  for (const [esco, enlaces] of Object.entries(datos.eures?.ocupaciones ?? {})) {
    const deEsta = datos.esco.ocupaciones[esco] ? deLosEnlaces(enlaces) : null;
    if (deEsta && (deEsta.nombres.length || deEsta.cno11.length)) {
      porOcupacion.set(esco, deEsta);
    }
  }
  sepePorDatos.set(datos, porOcupacion);
  return porOcupacion;
}

type Enlaces = NonNullable<Datos['eures']>['ocupaciones'][string];

function deLosEnlaces(enlaces: Enlaces): DelSepe {
  const nombres = new Set<string>();
  const cno11 = new Set<string>();
  for (const [codigo, , titulo] of enlaces.filter(([, relacion]) => ENLACES_QUE_NOMBRAN.has(relacion))) {
    nombres.add(nombreDelSepe(titulo));
    if (/^\d{4}/.test(codigo)) {
      cno11.add(codigo.slice(0, CIFRAS_CNO));
    }
  }
  nombres.delete('');
  return { nombres: [...nombres], cno11: [...cno11] };
}
