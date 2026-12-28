import { FUENTES_DE_CURSOS } from '../../../compartido/contratos/filtros-de-cursos.ts';
import type { EdicionCibernarium } from '../../../compartido/contratos/tipos-barcelona-activa.ts';
import type { CursoCitilabOficial, MomentoCitilab } from '../../../compartido/contratos/tipos-citilab.ts';
import type { DestinatariosCurso, MomentoCurso } from '../../../compartido/contratos/tipos-formacion.ts';
import { nombreLegible } from '../../../src/dominio/nombres-legibles.ts';
import type { Datos } from '../../../src/dominio/tipos-paquete.ts';
import { cibernariumDelInforme, inscripcionAbiertaHoy } from './barcelona-activa.ts';
import { consorciDe, formacionComprobada, programaOficial } from './enlaces-comprobados.ts';
import { etiquetasDe } from './etiquetas-formacion.ts';
import { fichaVigente } from './formacion-abierta.ts';
import { momentoCitilab } from './formacion-citilab.ts';
import { edicionesDelConsorci, previstasDelConsorci } from './formacion-consorci.ts';
import { edicionesAbiertasDeFundae, fichaDeFundae, paraQuienDeFundae } from './formacion-fundae.ts';
import { OFERTA_POR_DEFECTO, type OfertaDeFormacion } from './oferta-de-formacion.ts';
import { momentoDelCurso } from './vigencia-cursos.ts';

export { FUENTES_DE_CURSOS };

type Nivel = 1 | 2 | 3;

type InscripcionDeLaBolsa = 'confirmada' | 'sin-verificar';

const AVISO_EMPEZADO_SIN_CONFIRMAR: Readonly<Record<'es' | 'ca', string>> = Object.freeze({
  es: 'Ya ha empezado. Consulta con el centro si aún admite inscripciones.',
  ca: 'Ja ha començat. Consulta amb el centre si encara admet inscripcions.',
});

export interface CursoDeLaBolsa {
  id: string;
  fuente: (typeof FUENTES_DE_CURSOS)[number];
  tipo: 'curso' | 'prevista';
  nombre: string;
  especialidad: string;
  familia: string | null;
  nivel: Nivel | null;
  horas: number | null;
  idioma?: string | null;
  edicion?: EdicionCibernarium;
  aDistancia: boolean | null;
  municipio: string | null;
  inicio: string | null;
  fin: string | null;
  momento: MomentoCurso;
  inscripcion: InscripcionDeLaBolsa;
  aviso?: Readonly<Record<'es' | 'ca', string>>;
  conFecha: boolean;
  plazo: string | null;
  destinatarios: DestinatariosCurso | null;
  paraQuien: string | null;
  conIa: boolean;
  entidades: string[];
  enlace: string | null;
  enlaceEs: 'curso' | 'entidad' | null;
}

const NIVEL_BASICO: Nivel = 1;
const NIVEL_ALTO: Nivel = 3;

const SIN_FECHAS = { inicio: null, fin: null, plazo: null, paraQuien: null } as const;

function nivelDe(texto: string | undefined): Nivel | null {
  const nivel = Number(texto);
  if (!Number.isInteger(nivel) || nivel < NIVEL_BASICO) {
    return null;
  }
  return nivel >= NIVEL_ALTO ? NIVEL_ALTO : (nivel as Nivel);
}

export function horasDe(texto: string | undefined): number | null {
  const horas = Number(texto);
  return Number.isFinite(horas) && horas > 0 ? horas : null;
}

function aDistanciaDelSoc(modalidad: string): boolean | null {
  if (/telef|distancia|en l[ií]nia|online|virtual/iu.test(modalidad)) {
    return true;
  }
  return /presencial/iu.test(modalidad) ? false : null;
}

function vigente(nombre: string): boolean {
  return !etiquetasDe(nombre).has('desfasada');
}

function familiaLegible(familia: string | undefined): string | null {
  return familia && /[\p{L}\d]/u.test(familia) ? nombreLegible(familia) : null;
}

function familiaYNivelDe(datos: Datos, codigo: string): Pick<CursoDeLaBolsa, 'familia' | 'nivel'> {
  const catalogo = formacionComprobada(datos);
  const especialidad =
    catalogo && Object.hasOwn(catalogo.especialidades, codigo) ? catalogo.especialidades[codigo] : undefined;
  return {
    familia: familiaLegible(especialidad?.familia),
    nivel: nivelDe(especialidad?.nivel),
  };
}

