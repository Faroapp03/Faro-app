import { CATALOGO_SEPE } from '../../../compartido/contratos/formacion-del-informe.ts';
import type {
  DatosConsorci,
  DatosFormacion,
  EnlaceOculto,
  EnlacesComprobados,
  EnlacesComprobadosAnteriores,
  ProgramaOficial,
  ProgramasSepe,
} from '../../../compartido/contratos/tipos-formacion.ts';
import type { Datos } from '../../../src/dominio/tipos-paquete.ts';

export { CATALOGO_SEPE };
export const CARPETA_DE_PROGRAMAS = 'https://sede.sepe.gob.es/es/portaltrabaja/resources/pdf/especialidades/';

const conjuntos = new WeakMap<readonly (string | EnlaceOculto)[], Set<string>>();
const consorciDepurado = new WeakMap<
  DatosConsorci,
  { ocultas: readonly (string | EnlaceOculto)[]; depurado: DatosConsorci }
>();
const formacionDepurada = new WeakMap<
  DatosFormacion,
  { ocultos: readonly (string | EnlaceOculto)[]; depurada: DatosFormacion }
>();

function claveDe(entrada: string | EnlaceOculto, campo: 'url' | 'id'): string[] {
  if (typeof entrada === 'string') {
    return [entrada];
  }
  const clave = entrada[campo];
  return clave === undefined ? [] : [clave];
}

function conjuntoDe(lista: readonly (string | EnlaceOculto)[], campo: 'url' | 'id' = 'url'): Set<string> {
  const guardado = conjuntos.get(lista);
  if (guardado) {
    return guardado;
  }
  const conjunto = new Set(lista.flatMap((entrada) => claveDe(entrada, campo)));
  conjuntos.set(lista, conjunto);
  return conjunto;
}

export function direccionDelPrograma(codigo: string): string {
  return `${CARPETA_DE_PROGRAMAS}${encodeURIComponent(codigo)}.pdf`;
}

export function programaOficial(codigo: string, programas: ProgramasSepe | undefined): ProgramaOficial | null {
  if (!programas || !conjuntoDe(programas.codigos).has(codigo)) {
    return null;
  }
  return { enlace: direccionDelPrograma(codigo), comprobado: programas.comprobado };
}

function observaciones(datos: Datos): EnlacesComprobados | null {
  const enlaces = datos.enlaces;
  return enlaces && 'version' in enlaces ? enlaces : null;
}

function anteriores(datos: Datos): EnlacesComprobadosAnteriores | null {
  const enlaces = datos.enlaces;
  return enlaces && !('version' in enlaces) ? enlaces : null;
}

function websOcultas(datos: Datos): readonly (string | EnlaceOculto)[] | undefined {
  return observaciones(datos)?.webs.ocultas ?? anteriores(datos)?.webs.rotas;
}

function cursosOcultos(datos: Datos): readonly (string | EnlaceOculto)[] | undefined {
  return observaciones(datos)?.cursos.ocultos ?? anteriores(datos)?.cursos.fuera_de_la_oferta;
}

function sinWebRota<Registro extends { web: string | null }>(registro: Registro, rotas: Set<string>): Registro {
  return registro.web && rotas.has(registro.web) ? { ...registro, web: null } : registro;
}

export function consorciDe(datos: Datos): DatosConsorci | null {
  const consorci = datos.consorci;
  const ocultas = websOcultas(datos);
  if (!consorci || !ocultas?.length) {
    return consorci ?? null;
  }
  const guardado = consorciDepurado.get(consorci);
  if (guardado?.ocultas === ocultas) {
    return guardado.depurado;
  }
  const conjunto = conjuntoDe(ocultas, 'url');
  const entidades = Object.fromEntries(
    Object.entries(consorci.entidades).map(([clave, entidad]) => [clave, sinWebRota(entidad, conjunto)]),
  );
  const depurado = {
    ...consorci,
    ediciones: consorci.ediciones.map((edicion) => sinWebRota(edicion, conjunto)),
    entidades,
  };
  consorciDepurado.set(consorci, { ocultas, depurado });
  return depurado;
}

export function formacionComprobada(datos: Datos): DatosFormacion | undefined {
  const formacion = datos.formacion;
  const ocultos = cursosOcultos(datos);
  if (!formacion || !ocultos?.length) {
    return formacion;
  }
  const guardada = formacionDepurada.get(formacion);
  if (guardada?.ocultos === ocultos) {
    return guardada.depurada;
  }
  const conjunto = conjuntoDe(ocultos, 'id');
  const depurada = { ...formacion, cursos: formacion.cursos.filter((curso) => !conjunto.has(curso.id)) };
  formacionDepurada.set(formacion, { ocultos, depurada });
  return depurada;
}
