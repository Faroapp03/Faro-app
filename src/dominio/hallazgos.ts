import { lista } from '../comun/formato.ts';
import type { Idioma } from '../comun/idioma.ts';
import type { TextosInforme } from './textos-informe.ts';
import type { Evidencia, Franja, Hallazgo, Informe, TareaInforme } from './tipos-informe.ts';

const ORDEN_DE_MENOR_A_MAYOR: readonly Franja[] = Object.freeze(['baja', 'media', 'alta']);

const PARTE_ENTRE_LAS_MAS_EXPUESTAS = 0.15;
const PARTE_ENTRE_LAS_MENOS_EXPUESTAS = 0.6;

type Posicion = Informe['ocupacion']['posicion'];
type TextosHallazgos = TextosInforme['hallazgos'];

interface EscrituraHallazgos {
  textos: TextosHallazgos;
  idioma: Idioma;
  sinReferencias: boolean;
}

function todasDeLaOit(tareas: readonly TareaInforme[]): boolean {
  return tareas.every((tarea) => tarea.evidencia === 'estimacion-oit');
}

function evidenciaDe(tareas: readonly TareaInforme[]): Evidencia {
  return todasDeLaOit(tareas) ? 'estimacion-oit' : 'estimacion-faro';
}

function procedenciaDe(tareas: readonly TareaInforme[]): 'oit' | 'mixta' | 'faro' {
  if (todasDeLaOit(tareas)) {
    return 'oit';
  }
  return tareas.some((tarea) => tarea.evidencia === 'estimacion-oit') ? 'mixta' : 'faro';
}

function detalleDe(tareas: readonly TareaInforme[], textos: TextosHallazgos): string {
  return { oit: textos.detalleOit, mixta: textos.detalleOitYFaro, faro: textos.detalleFaro }[procedenciaDe(tareas)];
}

function segunQuien(tareas: readonly TareaInforme[], textos: TextosHallazgos): string {
  return { oit: textos.segunOit, mixta: textos.segunOitYFaro, faro: textos.segunFaro }[procedenciaDe(tareas)];
}

function nombresEnMinusculas(tareas: readonly TareaInforme[], idioma: Idioma): string {
  return lista(
    tareas.map((tarea) => tarea.nombre.toLowerCase()),
    idioma,
  );
}

function franjasPosiblesDe(tareas: readonly TareaInforme[]): Franja[] {
  const abarcadas = new Set(
    tareas.flatMap((tarea) => [...(tarea.franjasPosibles ?? []), ...(tarea.franja ? [tarea.franja] : [])]),
  );
  return ORDEN_DE_MENOR_A_MAYOR.filter((franja) => abarcadas.has(franja));
}

function hallazgoLoQueMasCambia(
  conDatos: readonly TareaInforme[],
  deLas: string,
  { textos, idioma }: EscrituraHallazgos,
): Hallazgo {
  const altas = conDatos.filter((tarea) => tarea.franja === 'alta');
  if (!altas.length) {
    return {
      titulo: textos.ningunaAlta(deLas),
      texto: textos.ningunaAltaTexto,
      evidencia: evidenciaDe(conDatos),
      detalle: detalleDe(conDatos, textos),
    };
  }
  const [desde, ...resto] = franjasPosiblesDe(altas);
  const hasta = resto.at(-1);
  const nombres = nombresEnMinusculas(altas, idioma);
  return {
    titulo:
      desde && hasta
        ? textos.loQueMasCambiaEntreFranjas(nombres, textos.franjas[desde], textos.franjas[hasta], altas.length > 1)
        : textos.loQueMasCambia(nombres),
    texto: textos.loQueMasCambiaTexto(segunQuien(altas, textos)),
    evidencia: evidenciaDe(altas),
    detalle: detalleDe(altas, textos),
  };
}

function hallazgoLoQueDependeDeTi(
  conDatos: readonly TareaInforme[],
  deLas: string,
  { textos, idioma }: EscrituraHallazgos,
): Hallazgo {
  const bajas = conDatos.filter((tarea) => tarea.franja === 'baja');
  if (!bajas.length) {
    return {
      titulo: textos.todasCambian(deLas),
      texto: textos.todasCambianTexto,
      evidencia: evidenciaDe(conDatos),
      detalle: detalleDe(conDatos, textos),
    };
  }
  return {
    titulo: textos.loQueDependeDeTi(nombresEnMinusculas(bajas, idioma)),
    texto: textos.loQueDependeDeTiTexto,
    evidencia: evidenciaDe(bajas),
    detalle: detalleDe(bajas, textos),
  };
}

function tituloDePosicion(parteMasAltas: number, textos: TextosHallazgos): string {
  if (parteMasAltas <= PARTE_ENTRE_LAS_MAS_EXPUESTAS) {
    return textos.entreLasMasExpuestas;
  }
  if (parteMasAltas >= PARTE_ENTRE_LAS_MENOS_EXPUESTAS) {
    return textos.entreLasMenosExpuestas;
  }
  return textos.zonaIntermedia;
}

function hallazgoPosicion(posicion: NonNullable<Posicion>, textos: TextosHallazgos): Hallazgo {
  return {
    titulo: tituloDePosicion(posicion.masAltas / posicion.total, textos),
    texto: textos.posicion(posicion.masAltas, posicion.total),
    evidencia: 'dato-publicado',
    detalle: textos.detallePosicion,
  };
}

function hallazgoSinDatos({ textos: { sinDatos }, sinReferencias }: EscrituraHallazgos): Hallazgo {
  return {
    titulo: sinDatos.titulo,
    texto: sinReferencias ? sinDatos.sinReferencias : sinDatos.texto,
    evidencia: 'insuficiente',
    detalle: sinDatos.detalle,
  };
}

export function hallazgos(
  todas: readonly TareaInforme[],
  posicion: Posicion,
  escritura: EscrituraHallazgos,
): Hallazgo[] {
  const { textos } = escritura;
  const conDatos = todas.filter((tarea) => tarea.franja !== null);
  const deLas = conDatos.length < todas.length ? textos.deLasQueTienenDatos : '';
  const encontrados = conDatos.length
    ? [hallazgoLoQueMasCambia(conDatos, deLas, escritura), hallazgoLoQueDependeDeTi(conDatos, deLas, escritura)]
    : [hallazgoSinDatos(escritura)];
  if (posicion) {
    encontrados.push(hallazgoPosicion(posicion, textos));
  }
  return encontrados;
}
