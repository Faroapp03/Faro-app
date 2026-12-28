import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLAVES_DIARIAS_RETIRADAS, CLAVES_RAIZ } from '../../web/scripts/firmas/claves-raiz.js';
import {
  COMBINACIONES,
  clavesPublicas,
  comprobarSobre,
  FirmaRechazada,
  huella,
  TIPOS,
} from '../../web/scripts/firmas/firmas.js';
import {
  cadenaDelManifiesto,
  claveDiaria,
  FORMATO_DEL_MANIFIESTO,
} from '../../web/scripts/firmas/manifiesto-firmado.js';
import { camposDe } from '../../web/scripts/json.js';
import { enBytes, MANIFIESTO_PUBLICADO } from '../web/manifiesto-del-dispositivo.ts';
import { ClavesInvalidas, contenidoFirmado, fechaFirmada, firmar, leerClaves, publicasDe } from './claves.ts';

export const VARIABLE_DE_LA_CLAVE_DIARIA = 'FARO_FIRMA_DIARIA';
export const VARIABLE_DE_LA_VIGENCIA = 'FARO_FIRMA_DIARIA_DIAS';
export const FIRMA_PUBLICADA = 'firmas/manifiesto.firma.json';

const MS_POR_DIA = 86_400_000;
const MS_POR_HORA = 3_600_000;
const DIAS_DE_AVISO = 60;
export const DIAS_MINIMOS_DE_LA_FIRMA = 3;
export const DIAS_MINIMOS_DE_LA_VIGENCIA = DIAS_MINIMOS_DE_LA_FIRMA + 1;
const HORAS_DE_HOLGURA_DEL_RELOJ = 24;
export const HOLGURA_DEL_RELOJ_MS = HORAS_DE_HOLGURA_DEL_RELOJ * MS_POR_HORA;

type Raices = readonly Readonly<{ algoritmo: string; id: string; publica: string }>[];

export interface OpcionesDeFirma {
  readonly raices?: Raices;
  readonly retiradas?: readonly string[];
  readonly entorno?: Readonly<Record<string, string | undefined>>;
  readonly ahora?: Date;
  readonly margenDias?: number;
}

export class FirmaImposible extends Error {
  override name = 'FirmaImposible';
}

function imposible(que: string, error: unknown): FirmaImposible {
  if (error instanceof FirmaRechazada) {
    return new FirmaImposible(`${que}: ${error.message} (motivo: ${error.motivo})`);
  }
  if (error instanceof ClavesInvalidas) {
    return new FirmaImposible(`${que}: ${error.message}`);
  }
  throw error;
}

function diasDeVigencia(texto: string | undefined): number | undefined {
  if (!texto?.trim()) {
    return undefined;
  }
  const dias = Number(texto);
  if (!Number.isSafeInteger(dias) || dias < DIAS_MINIMOS_DE_LA_VIGENCIA) {
    throw new FirmaImposible(
      `${VARIABLE_DE_LA_VIGENCIA} debe ser un número entero de días, de ${DIAS_MINIMOS_DE_LA_VIGENCIA} en adelante: ` +
        `la firma tiene que valer más que el margen de ${DIAS_MINIMOS_DE_LA_FIRMA} días con que se comprueba`,
    );
  }
  return dias;
}

function claveDiariaDelEntorno(texto: string) {
  let leido: unknown;
  try {
    leido = JSON.parse(texto);
  } catch {
    throw new FirmaImposible(`${VARIABLE_DE_LA_CLAVE_DIARIA} no es un JSON válido`);
  }
  const { formato, claves, certificado } = camposDe(leido);
  if (formato !== FORMATO_DEL_MANIFIESTO || certificado === undefined) {
    throw new FirmaImposible(
      `${VARIABLE_DE_LA_CLAVE_DIARIA} debe ser { formato: ${FORMATO_DEL_MANIFIESTO}, claves, certificado } (docs/firmas.md)`,
    );
  }
  try {
    return { claves: leerClaves(claves, COMBINACIONES.diaria, VARIABLE_DE_LA_CLAVE_DIARIA), certificado };
  } catch (error) {
    throw imposible(`${VARIABLE_DE_LA_CLAVE_DIARIA} no sirve`, error);
  }
}

