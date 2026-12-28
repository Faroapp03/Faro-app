import { inicioDelComplemento } from './complemento.ts';
import { partirOficioYLugar, type TextoPartido } from './contexto.ts';
import { corregir } from './correccion.ts';
import { expresionesFijas } from './expresiones.ts';
import type { Indice } from './indice.ts';
import {
  derivada,
  formaComun,
  fraseSinGenero,
  MIN_LETRAS_PREFIJO,
  palabrasDe,
  sinPresentacion,
  VALOR_DEL_PREFIJO,
} from './palabras.ts';
import { palabrasDeNombre } from './palabras-de-nombre.ts';

const FACTOR_LUGAR = 1;

const FACTOR_COMPLEMENTO = 0.75;

export interface Correccion {
  de: string;
  a: string;
}

const EXPANSIONES_DE_CONSULTA: ReadonlyMap<string, string> = new Map([
  ['guias', 'guia'],
  ['jefes', 'jefe'],
  ['jefas', 'jefe'],
]);

const EQUIVALENCIAS_DE_DICCIONARIO: ReadonlyMap<string, string> = new Map([
  ['bus', 'autobus'],
  ['buses', 'autobus'],
  ['busos', 'autobus'],
  ['chofer', 'conductor'],
  ['choferes', 'conductor'],
  ['xofer', 'conductor'],
  ['xofers', 'conductor'],
  ['docente', 'profesor'],
  ['docentes', 'profesor'],
  ['docent', 'professor'],
  ['docents', 'professor'],
  ['profe', 'profesor'],
  ['profes', 'profesor'],
  ['poli', 'policia'],
]);

function formaComunDeConsulta(palabra: string): string {
  return formaComun(EQUIVALENCIAS_DE_DICCIONARIO.get(palabra) ?? EXPANSIONES_DE_CONSULTA.get(palabra) ?? palabra);
}

const LETRAS_DE_UN_PLURAL_CORTO = MIN_LETRAS_PREFIJO + 1;

function formaEnElIndice(catalogo: Indice): (palabra: string) => string {
  return (palabra) => {
    const forma = formaComunDeConsulta(palabra);
    const singular = palabra.slice(0, -1);
    const pluralCorto = palabra.length === LETRAS_DE_UN_PLURAL_CORTO && palabra.endsWith('s');
    return !catalogo.apariciones.has(forma) && pluralCorto && catalogo.apariciones.has(singular) ? singular : forma;
  };
}

export interface Consulta {
  palabras: string[];
  frase: string;
  peso: (palabra: string) => number;
  pesoTotal: number;
  nombres: Set<string>;
  parecidas: ReadonlyMap<string, readonly string[]>;
  oficio: readonly string[];
  complemento: ReadonlySet<string>;
  expresiones: readonly (readonly [string, string])[];
  correcciones: readonly Correccion[];
}

interface PalabraBuscada {
  peso: number;
  cobertura: number;
}

function primeraDesde(vocabulario: string[], palabra: string): number {
  let desde = 0;
  let hasta = vocabulario.length;
  while (desde < hasta) {
    const medio = (desde + hasta) >> 1;
    if ((vocabulario[medio] as string) < palabra) {
      desde = medio + 1;
    } else {
      hasta = medio;
    }
  }
  return desde;
}

function principiosEnElVocabulario(catalogo: Indice, palabra: string, soloDerivadas: boolean): string[] {
  const principios: string[] = [];
  for (let letras = MIN_LETRAS_PREFIJO; letras < palabra.length; letras++) {
    const principio = palabra.slice(0, letras);
    if (catalogo.apariciones.has(principio) && (!soloDerivadas || derivada(principio, palabra))) {
      principios.push(principio);
    }
  }
  return principios;
}

function continuacionesEnElVocabulario(catalogo: Indice, palabra: string, soloDerivadas: boolean): string[] {
  const { vocabulario } = catalogo;
  const continuaciones: string[] = [];
  for (
    let i = primeraDesde(vocabulario, palabra);
    i < vocabulario.length && (vocabulario[i] as string).startsWith(palabra);
    i++
  ) {
    if (vocabulario[i] !== palabra && (!soloDerivadas || derivada(palabra, vocabulario[i] as string))) {
      continuaciones.push(vocabulario[i] as string);
    }
  }
  return continuaciones;
}

function parecidas(catalogo: Indice, palabra: string, soloDerivadas: boolean): string[] {
  const encontradas = catalogo.apariciones.has(palabra) ? [palabra] : [];
  if (palabra.length < MIN_LETRAS_PREFIJO) {
    return encontradas;
  }
  return [
    ...encontradas,
    ...principiosEnElVocabulario(catalogo, palabra, soloDerivadas),
    ...continuacionesEnElVocabulario(catalogo, palabra, soloDerivadas),
  ];
}

