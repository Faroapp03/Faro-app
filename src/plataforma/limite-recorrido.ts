import { type IdentificadoresLimite, VENTANA_MS } from './acceso-publico/limite-continuo-sqlite.ts';

const PERIODO_HUELLA_MS = VENTANA_MS;

const MIN_CLAVE_BYTES = 32;
const LONGITUD_IP_MAXIMA = 45;
const PARTES_IPV4 = 4;
const GRUPOS_IPV6 = 8;
const GRUPOS_RED_IPV6 = 4;
const GRUPOS_PREFIJO_IPV6 = 3;
const OCTETOS_PREFIJO_IPV4 = 3;
const OCTETO_MAXIMO = 255;
const BASE_HEXADECIMAL = 16;
const CODIFICADOR_LIMITE = new TextEncoder();
function ipValida(ip: string): boolean {
  if (!ip || ip.length > LONGITUD_IP_MAXIMA || /[^0-9a-f:.]/i.test(ip)) {
    return false;
  }
  if (ip.includes(':')) {
    try {
      return new URL(`http://[${ip}]/`).hostname.startsWith('[');
    } catch (error) {
      if (!(error instanceof TypeError)) {
        throw error;
      }
      return false;
    }
  }
  const partes = ip.split('.');
  return (
    partes.length === PARTES_IPV4 &&
    partes.every((parte) => /^(0|[1-9]\d{0,2})$/.test(parte) && Number(parte) <= OCTETO_MAXIMO)
  );
}
function entrada(peticion: Request, secreto: unknown, ahora: number): { ip: string; clave: string } {
  const ip = peticion.headers.get('cf-connecting-ip') ?? '';
  if (
    !ipValida(ip) ||
    typeof secreto !== 'string' ||
    new TextEncoder().encode(secreto).length < MIN_CLAVE_BYTES ||
    !Number.isSafeInteger(ahora) ||
    ahora < 0
  ) {
    throw new Error('Límite de recorrido no disponible');
  }
  return { ip, clave: secreto };
}

function importarClaveLimite(secreto: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', CODIFICADOR_LIMITE.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
}

async function firmar(firma: CryptoKey, mensaje: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', firma, CODIFICADOR_LIMITE.encode(mensaje)));
  return Array.from(bytes, (byte) => byte.toString(BASE_HEXADECIMAL).padStart(2, '0')).join('');
}

function mensajeDeLimiteFijo(ip: string, ahora: number): string {
  return `faro/limite-recorrido/v1:${Math.floor(ahora / VENTANA_MS)}:${ip}`;
}

export async function huellaLimiteRecorrido(peticion: Request, secreto: unknown, ahora = Date.now()): Promise<string> {
  const { ip, clave } = entrada(peticion, secreto, ahora);
  return firmar(await importarClaveLimite(clave), mensajeDeLimiteFijo(ip, ahora));
}

function redDeIp(ip: string): string {
  if (!ip.includes(':')) {
    return ip;
  }
  const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  if (canonical.startsWith('::ffff:')) {
    const partes = canonical.slice('::ffff:'.length).split(':');
    if (partes.length !== 2) {
      throw new Error('Dirección no válida');
    }
    const alta = Number.parseInt(partes[0] ?? '', BASE_HEXADECIMAL);
    const baja = Number.parseInt(partes[1] ?? '', BASE_HEXADECIMAL);
    return [alta >>> 8, alta & 255, baja >>> 8, baja & 255].join('.');
  }
  const mitades = canonical.split('::');
  const izquierda = mitades[0] ? mitades[0].split(':') : [];
  const derecha = mitades[1] ? mitades[1].split(':') : [];
  const ceros = mitades.length === 2 ? Array(GRUPOS_IPV6 - izquierda.length - derecha.length).fill('0') : [];
  const grupos = [...izquierda, ...ceros, ...derecha];
  if (grupos.length !== GRUPOS_IPV6) {
    throw new Error('Dirección no válida');
  }
  return `${grupos
    .slice(0, GRUPOS_RED_IPV6)
    .map((grupo) => grupo.padStart(GRUPOS_RED_IPV6, '0'))
    .join(':')}::/64`;
}

