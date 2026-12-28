import { gruposPublicados } from './grupos-del-censo.ts';
import type { Lengua } from './lengua.ts';
import type {
  DatosSalarios,
  EscalonDeEstudios,
  PerfilCenso,
  PerfilDelGrupo,
  SalarioPorEstudios,
} from './tipos-contexto.ts';
import type { Datos } from './tipos-paquete.ts';

const ESCALONES: readonly { readonly escalon: EscalonDeEstudios; readonly enLaEncuesta: string }[] = [
  { escalon: 'obligatoria', enLaEncuesta: 'Primera etapa de Educación Secundaria y similar' },
  { escalon: 'secundaria', enLaEncuesta: 'Educación secundaria segunda etapa' },
  { escalon: 'fpSuperior', enLaEncuesta: 'Enseñanzas de Formación Profesional de Grado Superior y similares' },
  { escalon: 'grado', enLaEncuesta: 'Grado (240 ETCS), Diplomatura, Ingeniería Técnica y similares' },
];

const PESO_EN_EL_PERFIL: Readonly<Record<EscalonDeEstudios, (estudios: PerfilDelGrupo['estudios']) => number>> = {
  obligatoria: (estudios) => estudios.obligatoria,
  secundaria: (estudios) => estudios.bachillerato + estudios.fpGradoMedio,
  fpSuperior: (estudios) => estudios.fpGradoSuperior,
  grado: (estudios) => estudios.universitarios,
};

export interface SalariosDelGranGrupo {
  perfil: PerfilDelGrupo;
  granGrupo: string;
  anio: number;
  salarios: DatosSalarios['grandes_grupos'][string] | undefined;
}

function perfilDe(codigo: string, perfil: PerfilCenso, lengua: Lengua): Omit<PerfilDelGrupo, 'amplio'> {
  const { estudios, situacion } = perfil;
  return {
    cno11: codigo,
    grupo: lengua.tituloCno(codigo),
    estudios: {
      obligatoria: estudios.hasta_secundaria_obligatoria,
      bachillerato: estudios.bachillerato,
      fpGradoMedio: estudios.fp_grado_medio,
      fpGradoSuperior: estudios.fp_grado_superior,
      universitarios: estudios.universitarios,
    },
    situacion: {
      indefinido: situacion.indefinido,
      temporal: situacion.temporal,
      cuentaPropia: situacion.cuenta_propia,
    },
  };
}

function posicionDelEscalonMasFrecuente(estudios: PerfilDelGrupo['estudios']): number {
  const pesos = ESCALONES.map(({ escalon }) => PESO_EN_EL_PERFIL[escalon](estudios));
  return pesos.indexOf(Math.max(...pesos));
}

function escalonesComparados(masFrecuente: number, salarios: Record<string, number>): typeof ESCALONES | null {
  const tiene = (indice: number): boolean => {
    const nombre = ESCALONES[indice]?.enLaEncuesta;
    return nombre !== undefined && salarios[nombre] !== undefined;
  };
  if (!tiene(masFrecuente)) {
    return null;
  }
  if (tiene(masFrecuente + 1)) {
    return ESCALONES.slice(masFrecuente, masFrecuente + 2);
  }
  if (tiene(masFrecuente - 1)) {
    return ESCALONES.slice(masFrecuente - 1, masFrecuente + 1);
  }
  return null;
}

export function perfilesDelGrupo(datos: Datos, cnos: string[], lengua: Lengua): PerfilDelGrupo[] {
  const censo = datos.censo;
  if (!censo) {
    return [];
  }
  const vale = (perfil: PerfilCenso): boolean => perfil.personas >= censo.min_personas_perfil;
  const grupos = gruposPublicados(datos, cnos, { de3: censo.perfil_cno3, de2: censo.perfil_cno2, vale });
  return grupos.map(({ codigo, amplio, cifras }) => ({ ...perfilDe(codigo, cifras, lengua), amplio }));
}

export function salariosDelGranGrupo(datos: Datos, perfiles: PerfilDelGrupo[]): SalariosDelGranGrupo | null {
  if (!datos.salarios || perfiles.length !== 1) {
    return null;
  }
  const perfil = perfiles[0] as PerfilDelGrupo;
  const granGrupo = perfil.cno11.charAt(0);
  return { perfil, granGrupo, anio: datos.salarios.anio, salarios: datos.salarios.grandes_grupos[granGrupo] };
}

export function salarioPorEstudios(
  datos: Datos,
  perfiles: PerfilDelGrupo[],
  lengua: Lengua,
): SalarioPorEstudios | null {
  const delGranGrupo = salariosDelGranGrupo(datos, perfiles);
  if (!delGranGrupo) {
    return null;
  }
  const { perfil, granGrupo, anio } = delGranGrupo;
  const salarios = delGranGrupo.salarios?.estudios ?? {};
  const comparados = escalonesComparados(posicionDelEscalonMasFrecuente(perfil.estudios), salarios);
  if (!comparados) {
    return null;
  }
  return {
    anio,
    granGrupo,
    titulo: lengua.tituloCno(granGrupo),
    escalones: comparados.map(({ escalon, enLaEncuesta }) => ({ escalon, euros: salarios[enLaEncuesta] as number })),
  };
}