export function posicionesCandidatas(catalogo: Indice, consulta: Consulta): number[] {
  const posiciones = new Set<number>();
  for (const palabra of consulta.palabras) {
    for (const parecida of consulta.parecidas.get(palabra) ?? []) {
      for (const posicion of catalogo.apariciones.get(parecida) ?? []) {
        posiciones.add(posicion);
      }
    }
  }
  return [...posiciones].sort((a, b) => a - b);
}

function palabraBuscada(catalogo: Indice, palabra: string, suyas: readonly string[]): PalabraBuscada {
  const propia = catalogo.rareza.get(palabra);
  if (propia !== undefined) {
    return { peso: propia, cobertura: 1 };
  }
  const pesos = suyas.map((parecida) => catalogo.rareza.get(parecida) ?? 0);
  return pesos.length
    ? { peso: pesos.reduce((mayor, peso) => Math.max(mayor, peso), 0), cobertura: VALOR_DEL_PREFIJO }
    : { peso: 0, cobertura: 0 };
}

function corregida(
  catalogo: Indice,
  palabra: string,
  nombres: ReadonlySet<string>,
  correcciones: Correccion[],
): string {
  if (
    catalogo.apariciones.has(palabra) ||
    nombres.has(palabra) ||
    continuacionesEnElVocabulario(catalogo, palabra, false).length > 0
  ) {
    return palabra;
  }
  const otra = corregir(catalogo, palabra);
  if (!otra) {
    return palabra;
  }
  correcciones.push({ de: palabra, a: otra });
  return otra;
}

function prepararConsulta(catalogo: Indice, texto: string, partido: TextoPartido): Consulta | null {
  const { probables, sinValor } = palabrasDeNombre(texto);
  const enElIndice = formaEnElIndice(catalogo);
  const queNoCuentan = new Set([...sinValor].map(enElIndice));
  const nombres = new Set([...probables].map(enElIndice));
  const correcciones: Correccion[] = [];
  const palabrasDeLaParte = (parte: string) =>
    [...new Set(palabrasDe(parte).map(enElIndice))].filter((palabra) => !queNoCuentan.has(palabra));
  const delOficio = palabrasDeLaParte(partido.oficio);
  const corregidas = new Map(
    delOficio.map((palabra) => [palabra, corregida(catalogo, palabra, nombres, correcciones)]),
  );
  const oficio = [...new Set(corregidas.values())];
  const enElComplemento = new Set(
    palabrasDe(partido.oficio).slice(inicioDelComplemento(partido.oficio)).map(enElIndice),
  );
  const complemento = new Set(
    delOficio.filter((palabra) => enElComplemento.has(palabra)).map((palabra) => corregidas.get(palabra) as string),
  );
  const lugar = new Set(palabrasDeLaParte(partido.lugar).filter((palabra) => !oficio.includes(palabra)));
  const palabras = [...oficio, ...lugar];
  const suyas = new Map(palabras.map((palabra) => [palabra, parecidas(catalogo, palabra, nombres.has(palabra))]));
  const factor = (palabra: string) => {
    if (lugar.has(palabra)) {
      return FACTOR_LUGAR;
    }
    return complemento.has(palabra) ? FACTOR_COMPLEMENTO : 1;
  };
  const buscadas = new Map(
    palabras.map((palabra) => {
      const buscada = palabraBuscada(catalogo, palabra, suyas.get(palabra) ?? []);
      return [palabra, { ...buscada, peso: buscada.peso * factor(palabra) }];
    }),
  );
  const pesoTotal = [...buscadas.values()].reduce((suma, { peso, cobertura }) => suma + peso * cobertura, 0);
  if (pesoTotal === 0) {
    return null;
  }
  const peso = (palabra: string) => buscadas.get(palabra)?.peso ?? catalogo.rareza.get(palabra) ?? 0;
  const frase = fraseSinGenero(sinPresentacion(partido.oficio || texto));
  const enOrden = palabrasDe(partido.oficio)
    .map((palabra) => corregidas.get(enElIndice(palabra)) ?? enElIndice(palabra))
    .filter((palabra) => oficio.includes(palabra));
  const expresiones = expresionesFijas(catalogo, enOrden);
  return {
    palabras,
    frase,
    peso,
    pesoTotal,
    nombres,
    parecidas: suyas,
    oficio,
    complemento,
    expresiones,
    correcciones,
  };
}

export function consultasDe(catalogo: Indice, texto: string, partido?: TextoPartido): Consulta[] {
  const formas = catalogo.formasDeTitulos.get(fraseSinGenero(texto));
  if (formas) {
    return formas
      .map((forma) => prepararConsulta(catalogo, forma, { oficio: forma, lugar: '' }))
      .filter((consulta): consulta is Consulta => consulta !== null);
  }
  const consulta = prepararConsulta(catalogo, texto, partido ?? partirOficioYLugar(texto));
  return consulta ? [consulta] : [];
}