function prefijoDeRed(red: string): string {
  if (red.endsWith('::/64')) {
    return `${red.split(':').slice(0, GRUPOS_PREFIJO_IPV6).join(':')}::/48`;
  }
  return `${red.split('.').slice(0, OCTETOS_PREFIJO_IPV4).join('.')}.0/24`;
}

const VECINOS = [-1, 1, -2];

export async function huellasPorPeriodo(
  peticion: Request,
  secreto: unknown,
  ahora = Date.now(),
  alcance: 'red' | 'prefijo' = 'red',
) {
  const { ip, clave } = entrada(peticion, secreto, ahora);
  return huellasPorPeriodoFirmadas(ip, ahora, alcance, await importarClaveLimite(clave));
}

async function huellasPorPeriodoFirmadas(ip: string, ahora: number, alcance: 'red' | 'prefijo', firma: CryptoKey) {
  const red = alcance === 'red' ? redDeIp(ip) : prefijoDeRed(redDeIp(ip));
  const periodo = Math.floor(ahora / PERIODO_HUELLA_MS);
  const proposito = alcance === 'red' ? 'v3' : 'v3-prefijo';
  const huella = (n: number) => firmar(firma, `faro/limite-recorrido/${proposito}:${n}:${red}`);
  return {
    actual: await huella(periodo),
    vecinas: await Promise.all(
      VECINOS.map((desvio) => periodo + desvio)
        .filter((n) => n >= 0)
        .map(huella),
    ),
  };
}

export async function huellaEstableV2(peticion: Request, secreto: unknown): Promise<string> {
  const { ip, clave } = entrada(peticion, secreto, 0);
  return firmar(await importarClaveLimite(clave), mensajeDeLimiteEstable(ip));
}

function mensajeDeLimiteEstable(ip: string): string {
  return `faro/limite-recorrido/v2:${redDeIp(ip)}`;
}

export async function identificadoresLimiteRecorrido(
  peticion: Request,
  secreto: unknown,
  ahora = Date.now(),
): Promise<IdentificadoresLimite> {
  const { ip, clave } = entrada(peticion, secreto, ahora);
  return identificadoresFirmadosDeLimite(ip, ahora, await importarClaveLimite(clave));
}

async function identificadoresFirmadosDeLimite(
  ip: string,
  ahora: number,
  firma: CryptoKey,
): Promise<IdentificadoresLimite> {
  const { actual, vecinas } = await huellasPorPeriodoFirmadas(ip, ahora, 'red', firma);
  const prefijo = await huellasPorPeriodoFirmadas(ip, ahora, 'prefijo', firma);
  const estable = await firmar(firma, mensajeDeLimiteEstable(ip));
  const v1 = await firmar(firma, mensajeDeLimiteFijo(ip, ahora));
  const v1Anterior = ahora >= VENTANA_MS ? await firmar(firma, mensajeDeLimiteFijo(ip, ahora - VENTANA_MS)) : null;
  return {
    clave: actual,
    recientes: [...vecinas, estable],
    anteriores: v1Anterior ? [v1, v1Anterior] : [v1],
    prefijo: { clave: prefijo.actual, recientes: prefijo.vecinas },
  };
}

export async function prepararIdentificadoresLimiteRecorrido(peticion: Request, secreto: unknown, ahora: number) {
  const { ip, clave } = entrada(peticion, secreto, ahora);
  const firma = await importarClaveLimite(clave);
  return {
    identificadores: await identificadoresFirmadosDeLimite(ip, ahora, firma),
    firmar: (mensaje: string) => firmar(firma, mensaje),
  };
}
