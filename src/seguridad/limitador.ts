import { MS_POR_MINUTO } from '../comun/tiempo.ts';

export type Limitador = (cliente: string) => boolean | Promise<boolean>;

export interface Limitadores {
  readonly lecturas?: Limitador;
}

export const PERSONAS_POR_AULA = 30;
export const VENTANA_LIMITADOR_MS = 10 * MS_POR_MINUTO;
const PETICIONES_POR_DEFECTO = 60;
const MAX_LECTURAS_POR_RED = 1800;
const GRUPOS_IPV6 = 8;
const GRUPOS_PREFIJO = 4;
const BASE_HEXADECIMAL = 16;
const MAX_CLIENTES_POR_LIMITADOR = 20_000;
export const BARRIDOS_FORZADOS_POR_VENTANA = 10;
const GRUPO_IPV6 = /^[0-9a-f]{1,4}$/;
const FINAL_IPV4 = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/;
const BITS_POR_OCTETO = 8;
const OCTETO = 0xff;
const GRUPOS_CERO_IPV4_MAPEADA = 5;
const MARCADOR_IPV4_MAPEADA = 0xffff;
const INICIO_IPV4_MAPEADA = GRUPOS_CERO_IPV4_MAPEADA + 1;

function gruposIpv6(direccion: string): string[] | null {
  const partes = direccion.split('::');
  if (partes.length > 2) {
    return null;
  }
  const [inicio = [], final = null] = partes.map((parte) => (parte ? parte.split(':') : []));
  const ceros = final === null ? 0 : GRUPOS_IPV6 - inicio.length - final.length;
  if (final !== null && ceros < 1) {
    return null;
  }
  const grupos = [...inicio, ...Array<string>(ceros).fill('0'), ...(final ?? [])];
  if (grupos.length !== GRUPOS_IPV6 || !grupos.every((grupo) => GRUPO_IPV6.test(grupo))) {
    return null;
  }
  return grupos;
}

export function claveDeRed(ip: string): string {
  const direccion = ip.trim().toLowerCase().split('%')[0] ?? '';
  if (!direccion.includes(':')) {
    return direccion;
  }
  const finalIpv4 = direccion.match(FINAL_IPV4);
  let paraGrupos = direccion;
  if (finalIpv4) {
    const octetos = (finalIpv4[2] ?? '').split('.').map(Number);
    if (octetos.some((octeto) => octeto > OCTETO)) {
      return direccion;
    }
    const [a = 0, b = 0, c = 0, d = 0] = octetos;
    paraGrupos = `${finalIpv4[1]}${((a << BITS_POR_OCTETO) | b).toString(BASE_HEXADECIMAL)}:${((c << BITS_POR_OCTETO) | d).toString(BASE_HEXADECIMAL)}`;
  }
  const grupos = gruposIpv6(paraGrupos);
  if (!grupos) {
    return direccion;
  }
  const numeros = grupos.map((grupo) => Number.parseInt(grupo, BASE_HEXADECIMAL));
  if (
    numeros.slice(0, GRUPOS_CERO_IPV4_MAPEADA).every((grupo) => grupo === 0) &&
    numeros[GRUPOS_CERO_IPV4_MAPEADA] === MARCADOR_IPV4_MAPEADA
  ) {
    return numeros
      .slice(INICIO_IPV4_MAPEADA)
      .flatMap((grupo) => [grupo >>> BITS_POR_OCTETO, grupo & OCTETO])
      .join('.');
  }
  const prefijo = grupos
    .slice(0, GRUPOS_PREFIJO)
    .map((grupo) => Number.parseInt(grupo, BASE_HEXADECIMAL).toString(BASE_HEXADECIMAL));
  return `${prefijo.join(':')}::/64`;
}

export function crearLimitador(
  max: number = PETICIONES_POR_DEFECTO,
  ventanaMs: number = VENTANA_LIMITADOR_MS,
  ahora: () => number = () => Date.now(),
  maxClientes: number = MAX_CLIENTES_POR_LIMITADOR,
): Limitador {
  if (!Number.isFinite(ventanaMs) || ventanaMs <= 0) {
    throw new RangeError('La ventana del limitador debe ser finita y mayor que cero.');
  }
  const marcasPorCliente = new Map<string, number[]>();
  let ultimoBarrido = ahora();
  let ultimoBarridoForzado = Number.NEGATIVE_INFINITY;
  const barrer = (instante: number): void => {
    for (const [cliente, marcas] of marcasPorCliente) {
      if (!marcas.some((marca) => instante - marca < ventanaMs)) {
        marcasPorCliente.delete(cliente);
      }
    }
    ultimoBarrido = instante;
  };
  const cabeOtroCliente = (instante: number): boolean => {
    if (marcasPorCliente.size < maxClientes) {
      return true;
    }
    if (instante - ultimoBarridoForzado < ventanaMs / BARRIDOS_FORZADOS_POR_VENTANA) {
      return false;
    }
    ultimoBarridoForzado = instante;
    barrer(instante);
    return marcasPorCliente.size < maxClientes;
  };
  return (cliente) => {
    const instante = ahora();
    if (instante - ultimoBarrido >= ventanaMs) {
      barrer(instante);
    }
    if (!(marcasPorCliente.has(cliente) || cabeOtroCliente(instante))) {
      return false;
    }
    const recientes = (marcasPorCliente.get(cliente) ?? []).filter((marca) => instante - marca < ventanaMs);
    const admitida = recientes.length < max;
    if (admitida) {
      recientes.push(instante);
    }
    marcasPorCliente.set(cliente, recientes);
    return admitida;
  };
}

export function crearLimitadores(ahora: () => number = () => Date.now()): Required<Limitadores> {
  return { lecturas: crearLimitador(MAX_LECTURAS_POR_RED, VENTANA_LIMITADOR_MS, ahora) };
}