function conFechaDe(momento: MomentoCurso, inscripcion: InscripcionDeLaBolsa): boolean {
  return momento === 'por-iniciar' || inscripcion === 'confirmada';
}

function cursosDelSoc(datos: Datos, hoy: string): CursoDeLaBolsa[] {
  const catalogo = formacionComprobada(datos);
  return (catalogo?.cursos ?? []).flatMap((curso) => {
    const momento = momentoDelCurso(curso, hoy);
    if (momento === 'terminado') {
      return [];
    }
    const codigo = curso.especialidades[0] ?? '';
    return [
      {
        id: `soc:${curso.id}`,
        fuente: 'soc' as const,
        tipo: 'curso' as const,
        nombre: curso.nombre,
        especialidad: codigo,
        ...familiaYNivelDe(datos, codigo),
        horas: horasDe(curso.horas),
        aDistancia: aDistanciaDelSoc(curso.modalidad),
        municipio: curso.municipio || null,
        inicio: curso.inicio,
        fin: curso.fin,
        momento,
        inscripcion: 'sin-verificar' as const,
        conFecha: conFechaDe(momento, 'sin-verificar'),
        plazo: null,
        destinatarios: curso.destinatarios ?? null,
        paraQuien: null,
        conIa: etiquetasDe(curso.nombre).has('ia'),
        entidades: curso.centro ? [curso.centro] : [],
        enlace: curso.enlace || null,
        enlaceEs: curso.enlace ? ('curso' as const) : null,
      },
    ];
  });
}

function especialidadParaElConsorci(datos: Datos) {
  const programas = datos.enlaces?.programas;
  return (codigo: string) => ({ codigo, sugerencia: false, programa: programaOficial(codigo, programas) });
}

function edicionesDelConsorciEnLaBolsa(datos: Datos, hoy: string): CursoDeLaBolsa[] {
  const consorci = consorciDe(datos);
  if (!consorci) {
    return [];
  }
  return edicionesDelConsorci(consorci, especialidadParaElConsorci(datos), hoy).ediciones.map((e) => ({
    id: `consorci:${e.id}`,
    fuente: 'consorci',
    tipo: 'curso',
    nombre: e.nombre,
    especialidad: e.especialidad,
    ...familiaYNivelDe(datos, e.especialidad),
    horas: horasDe(e.horas),
    aDistancia: e.aDistancia,
    municipio: e.municipio || null,
    inicio: e.inicio,
    fin: e.fin,
    momento: e.momento,
    inscripcion: 'sin-verificar',
    conFecha: conFechaDe(e.momento, 'sin-verificar'),
    plazo: null,
    destinatarios: 'personas-ocupadas',
    paraQuien: null,
    conIa: etiquetasDe(e.nombre).has('ia'),
    entidades: e.contacto.entidad ? [e.contacto.entidad] : [],
    enlace: e.contacto.web,
    enlaceEs: e.contacto.web ? 'entidad' : null,
  }));
}

function previstasDelConsorciEnLaBolsa(datos: Datos): CursoDeLaBolsa[] {
  const consorci = consorciDe(datos);
  if (!consorci) {
    return [];
  }
  const porCodigo = new Map<string, ReturnType<typeof previstasDelConsorci>>();
  for (const prevista of previstasDelConsorci(
    consorci,
    Object.keys(consorci.previstas),
    especialidadParaElConsorci(datos),
  )) {
    porCodigo.set(prevista.especialidad, [...(porCodigo.get(prevista.especialidad) ?? []), prevista]);
  }
  return [...porCodigo].map(([codigo, previstas]) => {
    const primera = previstas[0];
    const conWeb = previstas.find((p) => p.contacto.web);
    const entidades = [conWeb, ...previstas].map((p) => p?.contacto.entidad).filter((e): e is string => Boolean(e));
    return {
      id: `consorci-prevista:${codigo}`,
      fuente: 'consorci',
      tipo: 'prevista',
      nombre: primera?.nombre ?? codigo,
      especialidad: codigo,
      ...familiaYNivelDe(datos, codigo),
      horas: horasDe(primera?.horas),
      aDistancia: previstas.some((p) => p.aDistancia) ? true : (primera?.aDistancia ?? null),
      municipio: null,
      ...SIN_FECHAS,
      momento: 'sin-fecha',
      inscripcion: 'sin-verificar',
      conFecha: false,
      destinatarios: 'personas-ocupadas',
      conIa: etiquetasDe(primera?.nombre ?? '').has('ia'),
      entidades: [...new Set(entidades)],
      enlace: conWeb?.contacto.web ?? null,
      enlaceEs: conWeb ? ('entidad' as const) : null,
    };
  });
}

