import { esObjeto } from './json.ts';

export interface Esquema {
  type?: string | string[];
  enum?: readonly unknown[];
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  items?: Esquema;
  required?: readonly string[];
  properties?: Record<string, Esquema>;
  additionalProperties?: boolean;
}

type Tipo =
  | 'null'
  | 'array'
  | 'integer'
  | 'number'
  | 'string'
  | 'boolean'
  | 'object'
  | 'undefined'
  | 'bigint'
  | 'symbol'
  | 'function';

const MAX_ERRORES = 20;

declare const tipoDelEsquema: unique symbol;

export type EsquemaDe<T> = Esquema & { readonly [tipoDelEsquema]?: T };

function anadir(errores: string[], nuevos: readonly string[]): void {
  for (const error of nuevos) {
    if (errores.length >= MAX_ERRORES) {
      return;
    }
    errores.push(error);
  }
}

function tipoDe(valor: unknown): Tipo {
  if (valor === null) {
    return 'null';
  }
  if (Array.isArray(valor)) {
    return 'array';
  }
  if (Number.isInteger(valor)) {
    return 'integer';
  }
  return typeof valor;
}

function tiposAdmitidos(esquema: Esquema): string[] {
  if (Array.isArray(esquema.type)) {
    return esquema.type;
  }
  return esquema.type ? [esquema.type] : [];
}

function tipoAceptado(tipo: Tipo, admitidos: string[]): boolean {
  if (!admitidos.length || admitidos.includes(tipo)) {
    return true;
  }
  return tipo === 'integer' && admitidos.includes('number');
}

function erroresDeTexto(valor: string, esquema: Esquema, ruta: string): string[] {
  const errores: string[] = [];
  if (esquema.minLength != null && valor.length < esquema.minLength) {
    errores.push(`${ruta}: texto demasiado corto`);
  }
  if (esquema.maxLength != null && valor.length > esquema.maxLength) {
    errores.push(`${ruta}: texto demasiado largo`);
  }
  if (esquema.pattern != null && !new RegExp(esquema.pattern, 'u').test(valor)) {
    errores.push(`${ruta}: formato no válido`);
  }
  return errores;
}

function erroresDeNumero(valor: number, esquema: Esquema, ruta: string): string[] {
  const errores: string[] = [];
  if (esquema.minimum != null && valor < esquema.minimum) {
    errores.push(`${ruta}: por debajo del mínimo`);
  }
  if (esquema.maximum != null && valor > esquema.maximum) {
    errores.push(`${ruta}: por encima del máximo`);
  }
  return errores;
}

function erroresDeLista(valor: unknown[], esquema: Esquema, ruta: string): string[] {
  const errores: string[] = [];
  if (esquema.minItems != null && valor.length < esquema.minItems) {
    errores.push(`${ruta}: pocos elementos`);
  }
  if (esquema.maxItems != null && valor.length > esquema.maxItems) {
    return [`${ruta}: demasiados elementos`];
  }
  const esquemaElemento = esquema.items;
  if (!esquemaElemento) {
    return errores;
  }
  for (const [i, elemento] of valor.entries()) {
    if (errores.length >= MAX_ERRORES) {
      break;
    }
    anadir(errores, validar(elemento, esquemaElemento, `${ruta}[${i}]`));
  }
  return errores;
}

function erroresDeObjeto(valor: Record<string, unknown>, esquema: Esquema, ruta: string): string[] {
  const errores: string[] = [];
  for (const requerida of esquema.required ?? []) {
    if (!Object.hasOwn(valor, requerida)) {
      errores.push(`${ruta}.${requerida}: falta`);
    }
  }
  const propiedades = esquema.properties ?? {};
  const entradas = Object.getOwnPropertyNames(valor).map((clave): [string, unknown] => [clave, valor[clave]]);
  for (const [clave, valorPropiedad] of entradas) {
    if (errores.length >= MAX_ERRORES) {
      break;
    }
    if (Object.hasOwn(propiedades, clave)) {
      anadir(errores, validar(valorPropiedad, propiedades[clave] as Esquema, `${ruta}.${clave}`));
    } else if (esquema.additionalProperties === false) {
      errores.push(`${ruta}.${clave}: propiedad no prevista`);
    }
  }
  return errores;
}

export function cumple<T>(valor: unknown, esquema: EsquemaDe<T>): valor is T {
  return validar(valor, esquema).length === 0;
}

export function validar(valor: unknown, esquema: Esquema, ruta = '$'): string[] {
  const admitidos = tiposAdmitidos(esquema);
  const tipo = tipoDe(valor);
  if (!tipoAceptado(tipo, admitidos)) {
    return [`${ruta}: se esperaba ${admitidos.join('|')}`];
  }
  const errores: string[] = [];
  if (esquema.enum && !esquema.enum.includes(valor)) {
    errores.push(`${ruta}: valor no permitido`);
  }
  if (typeof valor === 'string') {
    anadir(errores, erroresDeTexto(valor, esquema, ruta));
  }
  if (typeof valor === 'number') {
    anadir(errores, erroresDeNumero(valor, esquema, ruta));
  }
  if (Array.isArray(valor)) {
    anadir(errores, erroresDeLista(valor, esquema, ruta));
  }
  if (esObjeto(valor)) {
    anadir(errores, erroresDeObjeto(valor, esquema, ruta));
  }
  return errores;
}
