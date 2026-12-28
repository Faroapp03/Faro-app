import { evaluarClasificacion } from '../../src/catalogo-cursos/clasificacion.ts';
import type { EntregaCatalogo, OfertaCatalogo } from '../../src/catalogo-cursos/contrato.ts';
import type { FichaListado } from '../../src/catalogo-cursos/listado.ts';
import { formacionGratuita, proyectarListado } from '../../src/catalogo-cursos/proyeccion-listado.ts';
import type { CompaneroAprendizaje, MotivoDescarte } from '../../src/seleccion-formacion/contrato.ts';
import { seleccionarFormacion } from '../../src/seleccion-formacion/seleccionar.ts';

export type EstadoDato = 'fuente' | 'orientacion-faro' | 'por-confirmar';
export interface DatoFotografiado {
  readonly valor: unknown;
  readonly origen: string | null;
  readonly estado: EstadoDato;
}
export interface UnidadFotografiada {
  readonly clave: string;
  readonly fuente: string;
  readonly titulo: string;
  readonly datos: Readonly<Record<string, DatoFotografiado>>;
}

const HUELLA_NULA = '0000000000000000000000000000000000000000000000000000000000000000';
const IDIOMAS_DEL_PLAN = ['ca', 'en', 'es'] as const;
const DESCARTES_PREVIOS_AL_IDIOMA: readonly MotivoDescarte[] = ['coste_no_acreditado', 'sin_oferta_vigente'];
const ORIGENES_IDIOMA_DE_LA_FUENTE = new Set(['edicion', 'programa', 'norma-general']);

function idiomaDeLaFicha(ficha: FichaListado): DatoFotografiado {
  const valores = ficha.idiomas.filter((idioma) => idioma !== 'no-indicado');
  const origen = ficha.origenIdioma;
  if (valores.length === 0) {
    return { valor: [], origen, estado: 'por-confirmar' };
  }
  const estado = origen === null || ORIGENES_IDIOMA_DE_LA_FUENTE.has(origen) ? 'fuente' : 'orientacion-faro';
  return { valor: valores, origen, estado };
}

function nivelDeLaFicha(ficha: FichaListado): DatoFotografiado {
  const { valor, origen, literal } = ficha.nivel;
  if (valor === null) {
    return { valor: null, origen, estado: 'por-confirmar' };
  }
  return { valor: { literal, nivel: valor }, origen, estado: origen === 'fuente' ? 'fuente' : 'orientacion-faro' };
}

function mismaLista(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((valor, indice) => valor === b[indice]);
}

function materiaDeLaFicha(ficha: FichaListado, oferta: OfertaCatalogo): DatoFotografiado {
  const temas = ficha.temas.filter((tema) => tema !== 'no-indicado');
  if (temas.length === 0) {
    return { valor: [], origen: null, estado: 'por-confirmar' };
  }
  const evaluacion = evaluarClasificacion(oferta);
  const revisada =
    (evaluacion.revision.estado === 'aplicada' || evaluacion.revisionContenido?.estado === 'aplicada') &&
    mismaLista(ficha.temas, evaluacion.metadatos.temas);
  return {
    valor: temas,
    origen: revisada ? 'revision-editorial' : 'otra-orientacion-de-faro',
    estado: 'orientacion-faro',
  };
}

function companeroDe(catalogo: EntregaCatalogo, oferta: OfertaCatalogo): CompaneroAprendizaje {
  const registro = { id: 'foto-clasificacion', version: '1', sha256: HUELLA_NULA };
  const metodo = { nombre: 'foto-clasificacion', version: '1' };
  const revision = { tipo: 'automatizada', referencia: 'foto', metodo, fecha_utc: '' } as const;
  return {
    schema_version: 1,
    catalogo: { sha256: '', bytes: 0, revision: catalogo.revision },
    registro,
    registro_json: '',
    fichas: [
      {
        programa_id: oferta.unidad.programa_id,
        idioma_ficha: null,
        aprendizaje: { schema_version: 1, registro, contenido_observado: true, afirmaciones: [] },
        requisitos: 'publicados',
        cobertura: [],
        revision,
      },
    ],
    caminos: [],
  };
}

function descarteDelPlan(catalogo: EntregaCatalogo, oferta: OfertaCatalogo, idiomas: readonly string[], ahora: number) {
  const aislado = { ...catalogo, ofertas: [oferta] };
  const preferencias = {
    etapa: 'inicial',
    idiomas,
    modalidad: 'cualquiera',
    aceptaRegistro: true,
    requisitosConfirmados: [],
    excluidos: [],
  } as const;
  const seleccion = seleccionarFormacion(aislado, companeroDe(catalogo, oferta), preferencias, ahora);
  return seleccion.descartes[0]?.motivo ?? null;
}

function seleccionDelPlan(catalogo: EntregaCatalogo, oferta: OfertaCatalogo, ahora: number): DatoFotografiado {
  const motivo = descarteDelPlan(catalogo, oferta, IDIOMAS_DEL_PLAN, ahora);
  const admitidos = IDIOMAS_DEL_PLAN.filter((idioma) => {
    const descarte = descarteDelPlan(catalogo, oferta, [idioma], ahora);
    return descarte !== 'idioma_no_acreditado' && !DESCARTES_PREVIOS_AL_IDIOMA.includes(descarte as MotivoDescarte);
  });
  return { valor: admitidos, origen: motivo, estado: admitidos.length ? 'fuente' : 'por-confirmar' };
}

export function claveDeUnidad(tipo: string, id: string): string {
  return JSON.stringify([tipo, id]);
}

export function instanteDeLaFoto(catalogo: EntregaCatalogo): number {
  return Date.parse(catalogo.corte_proyeccion_utc) + 1;
}

export function fotoDeCursos(catalogo: EntregaCatalogo): UnidadFotografiada[] {
  const ofertas = new Map(catalogo.ofertas.map((o) => [claveDeUnidad(o.unidad.tipo, o.unidad.id), o]));
  const ahora = instanteDeLaFoto(catalogo);
  return proyectarListado(catalogo).ofertas.map((ficha) => {
    const oferta = ofertas.get(ficha.identidad);
    if (!oferta || !formacionGratuita(oferta)) {
      throw new Error('Ficha del listado sin oferta gratuita en el catálogo');
    }
    return {
      clave: ficha.identidad,
      fuente: oferta.proveedor_id,
      titulo: ficha.titulo_programa,
      datos: {
        idioma: idiomaDeLaFicha(ficha),
        materia: materiaDeLaFicha(ficha, oferta),
        nivel: nivelDeLaFicha(ficha),
        plan_idioma: seleccionDelPlan(catalogo, oferta, ahora),
      },
    };
  });
}