function edicionesDeFundae(datos: Datos, hoy: string): CursoDeLaBolsa[] {
  const { fundae } = datos;
  return edicionesAbiertasDeFundae(fundae, hoy).map((e) => {
    const catalogo = formacionComprobada(datos);
    const delCatalogo =
      catalogo && Object.hasOwn(catalogo.especialidades, e.especialidad)
        ? catalogo.especialidades[e.especialidad]
        : undefined;
    const nombre = nombreLegible(delCatalogo?.nombre ?? e.nombre);
    return {
      id: `fundae:${e.id}`,
      fuente: 'fundae' as const,
      tipo: 'curso' as const,
      nombre,
      especialidad: e.especialidad,
      ...familiaYNivelDe(datos, e.especialidad),
      horas: e.horas,
      aDistancia: true,
      municipio: null,
      inicio: null,
      fin: null,
      momento: 'por-iniciar' as const,
      inscripcion: 'confirmada' as const,
      conFecha: true,
      plazo: e.preinscripcion.fin,
      destinatarios: 'personas-ocupadas' as const,
      paraQuien: paraQuienDeFundae(e, { breve: true }),
      conIa: etiquetasDe(nombre).has('ia'),
      entidades: [e.entidad],
      enlace: fichaDeFundae(e.especialidad),
      enlaceEs: 'curso' as const,
    };
  });
}

function momentoDeCitilab(momento: MomentoCitilab): MomentoCurso {
  return momento === 'por-iniciar' || momento === 'iniciado' ? momento : 'sin-fecha';
}

function citilabEnLaOferta(curso: CursoCitilabOficial, hoy: string, citilabDePago: boolean): boolean {
  return !(curso.fin && curso.fin < hoy) && (citilabDePago || curso.coste.gratuito === true);
}

function cursosDeCitilab(datos: Datos, hoy: string, { citilabDePago }: OfertaDeFormacion): CursoDeLaBolsa[] {
  return (datos.citilab?.cursos ?? []).flatMap((curso) => {
    const momento = momentoCitilab(curso, hoy);
    if (!citilabEnLaOferta(curso, hoy, citilabDePago)) {
      return [];
    }
    return [
      {
        id: `citilab:${curso.id}`,
        fuente: 'citilab' as const,
        tipo: 'curso' as const,
        nombre: curso.titulo,
        especialidad: '',
        familia: null,
        nivel: null,
        horas: curso.horas,
        aDistancia: curso.modalidad === null ? null : curso.modalidad === 'en-linea',
        municipio: curso.lugar?.municipio || null,
        inicio: curso.inicio,
        fin: curso.fin,
        momento: momentoDeCitilab(momento),
        inscripcion: 'sin-verificar' as const,
        conFecha: momento === 'por-iniciar' || momento === 'periodico',
        plazo: null,
        destinatarios: null,
        paraQuien: null,
        conIa: curso.trata_ia,
        entidades: ['Citilab'],
        enlace: curso.enlace,
        enlaceEs: curso.enlace ? ('curso' as const) : null,
      },
    ];
  });
}

function distanciaCibernarium(edicion: EdicionCibernarium | undefined, original: boolean): boolean | null {
  if (!edicion) {
    return original;
  }
  return edicion.modalidad === null ? null : edicion.modalidad === 'en-linea';
}

