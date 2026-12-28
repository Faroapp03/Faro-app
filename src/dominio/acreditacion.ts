import { diasEntreFechas } from '../../compartido/utilidades/fechas.ts';
import { fechaLarga, lista, numero } from '../comun/formato.ts';
import { IDIOMA_POR_DEFECTO, type Idioma } from '../comun/idioma.ts';
import { compararPorCodigo } from '../comun/orden.js';
import type { OcupacionConfirmada } from './ocupacion-confirmada.ts';
import { TEXTOS_ACREDITACION_ES, type TextosAcreditacion } from './textos-acreditacion.ts';
import { TEXTOS_ACREDITACION_CA } from './textos-acreditacion-ca.ts';
import type {
  BloqueAcreditacion,
  CertificadoAcreditable,
  CertificadoOficial,
  CertificadosDelSepe,
  DatosAcreditacion,
  DatosCertificadosSepe2016,
  DatosPerfilesSepe,
  EnlaceAcreditacion,
  PerfilDelSepe,
  RelacionAcreditacion,
  RequisitosAcreditacion,
  UnidadAcreditable,
  UnidadOficial,
  VarianteAcreditacion,
} from './tipos-acreditacion.ts';
import type { Datos } from './tipos-paquete.ts';

export const MAX_DIAS_COMPROBACION = 60;
const ORDEN_RELACION: Readonly<Record<RelacionAcreditacion, number>> = { ocupacion: 0, grupo: 1 };
const INTRODUCCION: Record<VarianteAcreditacion, (textos: TextosAcreditacion) => string> = {
  'por-ocupacion': (textos) => textos.existe.ocupacion,
  'por-grupo': (textos) => textos.existe.grupo,
  sanidad: (textos) => textos.sanidad,
  'solo-sepe': (textos) => textos.soloSepe,
  'sin-relacion': (textos) => textos.sinRelacion,
};

export type Relacionado = [codigo: string, relacion: RelacionAcreditacion];

type DelSepe = [codigo: string, perfil: number];

type DelInforme = [codigo: string, unidades: string[]];

export function certificadosRelacionados(
  acreditacion: Pick<DatosAcreditacion, 'certificados' | 'relaciones'>,
  ocupacion: Pick<OcupacionConfirmada, 'esco' | 'isco08'>,
): Relacionado[] {
  const { ocupaciones, grupos } = acreditacion.relaciones;
  const relacionados: Relacionado[] =
    ocupacion.esco === null
      ? (grupos[ocupacion.isco08] ?? []).map((codigo): Relacionado => [codigo, 'grupo'])
      : [...(ocupaciones[ocupacion.esco] ?? [])];
  const nivel = (codigo: string): number => (acreditacion.certificados[codigo] as CertificadoOficial).nivel;
  return relacionados.sort(
    ([a, relacionA], [b, relacionB]) =>
      ORDEN_RELACION[relacionA] - ORDEN_RELACION[relacionB] || nivel(a) - nivel(b) || compararPorCodigo(a, b),
  );
}

function certificadosDelSepe(
  perfilesSepe: DatosPerfilesSepe | undefined,
  acreditacion: Pick<DatosAcreditacion, 'certificados'>,
  ocupacion: Pick<OcupacionConfirmada, 'esco'>,
  comprobados: Relacionado[],
): DelSepe[] {
  if (!perfilesSepe || ocupacion.esco === null) {
    return [];
  }
  const yaComprobados = new Set(comprobados.map(([codigo]) => codigo));
  return (perfilesSepe.ocupaciones[ocupacion.esco] ?? []).filter(
    ([codigo]) => !yaComprobados.has(codigo) && codigo in acreditacion.certificados,
  );
}

