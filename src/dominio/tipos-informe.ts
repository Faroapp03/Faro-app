import type { CitilabDelInforme } from '../../compartido/contratos/tipos-citilab.ts';
import type {
  DestinatariosCurso,
  FormacionRelacionada,
  FormacionTransversal,
  MomentoCurso,
} from '../../compartido/contratos/tipos-formacion.ts';
import type { FormacionAbierta } from '../../compartido/contratos/tipos-formacion-abierta.ts';
import type { Idioma, IdiomaDeDato } from '../comun/idioma.ts';
import type { MarcaIa } from './marca-ia.ts';
import type { BloqueAcreditacion } from './tipos-acreditacion.ts';
import type {
  OcupadosEnLaZona,
  PerfilDelGrupo,
  SalarioPorEstudios,
  UsoDeclaradoDeLaIa,
  VariacionOcupados,
} from './tipos-contexto.ts';
import type { Tiempo } from './tipos-entrada.ts';
import type { FrenteAlConjunto, InformacionAdicional } from './tipos-frente-al-conjunto.ts';
import type { NecesidadesDeLaOcupacion } from './tipos-necesidades.ts';
import type { ProvinciasDeLaOcupacion } from './tipos-provincias.ts';

export type Franja = 'alta' | 'media' | 'baja';

export type Evidencia =
  | 'dato-publicado'
  | 'estimacion-oit'
  | 'estimacion-faro'
  | 'dato-persona'
  | 'sugerencia'
  | 'insuficiente';

export interface Competencia {
  uri: string;
  titulo: string;
  relacion: 'esencial' | 'opcional' | 'propuesta-faro' | 'sin-ocupacion';
  alcance?: 'grupo';
}

export interface TareaInforme {
  id: string;
  nombre: string;
  texto: string;
  tiempo: Tiempo;
  peso: number;
  valor: number | null;
  motivoSinNota?: 'estimacion-no-disponible';
  margen: [number, number] | null;
  franja: Franja | null;
  franjasPosibles?: Franja[];
  evidencia: Evidencia;
  incierta: boolean;
  origenValor: string;
  ejemplo?: true;
  referencia: { tareaOit: string; isco08: string; ocupacion: string; relacion: 'propia' | 'equivalente' } | null;
  iaPodria: string | null;
  loTuyo: string | null;
  textosIa: boolean;
  competencias: Competencia[];
}

export interface Hallazgo {
  titulo: string;
  texto: string;
  evidencia: Evidencia;
  detalle: string;
}

export interface GrupoOcupados {
  cno11: string;
  grupo: string;
  amplio: boolean;
  organismo: 'Idescat' | 'INE';
  anio: string;
  personas: number;
  pctMujeres: number | null;
  pctMenores30: number | null;
  pct55: number | null;
  variacion: VariacionOcupados | null;
}

export interface GrupoContratacion {
  cno11: string;
  grupo: string;
  personas: number;
  anterior: number | null;
  variacion: number | null;
  pctIndefinidos: number | null;
}

export interface Contexto {
  ocupados: GrupoOcupados[];
  contratacion: GrupoContratacion[];
  periodo: string | null;
  variacionConjunto: number | null;
  genero: { mujeres: number; hombres: number; fuente: string };
  pendiente: string | null;
  zona: OcupadosEnLaZona[];
  perfil: PerfilDelGrupo[];
  salario: SalarioPorEstudios | null;
  avisoCenso: string | null;
  provincias: ProvinciasDeLaOcupacion | null;
  frente: FrenteAlConjunto | null;
  adicional: InformacionAdicional | null;
}

export interface Camino {
  tipo: 'mas-cambia' | 'sigue-siendo-tuyo';
  titulo: string;
  porque: string;
  tareas: string[];
  competencias: Competencia[];
}

export interface ConfirmacionOcupacion {
  texto: string;
  palabra: string | null;
  secundario: { isco08: string; tituloIsco: string } | null;
  propuestoPorIa?: true;
}

export interface TextoSinTraducir {
  texto: string;
  idioma: IdiomaDeDato;
}

export interface ObjetivoPropuesto {
  id: string;
  huella: string;
  tarea: { id: string; texto: string; referencia: string | null };
  grupo: string;
  ambitos: string[];
  tipo: 'profesional' | 'ia';
  titulo: string;
  competencias: Competencia[];
}

type FuenteOpcion = 'sepe' | 'soc' | 'consorci' | 'citilab' | 'abierta';

export interface OpcionAprendizaje {
  id: string;
  grupo: string;
  tipo: 'especialidad' | 'curso';
  fuente: FuenteOpcion;
  nombre: string;
  idioma: Idioma;
  enlace: string | null;
  modalidad: string;
  horas: string;
  municipio: string | null;
  centro: string | null;
  inicio: string | null;
  fin: string | null;
  coste: number | null;
  relacion: string;
  adecuacion: 'sin-verificar';
  inscripcion: 'sin-verificar' | 'no-aplica';
  momento: MomentoCurso | null;
  destinatarios: DestinatariosCurso | null;
  comprobado: string | null;
  aDistancia: boolean | null;
  web: string | null;
  correo: string | null;
  telefono: string | null;
  contactoOficial?: string;
  entidadesQueLaOfrecen: number | null;
  edicionesSinFecha: number | null;
}

export interface CatalogoAprendizaje {
  version: 3;
  idioma: Idioma;
  fecha: string;
  fechaCursos: string | null;
  objetivos: ObjetivoPropuesto[];
  opciones: OpcionAprendizaje[];
  fuentes: { texto: string; idioma: IdiomaDeDato }[];
}

export const VERSION_INFORME = 2 as const;

export interface Informe {
  version: typeof VERSION_INFORME;
  idioma?: Exclude<Idioma, 'es'>;
  fecha: string;
  ocupacion: {
    esco: string | null;
    titulo: string;
    isco08: string;
    tituloIsco: string;
    media: number | null;
    gradiente: string | null;
    nivel: string;
    posicion: { masAltas: number; total: number } | null;
    confirmada?: ConfirmacionOcupacion;
  };
  tareas: TareaInforme[];
  sinIa?: { tareasPropias: number };
  semana: { alta: number; media: number; baja: number; sinDatos: number; pesoTotal: number };
  hallazgos: Hallazgo[];
  contexto: Contexto;
  caminos: Camino[];
  aprendizaje: CatalogoAprendizaje;
  plan: { cuando: string; paso: string; detalle: string }[];
  formacion: FormacionRelacionada | null;
  formacionTransversal: FormacionTransversal | null;
  usoDeclaradoIa: UsoDeclaradoDeLaIa | null;
  necesidades?: NecesidadesDeLaOcupacion[];
  acreditacion?: BloqueAcreditacion;
  citilab?: CitilabDelInforme;
  formacionAbierta?: FormacionAbierta;
  fichaBarcelonaActiva?: string;
  fuentes: { texto: string; nivel: 'oficial' | 'complementaria' | 'faro' }[];
  limites: string[];
  avisos: string[];
  sinTraducir?: TextoSinTraducir[];
  marcaIa?: MarcaIa;
  formacionNoDisponible?: true;
}

export type OtraFormacion = Pick<Informe, 'citilab' | 'formacionAbierta'>;
