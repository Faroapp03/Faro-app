import { aBase64Url, deBase64Url } from '../../comun/base64url.js';
import { cumple, type EsquemaDe } from '../../comun/esquema.ts';
import { MS_POR_SEGUNDO } from '../../comun/tiempo.ts';
import { type SecretoDeFirma, subclaveDe } from '../../seguridad/firma.ts';
import { AMBITO_DE_LECTURA, RUTA_CONSULTAS, RUTA_SOCIOS, VIDA_DEL_TOKEN_S } from './metadatos.ts';
import { CARACTERES_DE_LA_CREDENCIAL, type SocioAutenticado } from './registro.ts';

export { AMBITO_DE_LECTURA, TIPO_DE_TOKEN, VIDA_DEL_TOKEN_S } from './metadatos.ts';

const MAX_TOKEN_CARACTERES = 2048;
const JTI_BYTES = 16;
const HMAC_BYTES = 32;
const MARGEN_DEL_RELOJ_S = 60;
const PARTES_DEL_TOKEN = 3;
const USO_DE_LA_FIRMA = 'tokens-de-socios';
const HS256 = 'HS256';
const AT_JWT = 'at+jwt';

const codificador = new TextEncoder();
const CARACTERES_POR_GRUPO_BASE64 = 4;
const BYTES_POR_GRUPO_BASE64 = 3;
function caracteresBase64Url(bytes: number): number {
  return Math.ceil((bytes * CARACTERES_POR_GRUPO_BASE64) / BYTES_POR_GRUPO_BASE64);
}
const descodificador = new TextDecoder('utf-8', { fatal: true });

interface Cabecera {
  alg: typeof HS256;
  typ: string;
  kid: string;
}

export interface Reclamaciones {
  iss: string;
  sub: string;
  aud: string;
  client_id: string;
  iat: number;
  exp: number;
  jti: string;
  scope: string;
  credencial: string;
}

export interface Destino {
  emisor: string;
  audiencia: string;
}

export interface EmisorDeTokens {
  emitir(
    autenticado: SocioAutenticado,
    destino: Destino,
    ambito?: string,
  ): Promise<{ token: string; reclamaciones: Reclamaciones }>;
  comprobar(token: string, destino: Destino): Promise<Reclamaciones | null>;
}

const ESQUEMA_CABECERA: EsquemaDe<Cabecera> = {
  type: 'object',
  additionalProperties: false,
  required: ['alg', 'typ', 'kid'],
  properties: {
    alg: { enum: [HS256] },
    typ: { enum: [AT_JWT, `application/${AT_JWT}`] },
    kid: { type: 'string', pattern: '^[A-Za-z0-9_-]{8}$' },
  },
};

const ESQUEMA_RECLAMACIONES: EsquemaDe<Reclamaciones> = {
  type: 'object',
  additionalProperties: false,
  required: ['iss', 'sub', 'aud', 'client_id', 'iat', 'exp', 'jti', 'scope', 'credencial'],
  properties: {
    iss: { type: 'string' },
    sub: { type: 'string' },
    aud: { type: 'string' },
    client_id: { type: 'string' },
    iat: { type: 'integer', minimum: 0 },
    exp: { type: 'integer', minimum: 0 },
    jti: { type: 'string', pattern: `^[A-Za-z0-9_-]{${caracteresBase64Url(JTI_BYTES)}}$` },
    scope: { enum: [AMBITO_DE_LECTURA] },
    credencial: { type: 'string', pattern: `^[0-9a-f]{${CARACTERES_DE_LA_CREDENCIAL}}$` },
  },
};

function parteDe(objeto: object): string {
  return aBase64Url(codificador.encode(JSON.stringify(objeto)));
}

function jsonDeLaParte(parte: string): unknown {
  const bytes = deBase64Url(parte);
  if (!bytes) {
    return null;
  }
  try {
    return JSON.parse(descodificador.decode(bytes));
  } catch (error) {
    if (!(error instanceof TypeError || error instanceof SyntaxError)) {
      throw error;
    }
    return null;
  }
}

