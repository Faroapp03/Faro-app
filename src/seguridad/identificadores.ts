import type { Limpieza } from './limpieza.ts';

const CIFRA = '(?:cero|zero|uno|una|un|u|dos|tres|cuatro|quatre|cinco|cinc|seis|sis|siete|set|ocho|vuit|nueve|nou)';

const LETRA = String.raw`\p{L}\p{M}\p{Nd}_·`;
const LOCAL_DEL_CORREO = `${LETRA}.!#$%&'*+/=?^\`{|}~-`;
function palabra(texto: string): string {
  return `(?<![${LETRA}])${texto}(?![${LETRA}])`;
}
const PUNTO = String.raw`(?:\.|\(dot\)|\[dot\]|${palabra('(?:punto|punt|dot)')})`;

const ANTES_DE_LA_ARROBA = String.raw`(?<![${LETRA}.+-])[${LETRA}+-]{1,64}(?:\s*${PUNTO}\s*[${LETRA}+-]{1,64}){0,6}`;
const ARROBA_DICHA = String.raw`(?:\(at\)|\[at\]|${palabra('(?:arroba|arrova)')})`;
const DOMINIO_CONOCIDO = palabra('(?:com|es|cat|org|net|eu|info|me|io)');

const ETIQUETAS_DEL_DOMINIO = String.raw`[${LETRA}-]{1,253}(?:\.[${LETRA}-]{1,253}){0,126}`;

const MIN_CIFRAS_DE_TARJETA = 13;
const MAX_CIFRAS_DE_TARJETA = 19;
const MIN_CIFRAS_DEL_CODIGO = 3;
const MAX_CIFRAS_DEL_CODIGO = 4;
const CIFRAS_POR_GRUPO = 4;

const PUNTO_ENTRE_GRUPOS = String.raw`(?<=(?<!\d)\d{${CIFRAS_POR_GRUPO}})\.(?=\d{${CIFRAS_POR_GRUPO}}(?!\d))`;
const SEPARADOR_DE_GRUPOS = String.raw`(?:[\p{Zs}\p{Pd}]|${PUNTO_ENTRE_GRUPOS})`;
const MARCA_DE_TELEFONO = '[teléfono eliminado]';
const PREFIJO_DE_ESPANA = String.raw`(?:(?:\+|00)\s?34[\s.-]?)?`;
const NUEVE_CIFRAS_DE_TELEFONO = String.raw`\b[6789](?:[\s.-]?\d){8}\b`;
const TELEFONO = new RegExp(
  String.raw`${PREFIJO_DE_ESPANA}(?!(?<=\b\d{4}[ -]\d{6}[ -])\d{5}[ -]\d{4}\b)${NUEVE_CIFRAS_DE_TELEFONO}`,
  'g',
);
const TELEFONO_TRAS_LAS_TARJETAS = new RegExp(`${PREFIJO_DE_ESPANA}${NUEVE_CIFRAS_DE_TELEFONO}`, 'g');
const TARJETA_ESCRITA = new RegExp(
  String.raw`(?<![\d\p{L}])` +
    String.raw`(?<tarjeta>\d(?:[ -]?\d){${MIN_CIFRAS_DE_TARJETA - 1},${MAX_CIFRAS_DE_TARJETA - 1}})(?![\d\p{L}])` +
    String.raw`(?:[ -]\d{${MIN_CIFRAS_DEL_CODIGO},${MAX_CIFRAS_DEL_CODIGO}}(?![\d\p{L}])(?![ -]\d))?`,
  'gu',
);
const SERIE_CON_FORMA_DE_TARJETA = new RegExp(
  String.raw`(?<![\d\p{L}])\d(?:${SEPARADOR_DE_GRUPOS}?\d){${MIN_CIFRAS_DE_TARJETA - 1},}(?![\d\p{L}])`,
  'gu',
);
const CIFRA_DE_LA_TARJETA = /\d/g;
const GRUPO_DE_LA_SERIE = /\d+/g;
const MARCA_DE_TARJETA = '[tarjeta eliminada]';
const MAYOR_CIFRA = 9;
const BASE_DECIMAL = 10;

