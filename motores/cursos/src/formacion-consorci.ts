import type {
  ContactoEntidad,
  DatosConsorci,
  EdicionConsorciOficial,
  EdicionesRelacionadas,
  EdicionRelacionada,
  EntidadConsorciOficial,
  MomentoCurso,
  PrevistaRelacionada,
  ProgramaOficial,
} from '../../../compartido/contratos/tipos-formacion.ts';
import { compararTexto } from '../../../src/comun/orden-alfabetico.ts';
import { esADistancia, esCopiaAntigua, momentoDelCurso, ordenDeConvocatorias } from './vigencia-cursos.ts';

interface DeLaEspecialidad {
  codigo: string;
  sugerencia: boolean;
  programa: ProgramaOficial | null;
}
type EspecialidadDeLaEdicion = (codigo: string) => DeLaEspecialidad | undefined;

export function primerCodigo(codigo: string): string {
  const espacio = codigo.indexOf(' ');
  return espacio < 0 ? codigo : codigo.slice(0, espacio);
}

function valorPropio<Valor>(registro: Readonly<Record<string, Valor>>, clave: string): Valor | undefined {
  return Object.hasOwn(registro, clave) ? registro[clave] : undefined;
}

function contactoDe({ entidad, web, correo, telefono, contacto_oficial }: ContactoEntidad): ContactoEntidad {
  return {
    entidad,
    web,
    correo,
    telefono,
    contacto_oficial,
  };
}

function edicionRelacionada(
  edicion: EdicionConsorciOficial,
  especialidad: DeLaEspecialidad,
  momento: MomentoCurso,
  comprobado: string,
): EdicionRelacionada {
  return {
    id: edicion.id,
    nombre: edicion.nombre,
    especialidad: especialidad.codigo,
    modalidad: edicion.modalidad,
    aDistancia: edicion.a_distancia,
    municipio: edicion.municipio,
    inicio: edicion.inicio,
    fin: edicion.fin,
    horas: edicion.horas,
    sugerencia: especialidad.sugerencia,
    momento,
    destinatarios: 'personas-ocupadas',
    comprobado,
    contacto: contactoDe(edicion),
    inscripcion: 'con-la-entidad',
    programa: especialidad.programa,
  };
}

export function porPrimerCodigo(
  especialidades: Iterable<{ codigo: string; relacion?: string; programa: ProgramaOficial | null }>,
): EspecialidadDeLaEdicion {
  const elegidas = new Map<string, DeLaEspecialidad>();
  for (const { codigo, relacion, programa } of especialidades) {
    const primero = primerCodigo(codigo);
    if (!elegidas.has(primero)) {
      elegidas.set(primero, { codigo, sugerencia: relacion === 'sugerencia', programa });
    }
  }
  return (codigo) => elegidas.get(codigo);
}

export function edicionesDelConsorci(
  consorci: DatosConsorci,
  especialidadDe: EspecialidadDeLaEdicion,
  hoy: string,
  codigos: Iterable<string> = [],
): EdicionesRelacionadas {
  const ediciones: EdicionRelacionada[] = [];
  for (const edicion of consorci.ediciones) {
    const momento = momentoDelCurso(edicion, hoy);
    const especialidad = especialidadDe(edicion.especialidad);
    if (momento === 'terminado' || !especialidad) {
      continue;
    }
    ediciones.push(edicionRelacionada(edicion, especialidad, momento, consorci.fecha_copia));
  }
  return {
    ediciones: ediciones.sort(ordenDeConvocatorias),
    previstas: previstasDelConsorci(consorci, codigos, especialidadDe),
    fechaCopia: consorci.fecha_copia,
    copiaAntigua: esCopiaAntigua(consorci.fecha_copia, hoy),
    buscador: consorci.buscador,
  };
}

function rangoPorEntidad(prevista: PrevistaRelacionada): number {
  return prevista.contacto.entidad ? 0 : 1;
}

export function ordenDePrevistas(a: PrevistaRelacionada, b: PrevistaRelacionada): number {
  return (
    compararTexto(a.nombre, b.nombre, 'ca') ||
    rangoPorEntidad(a) - rangoPorEntidad(b) ||
    compararTexto(a.contacto.entidad ?? '', b.contacto.entidad ?? '', 'ca') ||
    compararTexto(a.modalidad, b.modalidad, 'ca') ||
    compararTexto(a.municipio, b.municipio, 'ca')
  );
}

function previstaRelacionada(
  codigo: string,
  nombre: string,
  { modalidad, horas }: { modalidad: string; horas: string },
  entidad: EntidadConsorciOficial,
): Omit<PrevistaRelacionada, 'programa'> {
  return {
    especialidad: codigo,
    nombre,
    modalidad,
    horas,
    municipio: entidad.municipio,
    aDistancia: esADistancia(modalidad),
    contacto: contactoDe(entidad),
  };
}

export function previstasDelConsorci(
  consorci: DatosConsorci,
  codigos: Iterable<string>,
  especialidadDe?: EspecialidadDeLaEdicion,
): PrevistaRelacionada[] {
  const previstas: PrevistaRelacionada[] = [];
  const vistas = new Set<string>();
  for (const codigo of codigos) {
    const primero = primerCodigo(codigo);
    const delCodigo = valorPropio(consorci.previstas, primero);
    if (!delCodigo) {
      continue;
    }
    for (const accion of delCodigo.acciones) {
      const clave = `${codigo}|${accion.entidad}|${accion.modalidad}`;
      const entidad = valorPropio(consorci.entidades, accion.entidad);
      if (vistas.has(clave) || !entidad) {
        continue;
      }
      vistas.add(clave);
      const programa = especialidadDe?.(primero)?.programa ?? null;
      previstas.push({ ...previstaRelacionada(codigo, delCodigo.nombre, accion, entidad), programa });
    }
  }
  return previstas.sort(ordenDePrevistas);
}

export function entidadesQueLaOfrecen(consorci: DatosConsorci, codigo: string): number {
  const primero = primerCodigo(codigo);
  const acciones = valorPropio(consorci.previstas, primero)?.acciones ?? [];
  return new Set(acciones.map((accion) => accion.entidad)).size;
}

export function programadasSinFecha(consorci: DatosConsorci, codigo: string): number {
  const primero = primerCodigo(codigo);
  return valorPropio(consorci.programadas_sin_fecha, primero) ?? 0;
}
