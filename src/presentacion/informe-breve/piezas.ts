import type { Idioma } from '../../comun/idioma.ts';
import type { Confianza, Direccion } from '../../dominio/tipos-informe-breve.ts';
import { escapar } from '../html.ts';
import { type ClaveBreve, texto as traducir } from './idioma.ts';
import { CONFIANZA, ESTADO } from './textos.ts';

export type TipoDeSello = 'tu' | 'oficial' | 'estudio' | 'norma' | 'faro' | 'ia' | 'ia-faro';

const NOMBRE_DEL_SELLO: Readonly<Record<TipoDeSello, ClaveBreve>> = Object.freeze({
  tu: 'Tú',
  oficial: 'Dato oficial',
  estudio: 'Estudio',
  norma: 'Norma',
  faro: 'Cálculo de Faro',
  ia: 'IA',
  'ia-faro': 'Faro IA',
});

const PUNTOS: Readonly<Record<Confianza, number>> = Object.freeze({ alta: 3, media: 2, baja: 1 });
const TOTAL_DE_PUNTOS = 3;

export function sello(tipo: TipoDeSello, texto = '', idioma: Idioma = 'es'): string {
  const resto = texto ? ` ${escapar(texto)}` : '';
  return `<span class="sello" data-tipo="${tipo}"><b>${traducir(idioma, NOMBRE_DEL_SELLO[tipo])}</b>${resto}</span>`;
}

export function confianza(nivel: Confianza, motivo: string, corta = false, idioma: Idioma = 'es'): string {
  const puntos = Array.from(
    { length: TOTAL_DE_PUNTOS },
    (_, i) => `<i${i < PUNTOS[nivel] ? ' data-lleno' : ''}></i>`,
  ).join('');
  const nivelTraducido = traducir(idioma, CONFIANZA[nivel]);
  const rotulo = corta ? nivelTraducido : traducir(idioma, 'Confianza {0}', nivelTraducido);
  return `<span class="ib-conf" data-nivel="${nivel}"><span class="ib-puntos" aria-hidden="true">${puntos}</span><b>${rotulo}</b> <span>${escapar(motivo)}</span></span>`;
}

export function estado(direccion: Direccion, neutro = false, idioma: Idioma = 'es', etiqueta?: string): string {
  const { flecha, palabra } = ESTADO[direccion];
  return `<span class="ib-estado" data-tono="${tonoDe(direccion, neutro)}"><span aria-hidden="true">${flecha}</span> ${etiqueta ?? traducir(idioma, palabra)}</span>`;
}

export function tonoDe(direccion: Direccion, neutro = false): string {
  return neutro ? 'neutro' : ESTADO[direccion].tono;
}

export function banda(hoja: number, total: number, idioma: Idioma = 'es', ejemplo = false): string {
  return `<div class="ib-banda"><span><b>${traducir(idioma, ejemplo ? 'Ejemplo ficticio' : 'Uso personal')}</b> · ${traducir(idioma, 'Orientativo')}</span><span>${traducir(idioma, 'Informe Faro')}<span class="ib-folio-hoja"> · ${traducir(idioma, 'Hoja {0} de {1}', hoja, total)}</span></span></div>`;
}

export function cierre(ultimo: string, hoja: number, total: number, texto: string): string {
  return `<div class="ib-final"><div class="ib-cuerpo">${ultimo}</div><footer class="hoja-pie"><span>${texto}</span><span class="hoja-pie-folio">${hoja} / ${total}</span></footer></div>`;
}

export function desplegableDeConsulta(titulo: string, contenido: string): string {
  return `<summary>${titulo}</summary><div class="contenido">${contenido}</div>`;
}

export const MARCA =
  '<span class="ib-marca"><span class="solo-lectores">FARO</span><span aria-hidden="true"><span class="ib-marca-f"><svg class="ib-marca-luz" viewBox="0 0 18 8" aria-hidden="true" focusable="false"><path d="M1 4h16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/></svg>F</span>ARO</span></span>';