function claveCertificada(
  texto: string,
  { raices, retiradas, ahora }: Required<Pick<OpcionesDeFirma, 'raices' | 'retiradas' | 'ahora'>>,
) {
  const { claves, certificado } = claveDiariaDelEntorno(texto);
  let certificada: ReturnType<typeof claveDiaria>;
  try {
    const delCertificado = comprobarSobre(certificado, {
      tipo: TIPOS.certificado,
      combinacion: COMBINACIONES.raiz,
      claves: clavesPublicas(raices, COMBINACIONES.raiz),
    });
    certificada = claveDiaria(delCertificado, ahora.getTime(), retiradas);
  } catch (error) {
    throw imposible('El certificado de la clave diaria no sirve para esta web', error);
  }
  const ids = new Set(certificada.claves.map(({ id }) => id));
  if (!publicasDe(claves).every(({ id }) => ids.has(id))) {
    throw new FirmaImposible(`El certificado de ${VARIABLE_DE_LA_CLAVE_DIARIA} no es el de sus claves`);
  }
  const restantes = Math.floor((certificada.hasta - ahora.getTime()) / MS_POR_DIA);
  if (restantes < DIAS_DE_AVISO) {
    console.warn(
      `Faro: al certificado de la clave diaria le quedan ${restantes} días; hay que renovarlo (docs/firmas.md).`,
    );
  }
  return { claves, certificado, desde: certificada.desde, hasta: certificada.hasta };
}

export function comprobarFirmaPublicada(
  manifiesto: Uint8Array,
  firma: Uint8Array,
  paquete: string,
  opciones: OpcionesDeFirma = {},
): void {
  const { raices = CLAVES_RAIZ, retiradas = CLAVES_DIARIAS_RETIRADAS, ahora = new Date() } = opciones;
  const margen = (opciones.margenDias ?? DIAS_MINIMOS_DE_LA_FIRMA) * MS_POR_DIA;
  try {
    const leida: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(firma));
    for (const momento of [ahora, new Date(ahora.getTime() + margen)]) {
      const pasos = cadenaDelManifiesto(manifiesto, leida, { paquete, raices, retiradas, ahora: momento });
      let paso = pasos.next();
      while (paso.done !== true) {
        paso = pasos.next(comprobarSobre(paso.value.sobre, paso.value.esperado));
      }
    }
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new FirmaImposible('El dispositivo rechazaría la firma del manifiesto: no es un JSON válido');
    }
    throw imposible('El dispositivo rechazaría la firma del manifiesto', error);
  }
}

export function firmarManifiesto(
  manifiesto: Uint8Array,
  paquete: string,
  opciones: OpcionesDeFirma = {},
): Uint8Array | null {
  const {
    raices = CLAVES_RAIZ,
    retiradas = CLAVES_DIARIAS_RETIRADAS,
    entorno = process.env,
    ahora = new Date(),
  } = opciones;
  if (raices.length === 0) {
    return null;
  }
  const texto = entorno[VARIABLE_DE_LA_CLAVE_DIARIA];
  if (!texto?.trim()) {
    throw new FirmaImposible(
      `Esta web lleva la raíz de las firmas (web/scripts/firmas/claves-raiz.js) y falta ${VARIABLE_DE_LA_CLAVE_DIARIA}: ` +
        'sin la clave diaria y su certificado no se construye, porque el dispositivo rechazaría la web (docs/firmas.md)',
    );
  }
  const dias = diasDeVigencia(entorno[VARIABLE_DE_LA_VIGENCIA]);
  const { claves, certificado, desde, hasta } = claveCertificada(texto, { raices, retiradas, ahora });
  const caduca = dias === undefined ? hasta : Math.min(hasta, ahora.getTime() + dias * MS_POR_DIA);
  const firmada = Math.max(desde, ahora.getTime() - HOLGURA_DEL_RELOJ_MS);
  const declaracion = firmar(
    TIPOS.manifiesto,
    contenidoFirmado({
      formato: FORMATO_DEL_MANIFIESTO,
      paquete,
      manifiesto: { bytes: manifiesto.length, sha256: huella(manifiesto) },
      firmada: fechaFirmada(new Date(firmada)),
      caduca: fechaFirmada(new Date(caduca)),
    }),
    claves,
  );
  const firma = enBytes({ formato: FORMATO_DEL_MANIFIESTO, certificado, declaracion });
  comprobarFirmaPublicada(manifiesto, firma, paquete, { raices, retiradas, ahora });
  return firma;
}

export function caducidadDeLaFirma(firma: Uint8Array): string {
  const leida: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(firma));
  const contenido = Buffer.from(String(camposDe(camposDe(leida).declaracion).contenido), 'base64').toString('utf8');
  return String(camposDe(JSON.parse(contenido) as unknown).caduca);
}

export function firmasPublicadas(web: string): readonly (readonly [string, string])[] {
  if (!existsSync(join(web, FIRMA_PUBLICADA))) {
    return [];
  }
  return [MANIFIESTO_PUBLICADO, FIRMA_PUBLICADA].map((ruta) => [ruta, huella(readFileSync(join(web, ruta)))] as const);
}