interface GrupoDeCifras {
  readonly inicio: number;
  readonly fin: number;
  readonly cifras: string;
}

function doblada(cifra: number): number {
  return cifra * 2 > MAYOR_CIFRA ? cifra * 2 - MAYOR_CIFRA : cifra * 2;
}

interface SumasDeLuhn {
  readonly doblandoPares: number;
  readonly doblandoImpares: number;
  readonly leidas: number;
}
const SIN_CIFRAS: SumasDeLuhn = { doblandoPares: 0, doblandoImpares: 0, leidas: 0 };

function conLaCifra(sumas: SumasDeLuhn, cifra: number): SumasDeLuhn {
  const lugarPar = sumas.leidas % 2 === 0;
  return {
    doblandoPares: sumas.doblandoPares + (lugarPar ? doblada(cifra) : cifra),
    doblandoImpares: sumas.doblandoImpares + (lugarPar ? cifra : doblada(cifra)),
    leidas: sumas.leidas + 1,
  };
}

function cumpleLuhn(sumas: SumasDeLuhn): boolean {
  const suma = sumas.leidas % 2 === 0 ? sumas.doblandoPares : sumas.doblandoImpares;
  return suma % BASE_DECIMAL === 0;
}

function finDeLaTarjeta(grupos: readonly GrupoDeCifras[], desde: number): number {
  let sumas = SIN_CIFRAS;
  let fin = -1;
  for (let hasta = desde; hasta < grupos.length; hasta += 1) {
    for (const caracter of grupos[hasta]?.cifras ?? '') {
      sumas = conLaCifra(sumas, Number(caracter));
    }
    if (sumas.leidas > MAX_CIFRAS_DE_TARJETA) {
      return fin;
    }
    if (sumas.leidas >= MIN_CIFRAS_DE_TARJETA && cumpleLuhn(sumas)) {
      fin = hasta;
    }
  }
  return fin;
}

function quitarSiCumpleElControl(hallazgo: RegExpExecArray, marca: string): Limpieza {
  const cifras = hallazgo.groups?.tarjeta?.match(CIFRA_DE_LA_TARJETA) ?? [];
  const sumas = cifras.reduce((hechas, cifra) => conLaCifra(hechas, Number(cifra)), SIN_CIFRAS);
  return cumpleLuhn(sumas) ? { texto: marca, eliminados: 1 } : { texto: hallazgo[0], eliminados: 0 };
}

function esElCodigoFinal(grupos: readonly GrupoDeCifras[], indice: number): boolean {
  const cifras = grupos[indice]?.cifras.length ?? 0;
  return indice === grupos.length - 1 && cifras >= MIN_CIFRAS_DEL_CODIGO && cifras <= MAX_CIFRAS_DEL_CODIGO;
}

function quitarTarjetasDeLaSerie(hallazgo: RegExpExecArray, marca: string): Limpieza {
  const [serie] = hallazgo;
  const grupos: readonly GrupoDeCifras[] = Array.from(serie.matchAll(GRUPO_DE_LA_SERIE), (grupo) => ({
    inicio: grupo.index,
    fin: grupo.index + grupo[0].length,
    cifras: grupo[0],
  }));
  let texto = '';
  let copiado = 0;
  let eliminados = 0;
  let desde = 0;
  while (desde < grupos.length) {
    const fin = finDeLaTarjeta(grupos, desde);
    if (fin < 0) {
      desde += 1;
      continue;
    }
    const ultimo = esElCodigoFinal(grupos, fin + 1) ? fin + 1 : fin;
    texto += serie.slice(copiado, grupos[desde]?.inicio) + marca;
    copiado = grupos[ultimo]?.fin ?? serie.length;
    eliminados += 1;
    desde = ultimo + 1;
  }
  return { texto: texto + serie.slice(copiado), eliminados };
}

