import { sha256Hex } from '../../comun/huella.ts';
import { jsonCanonico, TextoJcsInvalido } from '../../comun/jcs.ts';
import { esObjeto } from '../../comun/json.ts';
import { aBase64, bytesDeBase64, mensajeAFirmar, TIPOS } from '../../comun/sobre-dsse.ts';

export const TIPO_RESPUESTA_MCP = TIPOS.respuestaMcp;
export const META_FIRMA = 'org.faroapp/firma';
const FORMATO_DE_LA_FIRMA = 1;
export const ALGORITMOS_DE_LA_RESPUESTA = Object.freeze({
  ed25519: { nombre: 'Ed25519', formatoDeClave: 'raw', bytesDeLaClave: 32 },
  'ml-dsa-65': { nombre: 'ML-DSA-65', formatoDeClave: 'raw-public', bytesDeLaClave: 1952 },
} as const);
const CLAVES_DE_LA_COMBINACION = Object.keys(ALGORITMOS_DE_LA_RESPUESTA).length;
const MAX_PROFUNDIDAD_DEL_RESULTADO = 32;
const texto = new TextEncoder();
const SONDA = texto.encode('faro/firma-mcp/sonda');

type AlgoritmoDeLaRespuesta = keyof typeof ALGORITMOS_DE_LA_RESPUESTA;
export interface ClaveDeFirma {
  algoritmo: AlgoritmoDeLaRespuesta;
  publica: string;
  privada: string;
}
interface FirmaDeRespuesta {
  formato: typeof FORMATO_DE_LA_FIRMA;
  tipo: typeof TIPO_RESPUESTA_MCP;
  firmas: { algoritmo: AlgoritmoDeLaRespuesta; clave: string; firma: string }[];
}
export interface FirmadorMcp {
  readonly ids: readonly string[];
  firmar(resultado: Record<string, unknown>): Promise<FirmaDeRespuesta>;
}
interface SubtleParaFirmar {
  importKey(
    formato: string,
    clave: Uint8Array<ArrayBuffer>,
    algoritmo: { name: string },
    extraible: boolean,
    usos: string[],
  ): Promise<CryptoKey>;
  sign(algoritmo: { name: string }, clave: CryptoKey, mensaje: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer>;
  verify(
    algoritmo: { name: string },
    clave: CryptoKey,
    firma: Uint8Array<ArrayBuffer>,
    mensaje: Uint8Array<ArrayBuffer>,
  ): Promise<boolean>;
}
interface ClaveImportada {
  algoritmo: AlgoritmoDeLaRespuesta;
  id: string;
  privada: CryptoKey;
}

export class ClavesDeFirmaInvalidas extends Error {}

function esAlgoritmo(valor: unknown): valor is AlgoritmoDeLaRespuesta {
  return typeof valor === 'string' && Object.hasOwn(ALGORITMOS_DE_LA_RESPUESTA, valor);
}

function esClaveDeFirma(valor: unknown): valor is ClaveDeFirma {
  return (
    esObjeto(valor) &&
    esAlgoritmo(valor.algoritmo) &&
    typeof valor.publica === 'string' &&
    typeof valor.privada === 'string'
  );
}

function exigirLaCombinacion(claves: readonly ClaveDeFirma[]): void {
  const algoritmos = new Set(claves.map(({ algoritmo }) => algoritmo));
  if (claves.length !== CLAVES_DE_LA_COMBINACION || algoritmos.size !== CLAVES_DE_LA_COMBINACION) {
    throw new ClavesDeFirmaInvalidas('FARO_FIRMA_MCP_CLAVES necesita una clave ed25519 y una ml-dsa-65, y solo esas');
  }
}

function cabeEnProfundidad(valor: unknown): boolean {
  let nivel: unknown[] = [valor];
  for (let profundidad = 0; nivel.length; profundidad++) {
    if (profundidad > MAX_PROFUNDIDAD_DEL_RESULTADO) {
      return false;
    }
    nivel = nivel.flatMap((hijo) => (typeof hijo === 'object' && hijo !== null ? Object.values(hijo) : []));
  }
  return true;
}

export function clavesDeFirmaDe(configuracion: string | undefined): ClaveDeFirma[] | null {
  if (!configuracion?.trim()) {
    return null;
  }
  let leidas: unknown;
  try {
    leidas = JSON.parse(configuracion);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    throw new ClavesDeFirmaInvalidas('FARO_FIRMA_MCP_CLAVES no es un JSON válido');
  }
  if (!Array.isArray(leidas) || !leidas.every(esClaveDeFirma)) {
    throw new ClavesDeFirmaInvalidas('FARO_FIRMA_MCP_CLAVES debe ser una lista de { algoritmo, publica, privada }');
  }
  exigirLaCombinacion(leidas);
  return leidas;
}

export function mensajeDeLaRespuesta(contenido: Uint8Array): Uint8Array<ArrayBuffer> {
  return mensajeAFirmar(TIPO_RESPUESTA_MCP, contenido);
}

function sinFirma(resultado: Record<string, unknown>): Record<string, unknown> {
  if (!esObjeto(resultado._meta)) {
    return resultado;
  }
  const { [META_FIRMA]: _firma, ...meta } = resultado._meta;
  const { _meta: _conFirma, ...resto } = resultado;
  return Object.keys(meta).length ? { ...resto, _meta: meta } : resto;
}

function contenidoDe(resultado: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  return texto.encode(jsonCanonico(sinFirma(resultado)));
}

async function importar(subtle: SubtleParaFirmar, clave: ClaveDeFirma): Promise<ClaveImportada> {
  const { nombre, formatoDeClave, bytesDeLaClave } = ALGORITMOS_DE_LA_RESPUESTA[clave.algoritmo];
  const publica = bytesDeBase64(clave.publica);
  const privada = bytesDeBase64(clave.privada);
  if (!publica || !privada || publica.length !== bytesDeLaClave) {
    throw new ClavesDeFirmaInvalidas(`La clave ${clave.algoritmo} no está en base64 o la pública no tiene su tamaño`);
  }
  const algoritmo = { name: nombre };
  let importada: CryptoKey;
  let acepta = false;
  try {
    importada = await subtle.importKey('pkcs8', privada, algoritmo, false, ['sign']);
    const deComprobacion = await subtle.importKey(formatoDeClave, publica, algoritmo, false, ['verify']);
    const firma = new Uint8Array(await subtle.sign(algoritmo, importada, SONDA));
    acepta = await subtle.verify(algoritmo, deComprobacion, firma, SONDA);
  } catch (error) {
    const motivo = error instanceof Error ? error.message : String(error);
    throw new ClavesDeFirmaInvalidas(`Esta plataforma no admite la clave ${clave.algoritmo}: ${motivo}`);
  }
  if (!acepta) {
    throw new ClavesDeFirmaInvalidas(`La privada ${clave.algoritmo} no corresponde a su pública`);
  }
  return { algoritmo: clave.algoritmo, id: sha256Hex(publica), privada: importada };
}

export async function crearFirmadorMcp(
  claves: readonly ClaveDeFirma[],
  subtle: SubtleCrypto = crypto.subtle,
): Promise<FirmadorMcp> {
  exigirLaCombinacion(claves);
  const nativa = subtle as unknown as SubtleParaFirmar;
  const importadas: ClaveImportada[] = [];
  for (const clave of claves) {
    importadas.push(await importar(nativa, clave));
  }
  return {
    ids: importadas.map(({ id }) => id),
    async firmar(resultado) {
      const mensaje = mensajeDeLaRespuesta(contenidoDe(resultado));
      const firmas: FirmaDeRespuesta['firmas'] = [];
      for (const { algoritmo, id, privada } of importadas) {
        const firma = await nativa.sign({ name: ALGORITMOS_DE_LA_RESPUESTA[algoritmo].nombre }, privada, mensaje);
        firmas.push({ algoritmo, clave: id, firma: aBase64(new Uint8Array(firma)) });
      }
      return { formato: FORMATO_DE_LA_FIRMA, tipo: TIPO_RESPUESTA_MCP, firmas };
    },
  };
}

export async function firmarResultado(
  resultado: Record<string, unknown>,
  firmador: FirmadorMcp,
): Promise<Record<string, unknown>> {
  const limpio = sinFirma(resultado);
  const meta = esObjeto(limpio._meta) ? limpio._meta : {};
  return { ...limpio, _meta: { ...meta, [META_FIRMA]: await firmador.firmar(limpio) } };
}

export function sobreDeLaRespuesta(resultado: unknown): { tipo: string; contenido: string; firmas: unknown } | null {
  if (!esObjeto(resultado) || !esObjeto(resultado._meta) || !cabeEnProfundidad(resultado)) {
    return null;
  }
  const firma = resultado._meta[META_FIRMA];
  if (!esObjeto(firma) || firma.formato !== FORMATO_DE_LA_FIRMA || firma.tipo !== TIPO_RESPUESTA_MCP) {
    return null;
  }
  try {
    return { tipo: TIPO_RESPUESTA_MCP, contenido: aBase64(contenidoDe(resultado)), firmas: firma.firmas };
  } catch (error) {
    if (error instanceof TextoJcsInvalido) {
      return null;
    }
    throw error;
  }
}