function certificadosDelInforme(
  informe: DatosCertificadosSepe2016 | undefined,
  acreditacion: Pick<DatosAcreditacion, 'certificados'>,
  ocupacion: Pick<OcupacionConfirmada, 'esco'>,
  previos: string[],
): DelInforme[] {
  if (!informe || ocupacion.esco === null) {
    return [];
  }
  const yaEnsenados = new Set(previos);
  return (informe.ocupaciones[ocupacion.esco] ?? []).filter(
    ([codigo]) => !yaEnsenados.has(codigo) && codigo in acreditacion.certificados,
  );
}

export function varianteDe(
  relacionados: Relacionado[],
  acreditacion: Pick<DatosAcreditacion, 'no_disponibles'>,
): VarianteAcreditacion {
  const acreditables = relacionados.filter(([codigo]) => !acreditacion.no_disponibles.includes(codigo));
  if (acreditables.some(([, relacion]) => relacion === 'ocupacion')) {
    return 'por-ocupacion';
  }
  if (acreditables.length) {
    return 'por-grupo';
  }
  return relacionados.length ? 'sanidad' : 'sin-relacion';
}

function enIdioma(texto: Record<Idioma, string | null>, idioma: Idioma): string | null {
  return texto[idioma] ?? texto[idioma === 'es' ? 'ca' : 'es'];
}

function unidadAcreditable(unidad: UnidadOficial, idioma: Idioma, textos: TextosAcreditacion): UnidadAcreditable {
  const actuales = unidad.actuales.map(({ codigo, nombre }) => (nombre ? `${codigo} «${nombre}»` : codigo));
  return {
    codigo: unidad.codigo,
    nombre: enIdioma(unidad.nombre, idioma),
    modulo: unidad.modulo,
    horas: unidad.horas,
    equivalencia: actuales.length ? textos.equivalencia(lista(actuales, idioma)) : null,
  };
}

function horasDelCertificado({ horas, unidades }: CertificadoOficial): number | null {
  const deLosModulos = unidades.reduce((suma, unidad) => suma + (unidad.horas ?? 0), 0);
  return horas !== null && deLosModulos > horas ? null : horas;
}

function certificadoAcreditable(
  [codigo, relacion]: Relacionado,
  certificado: CertificadoOficial,
  idioma: Idioma,
  textos: TextosAcreditacion,
): CertificadoAcreditable {
  const nombre = enIdioma(certificado.nombre, idioma) ?? codigo;
  const datos = { nombre, codigo, nivel: certificado.nivel, unidades: certificado.unidades.length, relacion };
  return {
    codigo,
    nombre,
    nivel: certificado.nivel,
    horas: horasDelCertificado(certificado),
    relacion,
    presentacion: textos.certificado(datos),
    etiqueta: relacion === 'grupo' ? textos.etiquetaGrupo : null,
    realDecreto: certificado.real_decreto,
    enlaceBoe: certificado.boe,
    unidades: certificado.unidades.map((unidad) => unidadAcreditable(unidad, idioma, textos)),
    sePuedePedirAhora: certificado.oferta_cataluna === 'si',
  };
}

function delInformeAcreditables(
  delInforme: DelInforme[],
  acreditacion: DatosAcreditacion,
  idioma: Idioma,
  textos: TextosAcreditacion,
): CertificadoAcreditable[] {
  return delInforme
    .filter(([codigo]) => !acreditacion.no_disponibles.includes(codigo))
    .map(([codigo, unidades]) => {
      const oficial = acreditacion.certificados[codigo] as CertificadoOficial;
      const certificado = certificadoAcreditable([codigo, 'grupo'], oficial, idioma, textos);
      const nombradas = oficial.unidades
        .filter((unidad) => unidades.includes(unidad.codigo))
        .map((unidad) => enIdioma(unidad.nombre, idioma) ?? unidad.codigo);
      const datos = { ...certificado, unidades: oficial.unidades.length };
      return { ...certificado, presentacion: textos.sepe.certificadoDelInforme(datos, nombradas), etiqueta: null };
    });
}

