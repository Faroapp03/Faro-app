import { validar } from '../../comun/esquema.ts';
import { EntradaInvalida } from '../../dominio/errores.ts';
import { esGrupoValido } from '../../dominio/grupos.ts';
import { HERRAMIENTAS as DEFINICIONES, type DefinicionDeHerramienta, LIMITES_DE_CANDIDATAS } from './definiciones.ts';

export { type DefinicionDeHerramienta, definiciones, HERRAMIENTA_DE_BUSQUEDA } from './definiciones.ts';

import {
  type AmbitoConsulta,
  acreditacionDeCompetencias,
  buscarOcupacion,
  type Consulta,
  contextoDelGrupo,
  explorarGrupos,
  fichaDelGrupo,
  formacionOficial,
  ocupacionDe,
} from './consultas.ts';
import { catalogoDatosGlobales, consultarDatosGlobales } from './datos-globales.ts';
import { CODIGO, ErrorMcp } from './protocolo.ts';

export const MAX_RESPUESTA_BYTES = 32_000;
interface ContenidoDeTexto {
  type: 'text';
  text: string;
}

export type ResultadoDeHerramienta =
  | { content: ContenidoDeTexto[]; isError: true }
  | { content: ContenidoDeTexto[]; structuredContent: Consulta; isError: false };

interface Herramienta extends Omit<DefinicionDeHerramienta, 'annotations'> {
  atender: (ambito: AmbitoConsulta, argumentos: Record<string, unknown>) => Consulta | null;
}

function texto(argumentos: Record<string, unknown>, clave: string): string | undefined {
  return typeof argumentos[clave] === 'string' ? argumentos[clave] : undefined;
}

function grupoExistente(ambito: AmbitoConsulta, argumentos: Record<string, unknown>): string {
  const isco = texto(argumentos, 'isco') ?? '';
  if (!esGrupoValido(ambito.datos, isco)) {
    throw new EntradaInvalida(`El grupo ${isco} no existe en la CIUO-08`);
  }
  return isco;
}

function errorDeHerramienta(mensaje: string): ResultadoDeHerramienta {
  return {
    content: [
      {
        type: 'text',
        text: mensaje.isWellFormed() ? mensaje : 'Entrada no válida: los argumentos contienen Unicode malformado',
      },
    ],
    isError: true,
  };
}

function conGrupoYOcupacion(
  consultar: (ambito: AmbitoConsulta, isco: string, esco: string | undefined) => Consulta | null,
): Herramienta['atender'] {
  return (ambito, argumentos) => consultar(ambito, grupoExistente(ambito, argumentos), texto(argumentos, 'esco'));
}

const ATENDER: Record<string, Herramienta['atender']> = {
  buscar_ocupacion: (ambito, argumentos) =>
    buscarOcupacion(
      ambito,
      texto(argumentos, 'texto') ?? '',
      typeof argumentos.maximo === 'number' ? argumentos.maximo : LIMITES_DE_CANDIDATAS.porDefecto,
    ),
  explorar_grupos: (ambito, argumentos) => explorarGrupos(ambito, texto(argumentos, 'padre') ?? ''),
  ficha_grupo: (ambito, argumentos) => fichaDelGrupo(ambito, grupoExistente(ambito, argumentos)),
  formacion_oficial: conGrupoYOcupacion(formacionOficial),
  acreditacion_competencias: conGrupoYOcupacion(acreditacionDeCompetencias),
  contexto_del_grupo: conGrupoYOcupacion(contextoDelGrupo),
  catalogo_datos_globales: catalogoDatosGlobales,
  consultar_datos_globales: consultarDatosGlobales,
};
export const HERRAMIENTAS: readonly Herramienta[] = DEFINICIONES.map((definicion) => ({
  ...definicion,
  atender: ATENDER[definicion.name] as Herramienta['atender'],
}));

