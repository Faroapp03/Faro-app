import type { Datos } from '../../../../src/dominio/tipos-paquete.ts';
import { nombreDelSepe } from './denominaciones.ts';
import notasCno11 from './denominaciones-cno11.json' with { type: 'json' };
import { esGenerica } from './genericas.ts';
import { coincidencia, formaComun, palabrasDe } from './palabras.ts';

const FUENTES_OFICIALES = Object.freeze({
  notasIne: true,
  titulosCco: true,
  titulosCno: false,
});

const CIFRAS_CNO = 4;

const ocupacionesPorDatos = new WeakMap<Datos, ReadonlyMap<string, OcupacionesDeUnCno>>();

function anotar(mapa: Map<string, string[]>, clave: string, valor: string): void {
  const lista = mapa.get(clave);
  if (!lista) {
    mapa.set(clave, [valor]);
  } else if (!lista.includes(valor)) {
    lista.push(valor);
  }
}

interface OcupacionesDeUnCno {
  candidatas: readonly string[];
  delSepe: ReadonlySet<string>;
}

function ocupacionesDeCadaCno(datos: Datos): ReadonlyMap<string, OcupacionesDeUnCno> {
  const guardado = ocupacionesPorDatos.get(datos);
  if (guardado) {
    return guardado;
  }
  const porSepe = new Map<string, string[]>();
  for (const [esco, enlaces] of Object.entries(datos.eures?.ocupaciones ?? {})) {
    for (const [codigo] of enlaces) {
      if (datos.esco.ocupaciones[esco] && /^\d{4}/.test(codigo)) {
        anotar(porSepe, codigo.slice(0, CIFRAS_CNO), esco);
      }
    }
  }
  const porIsco = new Map<string, string[]>();
  for (const [esco, { isco08 }] of Object.entries(datos.esco.ocupaciones)) {
    anotar(porIsco, isco08, esco);
  }
  const porCno = new Map<string, string[]>();
  for (const [isco08, correspondencias] of Object.entries(datos.clasificaciones.isco08_a_cno11)) {
    for (const { cno11 } of correspondencias) {
      for (const esco of porIsco.get(isco08) ?? []) {
        anotar(porCno, cno11, esco);
      }
    }
  }
  const resultado = new Map(
    [...porCno].map(([cno11, candidatas]) => [cno11, { candidatas, delSepe: new Set(porSepe.get(cno11) ?? []) }]),
  );
  ocupacionesPorDatos.set(datos, resultado);
  return resultado;
}

function palabrasQueCuentan(texto: string): string[] {
  return palabrasDe(texto)
    .map(formaComun)
    .filter((palabra) => !esGenerica(palabra));
}

function parecido(palabras: readonly string[], deLaOcupacion: readonly string[]): number {
  return palabras.reduce(
    (suma, palabra) => suma + Math.max(0, ...deLaOcupacion.map((otra) => coincidencia(palabra, otra, false))),
    0,
  );
}

function nivel(esco: string): number {
  return esco.split('.').length;
}

interface Candidata {
  esco: string;
  parecido: number;
  delSepe: boolean;
}

function gana(una: Candidata, otra: Candidata): boolean {
  if (una.parecido !== otra.parecido) {
    return una.parecido > otra.parecido;
  }
  if (una.delSepe !== otra.delSepe) {
    return una.delSepe;
  }
  return nivel(una.esco) !== nivel(otra.esco) ? nivel(una.esco) < nivel(otra.esco) : una.esco < otra.esco;
}

function laQueCorresponde(
  denominacion: string,
  { candidatas, delSepe }: OcupacionesDeUnCno,
  nombresDe: (esco: string) => readonly string[],
): string | undefined {
  const palabras = palabrasQueCuentan(denominacion);
  let mejor: Candidata | undefined;
  for (const esco of candidatas) {
    const candidata = { esco, parecido: parecido(palabras, nombresDe(esco)), delSepe: delSepe.has(esco) };
    if (!mejor || gana(candidata, mejor)) {
      mejor = candidata;
    }
  }
  return mejor?.esco;
}

function ligar(
  datos: Datos,
  porGrupo: Iterable<readonly [string, readonly string[]]>,
  nombresDe: (esco: string) => readonly string[],
): Map<string, string[]> {
  const ocupaciones = ocupacionesDeCadaCno(datos);
  const porOcupacion = new Map<string, string[]>();
  for (const [grupo, denominaciones] of porGrupo) {
    const delGrupo = ocupaciones.get(grupo);
    for (const denominacion of delGrupo ? denominaciones : []) {
      const esco = laQueCorresponde(denominacion, delGrupo as OcupacionesDeUnCno, nombresDe);
      if (esco) {
        anotar(porOcupacion, esco, denominacion);
      }
    }
  }
  return porOcupacion;
}

function nombreDelIne(denominacion: string): string {
  return nombreDelSepe(denominacion.replace(/[()]/gu, ' '));
}

function nombresCastellanos(datos: Datos): (esco: string) => readonly string[] {
  const cache = new Map<string, string[]>();
  return (esco) => {
    const guardado = cache.get(esco);
    if (guardado) {
      return guardado;
    }
    const ocupacion = datos.esco.ocupaciones[esco];
    const palabras = palabrasQueCuentan([ocupacion?.titulo ?? '', ...(ocupacion?.alternativos ?? [])].join(' '));
    cache.set(esco, palabras);
    return palabras;
  };
}

const castellanasPorDatos = new WeakMap<Datos, ReadonlyMap<string, readonly string[]>>();
const catalanasPorDatos = new WeakMap<Datos, ReadonlyMap<string, readonly string[]>>();

function titulosDeGruposPrimarios(titulos: Readonly<Record<string, string>>): [string, string[]][] {
  return Object.entries(titulos)
    .filter(([codigo, titulo]) => codigo.length === CIFRAS_CNO && titulo)
    .map(([codigo, titulo]) => [codigo, [titulo]]);
}

export function denominacionesCastellanas(datos: Datos): ReadonlyMap<string, readonly string[]> {
  const guardado = castellanasPorDatos.get(datos);
  if (guardado) {
    return guardado;
  }
  const grupos: [string, string[]][] = [];
  if (FUENTES_OFICIALES.notasIne) {
    grupos.push(
      ...Object.entries(notasCno11.grupos).map(
        ([grupo, nombres]) => [grupo, nombres.map(nombreDelIne).filter(Boolean)] as [string, string[]],
      ),
    );
  }
  if (FUENTES_OFICIALES.titulosCno) {
    const titulos = Object.fromEntries(
      Object.entries(datos.clasificaciones.cno11).map(([codigo, { titulo }]) => [codigo, titulo]),
    );
    grupos.push(...titulosDeGruposPrimarios(titulos));
  }
  const ligadas = ligar(datos, grupos, nombresCastellanos(datos));
  castellanasPorDatos.set(datos, ligadas);
  return ligadas;
}

export function denominacionesCatalanas(datos: Datos): ReadonlyMap<string, readonly string[]> {
  const guardado = catalanasPorDatos.get(datos);
  if (guardado) {
    return guardado;
  }
  const catalan = datos.catalan;
  const grupos = FUENTES_OFICIALES.titulosCco && catalan ? titulosDeGruposPrimarios(catalan.grupos_cno11 ?? {}) : [];
  const nombresDe = (esco: string) => palabrasQueCuentan(catalan?.ocupaciones[esco] ?? '');
  const ligadas = ligar(datos, grupos, nombresDe);
  catalanasPorDatos.set(datos, ligadas);
  return ligadas;
}