function ordenados(certificados: CertificadoAcreditable[]): CertificadoAcreditable[] {
  return certificados.sort((a, b) => a.nivel - b.nivel || compararPorCodigo(a.codigo, b.codigo));
}

function apartadoDelSepe(
  { delSepe, delInforme }: { delSepe: DelSepe[]; delInforme: DelInforme[] },
  { acreditacion, perfilesSepe }: { acreditacion: DatosAcreditacion; perfilesSepe: DatosPerfilesSepe | undefined },
  idioma: Idioma,
  textos: TextosAcreditacion,
): CertificadosDelSepe | null {
  const porPerfil = new Map<number, CertificadoAcreditable[]>();
  for (const [codigo, perfil] of delSepe) {
    const oficial = acreditacion.certificados[codigo] as CertificadoOficial;
    if (acreditacion.no_disponibles.includes(codigo)) {
      continue;
    }
    const certificado = certificadoAcreditable([codigo, 'grupo'], oficial, idioma, textos);
    const datos = { ...certificado, unidades: oficial.unidades.length };
    const delPerfil = { ...certificado, presentacion: textos.sepe.certificado(datos), etiqueta: null };
    porPerfil.set(perfil, [...(porPerfil.get(perfil) ?? []), delPerfil]);
  }
  const perfiles = [...porPerfil.entries()].flatMap(([perfil, certificados]): PerfilDelSepe[] => {
    if (!perfilesSepe) {
      return [];
    }
    const [nombre, anio] = perfilesSepe.perfiles[perfil] as DatosPerfilesSepe['perfiles'][number];
    return [{ nota: textos.sepe.nota(nombre, anio), anio, certificados: ordenados(certificados) }];
  });
  const informe = delInformeAcreditables(delInforme, acreditacion, idioma, textos);
  if (informe.length) {
    perfiles.push({ nota: textos.sepe.notaInforme, anio: null, certificados: ordenados(informe) });
  }
  return perfiles.length ? { titulo: textos.sepe.titulo, perfiles } : null;
}

function requisitosDe(
  certificados: CertificadoAcreditable[],
  horasNivel1: number | null,
  textos: TextosAcreditacion,
): RequisitosAcreditacion[] {
  const niveles = [...new Set(certificados.map(({ nivel }) => nivel))].sort();
  const grupos = [niveles.filter((nivel) => nivel === 1), niveles.filter((nivel) => nivel !== 1)];
  return grupos
    .filter((grupo) => grupo.length)
    .map((grupo) => {
      const nivel1 = grupo[0] === 1;
      const { documentacion, edad, experiencia, justificar, identificacion } = textos.requisitos;
      return {
        niveles: grupo,
        titulo: textos.requisitosTitulo(grupo),
        lista: [documentacion, edad(nivel1), experiencia(nivel1, horasNivel1), justificar, identificacion],
      };
    });
}

function enlacesDe(
  acreditacion: DatosAcreditacion,
  conCertificados: boolean,
  idioma: Idioma,
  textos: TextosAcreditacion,
): EnlaceAcreditacion[] {
  const claves = conCertificados
    ? (['tramite', 'agencia', 'orientacion', 'expedicion'] as const)
    : (['orientacion'] as const);
  return claves.map((clave) => {
    const urls = acreditacion.enlaces[clave];
    return { texto: textos.enlaces[clave], url: urls[idioma] ?? urls.ca };
  });
}

function textosEn(idioma: Idioma): TextosAcreditacion {
  return idioma === 'ca' ? TEXTOS_ACREDITACION_CA : TEXTOS_ACREDITACION_ES;
}

export function comprobacionAntigua(comprobado: string, hoy: string): boolean {
  return !(diasEntreFechas(comprobado, hoy) <= MAX_DIAS_COMPROBACION);
}

