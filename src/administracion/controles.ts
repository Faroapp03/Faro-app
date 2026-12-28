export type ModoApi = 'deshabilitada' | 'habilitada';
export interface PoliticaControles {
  readonly version: 2;
  readonly api: ModoApi;
  readonly mcp: boolean;
  readonly a2a: boolean;
}
export interface DocumentoControles extends PoliticaControles {
  readonly revision: number;
}
export type ResultadoCambioControles = {
  readonly estado: 'cambiado' | 'conflicto';
  readonly controles: DocumentoControles;
};
export interface AlmacenControles {
  activarControles(inicial: PoliticaControles): Promise<DocumentoControles>;
  leerControles(): Promise<DocumentoControles | null>;
  cambiarControles(revisionEsperada: number, politica: PoliticaControles): Promise<ResultadoCambioControles>;
}

function invalido(): never {
  throw new Error('Controles administrativos no válidos');
}
function objetoCerrado(entrada: unknown, claves: readonly string[]): Record<string, unknown> {
  if (entrada === null || typeof entrada !== 'object' || Array.isArray(entrada)) {
    invalido();
  }
  const prototipo: unknown = Object.getPrototypeOf(entrada);
  if (
    (prototipo !== Object.prototype && prototipo !== null) ||
    Object.getOwnPropertySymbols(entrada).length ||
    Object.getOwnPropertyNames(entrada).length !== claves.length
  ) {
    invalido();
  }
  const copia: Record<string, unknown> = {};
  for (const clave of claves) {
    const descriptor = Object.getOwnPropertyDescriptor(entrada, clave);
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) {
      invalido();
    }
    copia[clave] = descriptor.value;
  }
  return copia;
}
export function esRevisionControles(entrada: unknown): entrada is number {
  return typeof entrada === 'number' && Number.isSafeInteger(entrada) && entrada >= 0;
}
const CLAVES_POLITICA = ['version', 'api', 'mcp', 'a2a'] as const;
function politicaDelObjeto(objeto: Record<string, unknown>): PoliticaControles {
  if (
    objeto.version !== 2 ||
    (objeto.api !== 'deshabilitada' && objeto.api !== 'habilitada') ||
    typeof objeto.mcp !== 'boolean' ||
    typeof objeto.a2a !== 'boolean'
  ) {
    invalido();
  }
  return {
    version: 2,
    api: objeto.api as ModoApi,
    mcp: objeto.mcp,
    a2a: objeto.a2a,
  };
}
export function leerPoliticaControles(entrada: unknown): PoliticaControles {
  return politicaDelObjeto(objetoCerrado(entrada, CLAVES_POLITICA));
}
export function leerDocumentoControles(entrada: unknown): DocumentoControles {
  const objeto = objetoCerrado(entrada, [...CLAVES_POLITICA, 'revision']);
  if (!esRevisionControles(objeto.revision)) {
    invalido();
  }
  return { ...politicaDelObjeto(objeto), revision: objeto.revision };
}
