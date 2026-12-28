import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import type { EspacioAccesoPublicoDurable } from '../acceso-publico/durable.ts';
import { motorDeCursos, type ResultadoDelMotor } from '../motor-de-cursos.ts';
import { delegarCalculo, type EntornoCalculo, recibirCalculo } from './calculo-durable.ts';
import { CURSOS, PAQUETE_DE_FUENTES } from './manifiesto-activos.ts';
import { crearCargadorDePaquete, type EstadoDeCarga, type LeerActivo } from './paquete-en-activos.ts';
import { datosQueSeLeenAlUsarlos } from './paquete-perezoso.ts';
import {
  HUELLA_DEL_PAQUETE,
  leerPeticionACursos,
  type PeticionACursos,
  type RespuestaDeCursos,
} from './protocolo-cursos.ts';

type SinHuella<R> = R extends unknown ? Omit<R, 'huellaPaquete'> : never;

function responder(respuesta: SinHuella<RespuestaDeCursos>, estado: number = ESTADO_HTTP.correcto): Response {
  return new Response(JSON.stringify({ ...respuesta, huellaPaquete: HUELLA_DEL_PAQUETE }), {
    status: estado,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

const cargador = crearCargadorDePaquete(CURSOS, datosQueSeLeenAlUsarlos);
interface ActivosCursos {
  ASSETS: { fetch: LeerActivo };
}
async function atender(
  peticion: PeticionACursos,
  entorno: ActivosCursos,
  senal: AbortSignal,
  carga = cargador,
): Promise<ResultadoDelMotor<unknown>> {
  const datos = PAQUETE_DE_FUENTES ?? (await carga.obtener((solicitud) => entorno.ASSETS.fetch(solicitud), senal));
  return motorDeCursos.operar(peticion.nombre, peticion.argumentos as never, { datos });
}

async function responderOperacion(solicitud: Request, entorno: ActivosCursos, carga = cargador): Promise<Response> {
  if (solicitud.method !== 'POST' || new URL(solicitud.url).pathname !== '/operar') {
    return new Response('No encontrado', { status: ESTADO_HTTP.noEncontrado });
  }
  let cuerpo: unknown;
  try {
    cuerpo = await solicitud.json();
  } catch {
    cuerpo = null;
  }
  const peticion = leerPeticionACursos(cuerpo);
  if (peticion === null) {
    return responder(
      { ok: false, motivo: 'averiado', detalle: 'petición al Worker de Cursos sin la forma esperada' },
      ESTADO_HTTP.solicitudIncorrecta,
    );
  }
  if (peticion.huellaPaquete !== HUELLA_DEL_PAQUETE) {
    return responder(
      {
        ok: false,
        motivo: 'averiado',
        detalle: `el Worker principal espera el paquete ${peticion.huellaPaquete} y el de Cursos lleva el ${HUELLA_DEL_PAQUETE}`,
      },
      ESTADO_HTTP.conflicto,
    );
  }
  let resultado: ResultadoDelMotor<unknown>;
  try {
    resultado = await atender(peticion, entorno, solicitud.signal, carga);
  } catch {
    return responder(
      { ok: false, motivo: 'averiado', detalle: 'No se pudo abrir el paquete de Cursos vigente' },
      ESTADO_HTTP.noDisponible,
    );
  }
  return responder(
    resultado.disponible
      ? { ok: true, valor: resultado.valor === undefined ? null : resultado.valor }
      : { ok: false, motivo: resultado.motivo, detalle: resultado.detalle },
  );
}

type EntornoCursos = EntornoCalculo & ActivosCursos & { CALCULO_CURSOS?: EspacioAccesoPublicoDurable };

export class CursosDurable {
  private readonly entorno: EntornoCursos;
  private readonly carga: typeof cargador;

  constructor(estado: EstadoDeCarga, entorno: EntornoCursos) {
    this.entorno = entorno;
    this.carga = crearCargadorDePaquete(CURSOS, datosQueSeLeenAlUsarlos, estado);
  }

  fetch(solicitud: Request): Promise<Response> {
    return recibirCalculo(solicitud, this.entorno, (original) =>
      responderOperacion(original, this.entorno, this.carga),
    );
  }
}

export default {
  fetch(solicitud: Request, entorno: EntornoCursos): Promise<Response> {
    return entorno?.CALCULO_CURSOS
      ? delegarCalculo(solicitud, entorno.CALCULO_CURSOS, entorno)
      : responderOperacion(solicitud, entorno);
  },
};