function escalaDelServicio(
  memoria: DatosAcreditacion['memoria_fpcat'],
  textos: TextosAcreditacion,
): Pick<BloqueAcreditacion, 'escala'> {
  if (!memoria) {
    return {};
  }
  const [desde = '', hasta = ''] = memoria.periodo.split('-');
  const escala = textos.escala({
    personas: numero(memoria.personas_con_cualificacion_entera),
    pendientes: numero(memoria.solicitudes_pendientes),
    puntos: numero(memoria.puntos_de_orientacion),
    desde,
    hasta,
    pagina: memoria.pagina,
  });
  return { escala };
}

interface SeleccionAcreditacion {
  acreditacion: DatosAcreditacion;
  certificados: CertificadoAcreditable[];
  sepe: CertificadosDelSepe | null;
  variante: VarianteAcreditacion;
  antigua: boolean;
  fecha: string;
}

function presentarBloque(
  { acreditacion, certificados, sepe, variante, antigua, fecha }: SeleccionAcreditacion,
  idioma: Idioma,
  textos: TextosAcreditacion,
): BloqueAcreditacion {
  const todos = [...certificados, ...(sepe?.perfiles.flatMap((perfil) => perfil.certificados) ?? [])];
  const hayCertificados = todos.length > 0;
  return {
    variante,
    titulo: textos.titulo,
    introduccion: INTRODUCCION[variante](textos),
    certificados,
    comprueba: hayCertificados ? textos.comprueba(fecha) : null,
    requisitos: hayCertificados ? requisitosDe(todos, acreditacion.horas_nivel_1, textos) : [],
    horasNivel1: acreditacion.horas_nivel_1,
    comoFunciona: hayCertificados ? textos.comoFunciona : null,
    dondeInformarse: textos.cornella(acreditacion.punto_de_informacion?.telefono ?? null),
    ...escalaDelServicio(acreditacion.memoria_fpcat, textos),
    expedicion: hayCertificados ? textos.expedicion : null,
    enlaces: enlacesDe(acreditacion, hayCertificados, idioma, textos),
    sepe,
    fuente: textos.fuente(fecha),
    comprobado: acreditacion.comprobado,
    ofertaActualizada: acreditacion.oferta_actualizada,
    comprobacionAntigua: antigua,
  };
}

export function bloqueDeAcreditacion(
  datos: Pick<Datos, 'acreditacion' | 'perfilesSepe' | 'certificadosSepe2016'>,
  ocupacion: Pick<OcupacionConfirmada, 'esco' | 'isco08'>,
  hoy: string,
  idioma: Idioma = IDIOMA_POR_DEFECTO,
): BloqueAcreditacion | null {
  const acreditacion = datos.acreditacion;
  if (!acreditacion) {
    return null;
  }
  const textos = textosEn(idioma);
  const relacionados = certificadosRelacionados(acreditacion, ocupacion);
  const delSepe = certificadosDelSepe(datos.perfilesSepe, acreditacion, ocupacion, relacionados);
  const previos = [...relacionados, ...delSepe].map(([codigo]) => codigo);
  const delInforme = certificadosDelInforme(datos.certificadosSepe2016, acreditacion, ocupacion, previos);
  const certificados = relacionados
    .filter(([codigo]) => !acreditacion.no_disponibles.includes(codigo))
    .map((relacionado) =>
      certificadoAcreditable(
        relacionado,
        acreditacion.certificados[relacionado[0]] as CertificadoOficial,
        idioma,
        textos,
      ),
    );
  const antigua = comprobacionAntigua(acreditacion.comprobado, hoy);
  const fecha = fechaLarga(acreditacion.comprobado, idioma);
  const fuentesSepe = { acreditacion, perfilesSepe: datos.perfilesSepe };
  const sepe = apartadoDelSepe({ delSepe, delInforme }, fuentesSepe, idioma, textos);
  const comprobada = varianteDe(relacionados, acreditacion);
  const variante = comprobada === 'sin-relacion' && sepe ? 'solo-sepe' : comprobada;
  return presentarBloque({ acreditacion, certificados, sepe, variante, antigua, fecha }, idioma, textos);
}
