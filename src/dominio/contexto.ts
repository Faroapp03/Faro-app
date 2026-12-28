import { lista } from '../comun/formato.ts';
import { frenteAlConjunto } from './frente-al-conjunto.ts';
import { informacionAdicional } from './informacion-adicional.ts';
import type { Lengua } from './lengua.ts';
import { perfilesDelGrupo, salarioPorEstudios } from './perfil-del-grupo.ts';
import { ocupadosEnLaZona, personasOcupadas } from './personas-ocupadas.ts';
import { provinciasDeLaOcupacion } from './provincias.ts';
import type { Contexto, GrupoContratacion } from './tipos-informe.ts';
import type { Datos, DatosCambra, DatosCataluna } from './tipos-paquete.ts';

export const MAX_GRUPOS = 4;

const CIFRAS_CNO4 = 4;

const NIVELES_EURES_DESEMPATE: readonly NivelEuresDesempate[] = Object.freeze(['exacta', 'cercana']);

type NivelEuresDesempate = 'exacta' | 'cercana';

function codigosEures(datos: Datos, esco: string, nivel: NivelEuresDesempate): Set<string> {
  const correspondencias = datos.eures?.ocupaciones[esco] ?? [];
  return new Set(
    correspondencias.filter(([, relacion]) => relacion === nivel).map(([codigo]) => codigo.slice(0, CIFRAS_CNO4)),
  );
}

function generoSegunCambra(cambra: DatosCambra, lengua: Lengua): Contexto['genero'] {
  return {
    mujeres: cambra.genero.mujeres_exposicion_media_o_alta,
    hombres: cambra.genero.hombres_exposicion_media_o_alta,
    fuente: lengua.textos.contexto.fuenteGenero(cambra.genero.pagina_impresa),
  };
}

function contextoVacio(genero: Contexto['genero'], pendiente: string): Contexto {
  return {
    ocupados: [],
    contratacion: [],
    periodo: null,
    variacionConjunto: null,
    genero,
    pendiente,
    zona: [],
    perfil: [],
    salario: null,
    avisoCenso: null,
    provincias: null,
    frente: null,
    adicional: null,
  };
}

function gruposContratacion(cataluna: DatosCataluna, cnos: string[], lengua: Lengua): GrupoContratacion[] {
  return cnos.flatMap((cno): GrupoContratacion[] => {
    const contratacion = cataluna.contratacion_cno4[cno];
    const personas = contratacion?.personas_contratadas ?? 0;
    if (!contratacion || !(personas > 0)) {
      return [];
    }
    return [
      {
        cno11: cno,
        grupo: lengua.tituloCno(cno),
        personas,
        anterior: contratacion.personas_contratadas_anterior,
        variacion: contratacion.variacion_pct,
        pctIndefinidos: contratacion.pct_indefinidos,
      },
    ];
  });
}

function variacionDeCataluna(datos: Datos, cataluna: DatosCataluna): number | null {
  const observatori = datos.observatori;
  const publicada =
    observatori && observatori.periodo === cataluna.periodo_contratacion
      ? observatori.cataluna.total.variacion_personas_contratadas
      : null;
  return publicada ?? cataluna.variacion_conjunto_ocupaciones;
}

function porTamano<T extends { personas: number }>(grupos: readonly T[]): T[] {
  return grupos.toSorted((a, b) => b.personas - a.personas);
}

export function codigosCno(datos: Datos, esco: string | null, isco: string): string[] {
  const correspondenciaIne = datos.clasificaciones.isco08_a_cno11[isco] ?? [];
  const ine = [...new Set(correspondenciaIne.map((fila) => fila.cno11))].sort();
  if (ine.length <= 1 || esco === null) {
    return ine;
  }
  for (const nivel of NIVELES_EURES_DESEMPATE) {
    const eures = codigosEures(datos, esco, nivel);
    const enAmbas = ine.filter((codigo) => eures.has(codigo));
    if (enAmbas.length === 1) {
      return enAmbas;
    }
  }
  return ine;
}

export function contextoCataluna(datos: Datos, esco: string | null, isco: string, lengua: Lengua): Contexto {
  const textos = lengua.textos.contexto;
  const genero = generoSegunCambra(datos.cambra, lengua);
  const cataluna = datos.cataluna;
  if (!cataluna) {
    return contextoVacio(genero, textos.sinDatosCataluna);
  }
  const cnos = codigosCno(datos, esco, isco);
  if (cnos.length > MAX_GRUPOS) {
    return contextoVacio(genero, textos.demasiadosGrupos(cnos.length, lista(cnos, lengua.idioma)));
  }
  const ocupados = porTamano(personasOcupadas(datos, cataluna, cnos, lengua));
  const contratacion = porTamano(gruposContratacion(cataluna, cnos, lengua));
  const perfil = perfilesDelGrupo(datos, cnos, lengua);
  const hayDatos = ocupados.length > 0 || contratacion.length > 0;
  const variacionConjunto = variacionDeCataluna(datos, cataluna);
  return {
    ocupados,
    contratacion,
    periodo: lengua.original(cataluna.periodo_contratacion, 'es'),
    variacionConjunto,
    genero,
    pendiente: hayDatos ? null : textos.sinDatosOcupacion,
    zona: ocupadosEnLaZona(datos, ocupados, lengua),
    perfil,
    salario: salarioPorEstudios(datos, perfil, lengua),
    avisoCenso: ocupados.length > 0 || perfil.length > 0 ? textos.avisoCenso : null,
    provincias: provinciasDeLaOcupacion(datos.observatori, contratacion, lengua),
    frente: frenteAlConjunto(datos, { ocupados, contratacion, perfil, variacionConjunto }, lengua),
    adicional: informacionAdicional(datos, contratacion, perfil, lengua),
  };
}