interface Sustitucion {
  readonly patron: RegExp;
  readonly marca: string;
  readonly quitarDe?: (hallazgo: RegExpExecArray, marca: string) => Limpieza;
}

function sustituir(texto: string, { patron, marca, quitarDe }: Sustitucion): Limpieza {
  let limpio = '';
  let copiado = 0;
  let eliminados = 0;
  for (const hallazgo of texto.matchAll(patron)) {
    const hecho = quitarDe === undefined ? { texto: marca, eliminados: 1 } : quitarDe(hallazgo, marca);
    limpio += texto.slice(copiado, hallazgo.index) + hecho.texto;
    copiado = hallazgo.index + hallazgo[0].length;
    eliminados += hecho.eliminados;
  }
  return { texto: limpio + texto.slice(copiado), eliminados };
}

const SUSTITUCIONES: readonly Sustitucion[] = [
  {
    patron: new RegExp(
      String.raw`(?<![${LOCAL_DEL_CORREO}])[${LOCAL_DEL_CORREO}]{1,253}@[${LETRA}-]{1,253}\.[${LETRA}.-]+`,
      'gu',
    ),
    marca: '[correo eliminado]',
  },
  {
    patron: new RegExp(
      String.raw`${ANTES_DE_LA_ARROBA}\s*${ARROBA_DICHA}\s*[${LETRA}-]{1,253}\s*${PUNTO}\s*${DOMINIO_CONOCIDO}`,
      'giu',
    ),
    marca: '[correo eliminado]',
  },
  { patron: /\bES\s?\d{2}(?:[\s-]?\d{4}){5}\b/gi, marca: '[cuenta eliminada]' },
  { patron: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, marca: '[cuenta eliminada]' },
  { patron: /\b[XYZ][\s.-]?\d{7}[\s.-]?[A-Z]\b/gi, marca: '[documento eliminado]' },
  { patron: /\b\d(?:[\s.-]?\d){7}[\s.-]?[A-HJ-NP-TV-Z]\b/gi, marca: '[documento eliminado]' },
  { patron: TELEFONO, marca: MARCA_DE_TELEFONO },
  { patron: TARJETA_ESCRITA, marca: MARCA_DE_TARJETA, quitarDe: quitarSiCumpleElControl },
  { patron: SERIE_CON_FORMA_DE_TARJETA, marca: MARCA_DE_TARJETA, quitarDe: quitarTarjetasDeLaSerie },
  { patron: TELEFONO_TRAS_LAS_TARJETAS, marca: MARCA_DE_TELEFONO },
  { patron: new RegExp(`\\b${CIFRA}(?:[\\s,.-]+${CIFRA}){6,}\\b`, 'gi'), marca: MARCA_DE_TELEFONO },
  {
    patron: new RegExp(String.raw`\b(?:https?:\/\/|www\.)[${LETRA}.-]{1,253}\.\p{L}{2,63}\/[^\s,;)]+`, 'giu'),
    marca: '[enlace eliminado]',
  },
  {
    patron: new RegExp(
      String.raw`(?<![${LETRA}.-])\.?${ETIQUETAS_DEL_DOMINIO}\.(?:com|es|cat|org|net|eu)\/[^\s,;)]+`,
      'giu',
    ),
    marca: '[enlace eliminado]',
  },
  { patron: /(?<![\w.])@[A-Za-z0-9_]{3,}\b/g, marca: '[usuario eliminado]' },
];

const ANUNCIOS_DE_CUENTA: readonly string[] = [
  'iban',
  'n[uú]mero de cuenta',
  'cuenta bancaria',
  'compte bancari',
  'n[uú]mero de compte',
  'n[uú]mero de tarjeta',
  'n[uú]mero de targeta',
];
const CONTEXTO_CUENTA = new RegExp(String.raw`\b(${ANUNCIOS_DE_CUENTA.join('|')})\b[^.\n]{0,160}`, 'gi');
const ES_Y_CONTROL = /\bES\s?\d{2}\b/i;
const GRUPO_DE_CUENTA = /\b(?:[A-Z]{2}\s?)?\d[\d\s-]{2,}\d\b/gi;
const UNA_CIFRA = /\d/g;
const MIN_CIFRAS_CUENTA = 16;

