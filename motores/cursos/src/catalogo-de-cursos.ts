import { OPCIONES_DE_CURSOS } from '../../../compartido/contratos/filtros-de-cursos.ts';
import type { Datos } from '../../../src/dominio/tipos-paquete.ts';
import { bolsaDeCursos, type CursoDeLaBolsa } from './bolsa-de-cursos.ts';
import type { OfertaDeFormacion } from './oferta-de-formacion.ts';

export { OPCIONES_DE_CURSOS };

export interface FiltrosDeCursos {
  texto?: string;
  cuando?: (typeof OPCIONES_DE_CURSOS.cuando)[number];
  modalidad?: (typeof OPCIONES_DE_CURSOS.modalidad)[number];
  tema?: string;
  nivel?: (typeof OPCIONES_DE_CURSOS.nivel)[number];
  quien?: (typeof OPCIONES_DE_CURSOS.quien)[number];
  fuente?: CursoDeLaBolsa['fuente'];
}

type Filtro = Exclude<keyof FiltrosDeCursos, 'texto'>;
const FILTROS: readonly Filtro[] = ['cuando', 'modalidad', 'tema', 'nivel', 'quien', 'fuente'];
const TEMA_IA = 'ia';

interface PaginaDeCursos {
  fecha: string;
  enLaBolsa: number;
  total: number;
  pagina: number;
  paginas: number;
  fichas: CursoDeLaBolsa[];
  recuentos: Record<Filtro, Record<string, number>>;
}

interface ConsultaDeCursos {
  hoy: string;
  oferta: OfertaDeFormacion;
  filtros?: FiltrosDeCursos;
  pagina?: number;
  porPagina?: number;
}

const POR_PAGINA = 24;
const BOLSAS_EN_MEMORIA = 2;

const bolsas = new WeakMap<Datos, Map<string, CursoDeLaBolsa[]>>();

function bolsaDelDia(datos: Datos, hoy: string, oferta: OfertaDeFormacion): CursoDeLaBolsa[] {
  const clave = `${hoy}|${oferta.formacionAbierta}|${oferta.citilabDePago}`;
  const delPaquete = bolsas.get(datos) ?? new Map<string, CursoDeLaBolsa[]>();
  bolsas.set(datos, delPaquete);
  const guardada = delPaquete.get(clave);
  if (guardada) {
    return guardada;
  }
  const bolsa = bolsaDeCursos(datos, hoy, oferta);
  delPaquete.set(clave, bolsa);
  for (const vieja of [...delPaquete.keys()].slice(0, Math.max(0, delPaquete.size - BOLSAS_EN_MEMORIA))) {
    delPaquete.delete(vieja);
  }
  return bolsa;
}

function normalizado(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const VALORES: Readonly<Record<Filtro, (curso: CursoDeLaBolsa) => string[]>> = {
  cuando: (curso) => [curso.conFecha ? 'con-fecha' : 'sin-fecha'],
  modalidad: (curso) => (curso.aDistancia === null ? [] : [curso.aDistancia ? 'a-distancia' : 'presencial']),
  tema: (curso) => [...(curso.conIa ? [TEMA_IA] : []), ...(curso.familia ? [curso.familia] : [])],
  nivel: (curso) => (curso.nivel ? [String(curso.nivel)] : []),
  quien: (curso) => (curso.destinatarios ? [curso.destinatarios] : []),
  fuente: (curso) => [curso.fuente],
};

function valoresDe(curso: CursoDeLaBolsa, filtro: Filtro): string[] {
  return VALORES[filtro](curso);
}

function cumpleLosFiltros(curso: CursoDeLaBolsa, filtros: FiltrosDeCursos, salvo?: Filtro): boolean {
  return FILTROS.every((filtro) => {
    const elegido = filtros[filtro];
    return filtro === salvo || elegido === undefined || valoresDe(curso, filtro).includes(elegido);
  });
}

function tieneLasPalabras(curso: CursoDeLaBolsa, palabras: readonly string[]): boolean {
  if (!palabras.length) {
    return true;
  }
  const texto = normalizado([curso.nombre, ...curso.entidades, curso.familia ?? '', curso.especialidad].join(' '));
  return palabras.every((palabra) => texto.includes(palabra));
}

function cumple(curso: CursoDeLaBolsa, filtros: FiltrosDeCursos, palabras: readonly string[], salvo?: Filtro): boolean {
  return cumpleLosFiltros(curso, filtros, salvo) && tieneLasPalabras(curso, palabras);
}

function recuentosDe(
  bolsa: readonly CursoDeLaBolsa[],
  filtros: FiltrosDeCursos,
  palabras: readonly string[],
): PaginaDeCursos['recuentos'] {
  const recuentos = Object.fromEntries(
    FILTROS.map((f) => [f, {} as Record<string, number>]),
  ) as PaginaDeCursos['recuentos'];
  for (const filtro of FILTROS) {
    const cuenta = recuentos[filtro];
    for (const curso of bolsa) {
      if (cumple(curso, filtros, palabras, filtro)) {
        for (const valor of valoresDe(curso, filtro)) {
          cuenta[valor] = (cuenta[valor] ?? 0) + 1;
        }
      }
    }
  }
  return recuentos;
}

export function catalogoDeCursos(
  datos: Datos,
  { hoy, oferta, filtros = {}, pagina = 1, porPagina = POR_PAGINA }: ConsultaDeCursos,
): PaginaDeCursos {
  const bolsa = bolsaDelDia(datos, hoy, oferta);
  const palabras = normalizado(filtros.texto ?? '')
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean);
  const quedan = bolsa.filter((curso) => cumple(curso, filtros, palabras));
  const paginas = Math.max(1, Math.ceil(quedan.length / porPagina));
  const suya = Math.min(Math.max(1, pagina), paginas);
  return {
    fecha: hoy,
    enLaBolsa: bolsa.length,
    total: quedan.length,
    pagina: suya,
    paginas,
    fichas: quedan.slice((suya - 1) * porPagina, suya * porPagina),
    recuentos: recuentosDe(bolsa, filtros, palabras),
  };
}