function destinoDeLectura(destino: Destino): boolean {
  let origen: string;
  try {
    origen = new URL(destino.emisor).origin;
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    return false;
  }
  return destino.emisor === `${origen}${RUTA_SOCIOS}` && destino.audiencia === `${origen}${RUTA_CONSULTAS}`;
}

function reclamacionesValidas(reclamaciones: Reclamaciones, destino: Destino, ahoraS: number): boolean {
  const { iss, aud, sub, client_id: cliente, iat, exp } = reclamaciones;
  return (
    destinoDeLectura(destino) &&
    iss === destino.emisor &&
    aud === destino.audiencia &&
    sub === cliente &&
    exp - iat === VIDA_DEL_TOKEN_S &&
    iat <= ahoraS + MARGEN_DEL_RELOJ_S &&
    ahoraS < exp
  );
}

async function comprobarToken(
  claves: ReadonlyMap<string, CryptoKey>,
  token: string,
  destino: Destino,
  ahoraS: number,
): Promise<Reclamaciones | null> {
  const partes = token.length <= MAX_TOKEN_CARACTERES ? token.split('.') : [];
  if (partes.length !== PARTES_DEL_TOKEN) {
    return null;
  }
  const [cabeceraCodificada = '', cuerpoCodificado = '', firmaCodificada = ''] = partes;
  const cabecera = jsonDeLaParte(cabeceraCodificada);
  const clave = cumple(cabecera, ESQUEMA_CABECERA) ? claves.get(cabecera.kid) : undefined;
  const firma = deBase64Url(firmaCodificada);
  if (!clave || firma?.byteLength !== HMAC_BYTES) {
    return null;
  }
  const firmado = codificador.encode(`${cabeceraCodificada}.${cuerpoCodificado}`);
  if (!(await crypto.subtle.verify('HMAC', clave, firma, firmado))) {
    return null;
  }
  const reclamaciones = jsonDeLaParte(cuerpoCodificado);
  if (!cumple(reclamaciones, ESQUEMA_RECLAMACIONES)) {
    return null;
  }
  return reclamacionesValidas(reclamaciones, destino, ahoraS) ? reclamaciones : null;
}

function reclamacionesNuevas(
  { socio, credencial }: SocioAutenticado,
  destino: Destino,
  ahoraS: number,
  ambito: string,
): Reclamaciones {
  return {
    iss: destino.emisor,
    sub: socio.id,
    aud: destino.audiencia,
    client_id: socio.id,
    iat: ahoraS,
    exp: ahoraS + VIDA_DEL_TOKEN_S,
    jti: aBase64Url(crypto.getRandomValues(new Uint8Array(JTI_BYTES))),
    scope: ambito,
    credencial,
  };
}

export async function crearEmisorDeTokens(
  secreto: SecretoDeFirma | undefined,
  anterior: SecretoDeFirma | undefined,
  ahora: () => number = Date.now,
): Promise<EmisorDeTokens> {
  const actual = await subclaveDe(secreto, USO_DE_LA_FIRMA);
  const claves = new Map([[actual.kid, actual.clave]]);
  if (anterior !== undefined) {
    const vieja = await subclaveDe(anterior, USO_DE_LA_FIRMA);
    if (!claves.has(vieja.kid)) {
      claves.set(vieja.kid, vieja.clave);
    }
  }
  const ahoraS = () => Math.floor(ahora() / MS_POR_SEGUNDO);
  return {
    async emitir(autenticado, destino, ambito = AMBITO_DE_LECTURA) {
      if (ambito !== AMBITO_DE_LECTURA || !destinoDeLectura(destino)) {
        throw new Error('No se puede emitir un token para ese ámbito y audiencia');
      }
      const reclamaciones = reclamacionesNuevas(autenticado, destino, ahoraS(), ambito);
      const firmado = `${parteDe({ alg: HS256, typ: AT_JWT, kid: actual.kid })}.${parteDe(reclamaciones)}`;
      const firma = await crypto.subtle.sign('HMAC', actual.clave, codificador.encode(firmado));
      return { token: `${firmado}.${aBase64Url(new Uint8Array(firma))}`, reclamaciones };
    },
    comprobar(token, destino) {
      return comprobarToken(claves, token, destino, ahoraS());
    },
  };
}