const MARCA_DE_AFILIACION = '[número de la Seguridad Social eliminado]';

const ANUNCIOS_DE_AFILIACION: readonly string[] = [
  String.raw`seguridad\s+social`,
  String.raw`seguretat\s+social`,
  String.raw`n[uú]mero\s+de\s+afiliaci[oó]n`,
  String.raw`n[uú]mero\s+d['’]afiliaci[oó]`,
  'nuss',
  'nss',
  'naf',
];
const CONTEXTO_AFILIACION = new RegExp(
  String.raw`(?<!\p{L})(?:${ANUNCIOS_DE_AFILIACION.join('|')})(?!\p{L})(?:[^.\n]|\.(?=\d)){0,80}`,
  'giu',
);
const GRUPO_DE_CIFRAS = /(?<!\d)\d(?:[\s/.-]?\d){9,11}(?!\d)/g;
const CON_FORMA_DE_AFILIACION = /(?<![\d\p{L}])(\d{2})[\s/.-]?(\d{7,8})[\s/.-]?(\d{2})(?![\d\p{L}])/gu;

const PRIMERA_PROVINCIA = 1;
const ULTIMA_PROVINCIA = 53;
const NUMERO_CORTO = 10_000_000;
const NUMERO_LARGO = 100_000_000;
const MODULO_DE_CONTROL = 97;

function esNumeroDeAfiliacion(provincia: string, numero: string, control: string): boolean {
  const codigo = Number(provincia);
  if (codigo < PRIMERA_PROVINCIA || codigo > ULTIMA_PROVINCIA) {
    return false;
  }
  const cifras = Number(numero);
  const base = codigo * (cifras < NUMERO_CORTO ? NUMERO_CORTO : NUMERO_LARGO) + cifras;
  return base % MODULO_DE_CONTROL === Number(control);
}

function limpiarTramoDeCuenta(tramo: string): Limpieza {
  const cifras = (tramo.match(UNA_CIFRA) ?? []).length;
  if (!ES_Y_CONTROL.test(tramo) && cifras < MIN_CIFRAS_CUENTA) {
    return { texto: tramo, eliminados: 0 };
  }
  const limpio = tramo.replace(GRUPO_DE_CUENTA, '[cifras eliminadas]');
  return { texto: limpio, eliminados: limpio === tramo ? 0 : 1 };
}

export function quitarCuentasAnunciadas(texto: string): Limpieza {
  let eliminados = 0;
  const limpio = texto.replace(CONTEXTO_CUENTA, (tramo) => {
    const tramoLimpio = limpiarTramoDeCuenta(tramo);
    eliminados += tramoLimpio.eliminados;
    return tramoLimpio.texto;
  });
  return { texto: limpio, eliminados };
}

export function quitarIdentificadores(texto: string): Limpieza {
  return SUSTITUCIONES.reduce(
    (hecho, sustitucion) => {
      const siguiente = sustituir(hecho.texto, sustitucion);
      return { texto: siguiente.texto, eliminados: hecho.eliminados + siguiente.eliminados };
    },
    { texto, eliminados: 0 },
  );
}

export function quitarNumerosDeAfiliacion(texto: string): Limpieza {
  let eliminados = 0;
  const marcar = (): string => {
    eliminados += 1;
    return MARCA_DE_AFILIACION;
  };
  const trasContexto = texto.replace(CONTEXTO_AFILIACION, (tramo) => tramo.replace(GRUPO_DE_CIFRAS, marcar));
  const limpio = trasContexto.replace(
    CON_FORMA_DE_AFILIACION,
    (numero, provincia: string, cifras: string, control: string) =>
      esNumeroDeAfiliacion(provincia, cifras, control) ? marcar() : numero,
  );
  return { texto: limpio, eliminados };
}