export function llamarHerramienta(ambito: AmbitoConsulta, parametros: Record<string, unknown>): ResultadoDeHerramienta {
  const herramienta = HERRAMIENTAS.find((una) => una.name === parametros.name);
  if (!herramienta) {
    throw new ErrorMcp(CODIGO.parametros, 'Herramienta desconocida');
  }
  const argumentos = parametros.arguments ?? {};
  const errores = validar(argumentos, herramienta.inputSchema, 'arguments');
  if (errores.length) {
    return errorDeHerramienta('Entrada no válida: los argumentos no cumplen el esquema de la herramienta');
  }
  let resultado: Consulta | null;
  try {
    resultado = herramienta.atender(ambito, argumentos as Record<string, unknown>);
  } catch (error) {
    if (error instanceof EntradaInvalida) {
      return errorDeHerramienta(error.message);
    }
    throw error;
  }
  if (!resultado) {
    return errorDeHerramienta('No existe ese código en la clasificación oficial');
  }
  const json = JSON.stringify(resultado);
  if (new TextEncoder().encode(json).byteLength > MAX_RESPUESTA_BYTES) {
    return errorDeHerramienta('La respuesta sería demasiado larga; pide un grupo más concreto');
  }
  return { content: [{ type: 'text', text: json }], structuredContent: resultado, isError: false };
}

const HERRAMIENTAS_CON_EL_MOTOR: ReadonlySet<unknown> = new Set(['formacion_oficial']);
const HERRAMIENTAS_DE_DATOS_GLOBALES: ReadonlySet<unknown> = new Set([
  'catalogo_datos_globales',
  'consultar_datos_globales',
]);

export function fechaParaHerramienta(reloj: { hoy(): string; hoyFormacion?: () => string }, nombre: unknown): string {
  return nombre === 'formacion_oficial' && reloj.hoyFormacion ? reloj.hoyFormacion() : reloj.hoy();
}

function argumentosDeLaLlamada(parametros: Record<string, unknown>): Record<string, unknown> | null {
  const herramienta = HERRAMIENTAS.find((una) => una.name === parametros.name);
  const argumentos = parametros.arguments ?? {};
  if (!herramienta || validar(argumentos, herramienta.inputSchema, 'arguments').length) {
    return null;
  }
  return argumentos as Record<string, unknown>;
}

function ocupacionDeLaLlamada(ambito: AmbitoConsulta, parametros: Record<string, unknown>) {
  const argumentos = argumentosDeLaLlamada(parametros);
  if (!argumentos) {
    return null;
  }
  try {
    return ocupacionDe(ambito.datos, grupoExistente(ambito, argumentos), texto(argumentos, 'esco'));
  } catch {
    return null;
  }
}

export async function llamarHerramientaConElMotor(
  ambito: AmbitoConsulta,
  parametros: Record<string, unknown>,
): Promise<ResultadoDeHerramienta> {
  if (
    ambito.obtenerDatosGlobales &&
    HERRAMIENTAS_DE_DATOS_GLOBALES.has(parametros.name) &&
    argumentosDeLaLlamada(parametros)
  ) {
    const datosGlobales = await ambito.obtenerDatosGlobales();
    return llamarHerramienta({ ...ambito, datosGlobales }, parametros);
  }
  const preparado =
    ambito.obtenerPaquete && HERRAMIENTAS_CON_PAQUETE.has(parametros.name) && argumentosDeLaLlamada(parametros)
      ? { ...ambito, datos: await ambito.obtenerPaquete() }
      : ambito;
  if (!HERRAMIENTAS_CON_EL_MOTOR.has(parametros.name) || !preparado.puertaDeCursos) {
    return llamarHerramienta(preparado, parametros);
  }
  const ocupacion = ocupacionDeLaLlamada(preparado, parametros);
  if (ocupacion === null) {
    return llamarHerramienta(preparado, parametros);
  }
  const formacionDeCursos = await preparado.puertaDeCursos.operar(
    'formacionDeLaOcupacion',
    [ocupacion, preparado.hoy],
    {
      datos: preparado.datos,
    },
  );
  return llamarHerramienta({ ...preparado, formacionDeCursos }, parametros);
}

const HERRAMIENTAS_CON_PAQUETE: ReadonlySet<unknown> = new Set([
  'buscar_ocupacion',
  'explorar_grupos',
  'ficha_grupo',
  'formacion_oficial',
  'acreditacion_competencias',
  'contexto_del_grupo',
]);
