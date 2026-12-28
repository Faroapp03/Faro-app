import { pedirSinRedirecciones } from '../comun/salida-sin-redirecciones.ts';

const API = 'https://api.cloudflare.com/client/v4';
export const PLAZO_LLAMADA_ACCESS_MS = 1500;
const MAX_RESPUESTA_ACCESS_BYTES = 65_536;

export interface DestinoGrupoAccess {
  readonly cuenta: string;
  readonly grupo: string;
  readonly token: string;
}
export type ResultadoAccess = 'correcta' | 'fallida';
export interface GrupoAccess {
  sincronizar(correos: readonly string[], senal: AbortSignal): Promise<ResultadoAccess>;
  revocar(correo: string, senal: AbortSignal): Promise<ResultadoAccess>;
}
type Regla = Readonly<Record<string, unknown>>;
interface GrupoLeido {
  readonly name: string;
  readonly include: readonly Regla[];
  readonly exclude?: readonly Regla[];
  readonly require?: readonly Regla[];
  readonly is_default?: boolean;
}
interface Llamada {
  readonly url: string;
  readonly metodo: 'GET' | 'PUT' | 'POST';
  readonly senal: AbortSignal;
  readonly cuerpo?: object;
}

function esRegla(valor: unknown): valor is Regla {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}
function sonReglas(valor: unknown): valor is readonly Regla[] {
  return Array.isArray(valor) && valor.every(esRegla);
}
function leerGrupo(resultado: unknown): GrupoLeido | null {
  if (!esRegla(resultado) || typeof resultado.name !== 'string' || resultado.name === '') {
    return null;
  }
  const { include, exclude, require } = resultado;
  if (!sonReglas(include) || (exclude !== undefined && !sonReglas(exclude))) {
    return null;
  }
  if (require !== undefined && !sonReglas(require)) {
    return null;
  }
  return {
    name: resultado.name,
    include,
    ...(exclude ? { exclude } : {}),
    ...(require ? { require } : {}),
    ...(typeof resultado.is_default === 'boolean' ? { is_default: resultado.is_default } : {}),
  };
}
function esReglaDeCorreo(regla: Regla): boolean {
  const correo = regla.email;
  return Object.keys(regla).length === 1 && esRegla(correo) && typeof correo.email === 'string';
}
async function leerRespuesta(respuesta: Response): Promise<unknown | null> {
  const texto = await respuesta.text();
  if (!respuesta.ok || texto.length > MAX_RESPUESTA_ACCESS_BYTES) {
    return null;
  }
  const datos: unknown = JSON.parse(texto);
  return esRegla(datos) && datos.success === true ? (datos.result ?? {}) : null;
}
async function llamar(pedir: typeof fetch, token: string, llamada: Llamada): Promise<unknown | null> {
  try {
    const respuesta = await pedirSinRedirecciones(
      llamada.url,
      {
        method: llamada.metodo,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        signal: AbortSignal.any([llamada.senal, AbortSignal.timeout(PLAZO_LLAMADA_ACCESS_MS)]),
        ...(llamada.cuerpo ? { body: JSON.stringify(llamada.cuerpo) } : {}),
      },
      pedir,
    );
    return await leerRespuesta(respuesta);
  } catch (error) {
    llamada.senal.throwIfAborted();
    if (error instanceof TypeError || error instanceof SyntaxError || error instanceof DOMException) {
      return null;
    }
    throw error;
  }
}

export function crearGrupoAccess(destino: DestinoGrupoAccess, pedir: typeof fetch = fetch): GrupoAccess {
  const url = `${API}/accounts/${destino.cuenta}/access/groups/${destino.grupo}`;
  return {
    async sincronizar(correos, senal) {
      const actual = leerGrupo(await llamar(pedir, destino.token, { url, metodo: 'GET', senal }));
      if (actual === null) {
        return 'fallida';
      }
      const otras = actual.include.filter((regla) => !esReglaDeCorreo(regla));
      const include = [...otras, ...correos.map((email) => ({ email: { email } }))];
      const escrito = await llamar(pedir, destino.token, { url, metodo: 'PUT', senal, cuerpo: { ...actual, include } });
      return escrito === null ? 'fallida' : 'correcta';
    },
    async revocar(correo, senal) {
      const revocacion = `${API}/accounts/${destino.cuenta}/access/organizations/revoke_user`;
      const llamada = { url: revocacion, metodo: 'POST', senal, cuerpo: { email: correo } } as const;
      return (await llamar(pedir, destino.token, llamada)) === null ? 'fallida' : 'correcta';
    },
  };
}
