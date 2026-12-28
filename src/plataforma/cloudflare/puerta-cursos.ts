import {
  LIMITE_OPERACION_MS,
  mensajeDe,
  type PuertaDelMotor,
  type ResultadoDelMotor,
  type SinMotor,
} from '../motor-de-cursos.ts';
import { esGuardado, esOrigen, type OPERACIONES_DE_CURSOS, type ValorDe } from '../operaciones-de-cursos.ts';
import {
  DIRECCION_DE_CURSOS,
  HUELLA_DEL_PAQUETE,
  leerRespuestaDeCursos,
  type PeticionACursos,
} from './protocolo-cursos.ts';

export interface EnlaceDeCursos {
  fetch(peticion: Request): Promise<Response>;
}

export interface OpcionesDeLaPuertaCloudflare {
  readonly limiteOperacionMs?: number;
  readonly huellaPaquete?: string;
}

const PRIMER_ERROR_DEL_SERVIDOR = 500;

function sin(motivo: SinMotor['motivo'], detalle: string): SinMotor {
  return { disponible: false, motivo, detalle };
}

async function respuestaEntera(enlace: EnlaceDeCursos, peticion: PeticionACursos, senal: AbortSignal) {
  const respuesta = await enlace.fetch(
    new Request(DIRECCION_DE_CURSOS, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(peticion),
      signal: senal,
    }),
  );
  let cuerpo: unknown = null;
  try {
    cuerpo = await respuesta.json();
  } catch {
    cuerpo = null;
  }
  return { estado: respuesta.status, cuerpo };
}

async function pedir(
  enlace: EnlaceDeCursos,
  peticion: PeticionACursos,
  limiteMs: number,
): Promise<ResultadoDelMotor<unknown>> {
  const control = new AbortController();
  const que = `la operación ${peticion.nombre}`;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const vencida = new Promise<SinMotor>((resolver) => {
    reloj = setTimeout(() => {
      resolver(sin('bloqueado', `${que} del Worker de Cursos no ha terminado en ${limiteMs} ms`));
      control.abort();
    }, limiteMs);
  });
  const respondida = respuestaEntera(enlace, peticion, control.signal).then(
    ({ estado, cuerpo }): ResultadoDelMotor<unknown> => {
      const leida = leerRespuestaDeCursos(cuerpo);
      if (estado >= PRIMER_ERROR_DEL_SERVIDOR || leida === null) {
        const forma = leida === null ? 'sin la forma esperada' : 'con un error del servidor';
        return sin('averiado', `el Worker de Cursos ha respondido ${estado} ${forma} a ${que}`);
      }
      if (leida.huellaPaquete !== peticion.huellaPaquete) {
        return sin(
          'averiado',
          `el Worker de Cursos lleva el paquete ${leida.huellaPaquete} y el principal el ${peticion.huellaPaquete}: no se usa su respuesta a ${que}`,
        );
      }
      return leida.ok ? { disponible: true, valor: leida.valor } : sin(leida.motivo, leida.detalle);
    },
    (error: unknown) => sin('averiado', `el Worker de Cursos no ha respondido a ${que}: ${mensajeDe(error)}`),
  );
  try {
    return await Promise.race([respondida, vencida]);
  } finally {
    clearTimeout(reloj);
  }
}

function noSePuedeMandar(nombre: keyof typeof OPERACIONES_DE_CURSOS, argumentos: readonly unknown[]): string | null {
  if (argumentos.some(esGuardado)) {
    return `${nombre} usa algo guardado en el lado del motor, y en Cloudflare no se guarda nada entre peticiones`;
  }
  if (argumentos.some(esOrigen)) {
    return `${nombre} usa un archivo de otro paquete: el Worker de Cursos solo lee el suyo`;
  }
  return null;
}

export function crearPuertaDeCursosCloudflare(
  enlace: EnlaceDeCursos | undefined,
  opciones: OpcionesDeLaPuertaCloudflare = {},
): PuertaDelMotor {
  const limiteOperacionMs = opciones.limiteOperacionMs ?? LIMITE_OPERACION_MS;
  const huellaPaquete = opciones.huellaPaquete ?? HUELLA_DEL_PAQUETE;
  const ausente = sin('ausente', 'el Worker principal no tiene el enlace de servicio al Worker de Cursos');

  const operar: PuertaDelMotor['operar'] = async (nombre, argumentos, { limiteMs } = {}) => {
    if (enlace === undefined) {
      return ausente;
    }
    const lista = argumentos as readonly unknown[];
    const motivo = noSePuedeMandar(nombre, lista);
    if (motivo !== null) {
      return sin('averiado', motivo);
    }
    const resultado = await pedir(
      enlace,
      { tipo: 'operacion', nombre, argumentos: lista, huellaPaquete },
      limiteMs ?? limiteOperacionMs,
    );
    return resultado as ResultadoDelMotor<ValorDe<typeof nombre>>;
  };

  return { enSuTrabajador: true, operar };
}
