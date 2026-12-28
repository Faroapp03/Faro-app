import { INVISIBLES } from '../comun/legible.ts';
import { quitarDirecciones } from './direcciones.ts';
import { quitarEmpresas } from './empresas.ts';
import { quitarCuentasAnunciadas, quitarIdentificadores, quitarNumerosDeAfiliacion } from './identificadores.ts';
import type { Limpieza } from './limpieza.ts';
import {
  quitarNombresDeLaLista,
  quitarNombresDeLosPatrones,
  quitarNombresDeOtrasPersonas,
} from './nombres-de-persona.ts';

const SELECTORES_Y_ETIQUETAS = /[\p{Variation_Selector}\u{e0000}-\u{e007f}]/gu;
const FUERA_DEL_LATINO = /[\u0250-\u{10ffff}]/gu;
const SOLO_LETRAS = /^\p{L}+$/u;
const CIFRA_DECIMAL = /^\p{Nd}$/u;
const CIFRA_ARABIGA = /^[0-9]$/;

function esVarianteTipografica(caracter: string, normalizado: string): boolean {
  if (normalizado === caracter) {
    return false;
  }
  return SOLO_LETRAS.test(normalizado) || (CIFRA_DECIMAL.test(caracter) && CIFRA_ARABIGA.test(normalizado));
}

function normalizarVariantesTipograficas(texto: string): string {
  return texto.replace(FUERA_DEL_LATINO, (caracter) => {
    const normalizado = caracter.normalize('NFKC');
    return esVarianteTipografica(caracter, normalizado) ? normalizado : caracter;
  });
}

const PAREJAS_QUE_IMITAN =
  'аa еe оo рp сc уy хx іi јj ѕs һh ԁd ԛq ԝw ӏl АA ВB СC ЕE НH ІI ЈJ КK МM ОO РP ЅS ТT ХX УY ԚQ ԜW ӀI ' +
  'οo αa νv ιi ρp υu ΑA ΒB ΕE ΖZ ΗH ΙI ΚK ΜM ΝN ΟO ΡP ΤT ΥY ΧX';
const LATINA_QUE_IMITA: ReadonlyMap<string, string> = new Map(
  PAREJAS_QUE_IMITAN.split(' ').map((pareja): [string, string] => [pareja.slice(0, 1), pareja.slice(1)]),
);
const PALABRA = /[\p{L}\p{M}]+/gu;
const LETRA_LATINA = /\p{Script=Latin}/u;
const LETRA_CIRILICA_O_GRIEGA = /[\p{Script=Cyrillic}\p{Script=Greek}]/gu;

function plegarLetrasQueImitan(texto: string): string {
  return texto.replace(PALABRA, (palabra) => {
    LETRA_CIRILICA_O_GRIEGA.lastIndex = 0;
    if (!LETRA_LATINA.test(palabra) || !LETRA_CIRILICA_O_GRIEGA.test(palabra)) {
      return palabra;
    }
    return palabra.replace(LETRA_CIRILICA_O_GRIEGA, (letra) => LATINA_QUE_IMITA.get(letra) ?? letra);
  });
}

function comoSeBusca(texto: string): string {
  const sinOcultos = texto.replace(INVISIBLES, '').replace(SELECTORES_Y_ETIQUETAS, '').normalize('NFC');
  return plegarLetrasQueImitan(normalizarVariantesTipograficas(sinOcultos)).normalize('NFC');
}

const LIMPIEZAS_EN_ORDEN: readonly ((texto: string) => Limpieza)[] = [
  quitarCuentasAnunciadas,
  quitarNumerosDeAfiliacion,
  quitarIdentificadores,
  quitarDirecciones,
  quitarEmpresas,
  quitarNombresDeLosPatrones,
  quitarNombresDeLaLista,
  quitarNombresDeOtrasPersonas,
];

function enOrden(texto: string, limpiezas: readonly ((texto: string) => Limpieza)[]): Limpieza {
  return limpiezas.reduce(
    (hecho, limpiar) => {
      const siguiente = limpiar(hecho.texto);
      return { texto: siguiente.texto, eliminados: hecho.eliminados + siguiente.eliminados };
    },
    { texto, eliminados: 0 },
  );
}

export function limpiarDatosPersonales(texto: string): Limpieza {
  return enOrden(comoSeBusca(texto), LIMPIEZAS_EN_ORDEN);
}