function formacionesDelCibernarium(datos: Datos, hoy: string): CursoDeLaBolsa[] {
  return (cibernariumDelInforme(datos.barcelonaActiva, hoy)?.formaciones ?? []).map((f) => ({
    id: `cibernarium:${f.enlace.slice(f.enlace.lastIndexOf('=') + 1)}`,
    fuente: 'cibernarium' as const,
    tipo: 'curso' as const,
    nombre: f.titulo,
    especialidad: '',
    familia: null,
    nivel: null,
    horas: f.edicion?.horas ?? null,
    idioma: f.edicion?.idioma ?? null,
    ...(f.edicion ? { edicion: f.edicion } : {}),
    aDistancia: distanciaCibernarium(f.edicion, f.modalidad === 'en-linea'),
    municipio: null,
    inicio: f.inicio,
    fin: f.fin,
    momento: f.inicio <= hoy ? ('iniciado' as const) : ('por-iniciar' as const),
    inscripcion: inscripcionAbiertaHoy(f) ? ('confirmada' as const) : ('sin-verificar' as const),
    conFecha: f.inicio > hoy || inscripcionAbiertaHoy(f),
    plazo: null,
    destinatarios: null,
    paraQuien: null,
    conIa: true,
    entidades: ['Barcelona Activa (Cibernàrium)'],
    enlace: f.enlace,
    enlaceEs: 'curso' as const,
  }));
}

function formacionAbierta(datos: Datos, hoy: string, { formacionAbierta: modo }: OfertaDeFormacion): CursoDeLaBolsa[] {
  if (modo === 'no') {
    return [];
  }
  return (datos.formacionAbierta?.fichas ?? [])
    .filter((ficha) => (modo === 'gratis' || ficha.titular === 'publico') && fichaVigente(ficha, hoy))
    .map((ficha) => ({
      id: `abierta:${ficha.id}`,
      fuente: 'abierta' as const,
      tipo: 'curso' as const,
      nombre: ficha.titulo,
      especialidad: '',
      familia: null,
      nivel: null,
      horas: ficha.horas,
      aDistancia: true,
      municipio: null,
      inicio: ficha.inicio,
      fin: ficha.fin,
      momento: ficha.inicio > hoy ? ('por-iniciar' as const) : ('iniciado' as const),
      inscripcion: 'confirmada' as const,
      conFecha: true,
      plazo: null,
      destinatarios: null,
      paraQuien: ficha.dirigido_a ? `Para ${ficha.dirigido_a}` : null,
      conIa: ficha.tema === 'ia' || etiquetasDe(ficha.titulo).has('ia'),
      entidades: [ficha.entidad],
      enlace: ficha.enlace,
      enlaceEs: ficha.enlace ? ('curso' as const) : null,
    }));
}

const RANGO = { conFecha: 0, sinFecha: 1, sinConfirmar: 2 } as const;

function empezadoSinConfirmar(curso: Pick<CursoDeLaBolsa, 'momento' | 'inscripcion'>): boolean {
  return curso.momento === 'iniciado' && curso.inscripcion !== 'confirmada';
}

function ordenDeLaBolsa(a: CursoDeLaBolsa, b: CursoDeLaBolsa): number {
  const rango = (c: CursoDeLaBolsa): number => {
    if (empezadoSinConfirmar(c)) {
      return RANGO.sinConfirmar;
    }
    return c.conFecha ? RANGO.conFecha : RANGO.sinFecha;
  };
  const cuando = (c: CursoDeLaBolsa): string => c.inicio ?? (c.plazo ? '' : '9999');
  return (
    rango(a) - rango(b) ||
    cuando(a).localeCompare(cuando(b)) ||
    a.nombre.localeCompare(b.nombre, 'es') ||
    Number(a.id > b.id) - Number(a.id < b.id)
  );
}

export function bolsaDeCursos(
  datos: Datos,
  hoy: string,
  oferta: OfertaDeFormacion = OFERTA_POR_DEFECTO,
): CursoDeLaBolsa[] {
  return [
    ...cursosDelSoc(datos, hoy),
    ...edicionesDelConsorciEnLaBolsa(datos, hoy),
    ...previstasDelConsorciEnLaBolsa(datos),
    ...edicionesDeFundae(datos, hoy),
    ...cursosDeCitilab(datos, hoy, oferta),
    ...formacionesDelCibernarium(datos, hoy),
    ...formacionAbierta(datos, hoy, oferta),
  ]
    .filter((curso) => vigente(curso.nombre))
    .map((curso) => (empezadoSinConfirmar(curso) ? { ...curso, aviso: AVISO_EMPEZADO_SIN_CONFIRMAR } : curso))
    .sort(ordenDeLaBolsa);
}
