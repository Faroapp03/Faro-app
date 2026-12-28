import { FUENTES_DE_CURSOS, OPCIONES_DE_CURSOS } from '../../../compartido/contratos/filtros-de-cursos.ts';
import type { FiltrosDeCursos } from '../../../motores/cursos/src/index.ts';
import { diaActual } from '../../catalogo-cursos/calendarios.ts';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { RAIZ_DE_LOS_PROBLEMAS } from '../../comun/protocolo-web.ts';
import { motorDeCursos, type PuertaDelMotor, type SinMotor } from '../../plataforma/motor-de-cursos.ts';
import { MAX_BUSQUEDA, MAX_RELATO } from '../../seguridad/limites.ts';
import { textoParaBuscar } from '../../seguridad/texto-para-buscar.ts';
import { type ContextoApi, type ManejadorRuta, responder, responderUnProblema } from '../contexto-api.ts';
import { SolicitudInvalida } from '../http.ts';

const FECHA = /^\d{4}-\d{2}-\d{2}$/u;
const LARGO_FECHA = 10;
const MAX_TEMA = 120;
const MAX_PAGINA = 10_000;

function opcion<Valor extends string>(url: URL, nombre: string, admitidas: readonly Valor[]): Valor | undefined {
  const valor = url.searchParams.get(nombre);
  if (valor === null || valor === '') {
    return undefined;
  }
  if (!(admitidas as readonly string[]).includes(valor)) {
    throw new SolicitudInvalida(`${nombre} no admite ese valor`);
  }
  return valor as Valor;
}

function fechaDe(url: URL): string {
  const fecha = url.searchParams.get('fecha');
  if (fecha === null) {
    return diaActual(Date.now());
  }
  const leida = new Date(`${fecha}T00:00:00Z`);
  if (!(FECHA.test(fecha) && !Number.isNaN(leida.getTime()) && leida.toISOString().slice(0, LARGO_FECHA) === fecha)) {
    throw new SolicitudInvalida('fecha tiene la forma AAAA-MM-DD y es un día real');
  }
  return fecha;
}

function paginaDe(url: URL): number {
  const texto = url.searchParams.get('pagina');
  if (texto === null) {
    return 1;
  }
  const pagina = Number(texto);
  if (!(Number.isInteger(pagina) && pagina >= 1 && pagina <= MAX_PAGINA)) {
    throw new SolicitudInvalida('pagina es un número entero desde 1');
  }
  return pagina;
}

function filtrosDe(url: URL): FiltrosDeCursos {
  const texto = url.searchParams.get('q') ?? '';
  if (texto.length > MAX_RELATO) {
    throw new SolicitudInvalida('la consulta es demasiado larga');
  }
  const tema = url.searchParams.get('tema') ?? '';
  if (tema.length > MAX_TEMA) {
    throw new SolicitudInvalida('el tema es demasiado largo');
  }
  const elegidos = {
    cuando: opcion(url, 'cuando', OPCIONES_DE_CURSOS.cuando),
    modalidad: opcion(url, 'modalidad', OPCIONES_DE_CURSOS.modalidad),
    nivel: opcion(url, 'nivel', OPCIONES_DE_CURSOS.nivel),
    quien: opcion(url, 'quien', OPCIONES_DE_CURSOS.quien),
    fuente: opcion(url, 'fuente', FUENTES_DE_CURSOS),
    tema: tema || undefined,
  };
  const puestos = Object.fromEntries(Object.entries(elegidos).filter(([, valor]) => valor !== undefined));
  return { texto: textoParaBuscar(texto).slice(0, MAX_BUSQUEDA), ...puestos } as FiltrosDeCursos;
}

const MOTIVO_SIN_MOTOR = 'motor_de_cursos_no_disponible';

export function responderSinMotorDeCursos(
  contexto: ContextoApi,
  peticion: Request,
  sin: SinMotor,
  que: string,
): Response {
  console.warn(`Faro: el motor de cursos no está disponible (${sin.motivo}).`);
  return responderUnProblema(contexto, peticion, {
    type: `${RAIZ_DE_LOS_PROBLEMAS}${MOTIVO_SIN_MOTOR}`,
    title: 'Motor de cursos no disponible',
    status: ESTADO_HTTP.noDisponible,
    detail: `${que} no está disponible ahora mismo. El resto de Faro sigue funcionando; vuelve a intentarlo más tarde.`,
    error: MOTIVO_SIN_MOTOR,
    motivo: sin.motivo,
  });
}

export function cursosCon(puerta: PuertaDelMotor): ManejadorRuta {
  return async (contexto, peticion, url) => {
    const hoy = fechaDe(url);
    const pagina = paginaDe(url);
    const filtros = filtrosDe(url);
    const resultado = await puerta.operar('catalogoDeCursos', [{ hoy, oferta: contexto.oferta, filtros, pagina }], {
      datos: contexto.datos,
      senal: peticion.signal,
    });
    peticion.signal.throwIfAborted();
    if (!resultado.disponible) {
      return responderSinMotorDeCursos(contexto, peticion, resultado, 'La sección «Cursos»');
    }
    return responder(contexto, peticion, ESTADO_HTTP.correcto, resultado.valor);
  };
}

export const cursos: ManejadorRuta = cursosCon(motorDeCursos);
