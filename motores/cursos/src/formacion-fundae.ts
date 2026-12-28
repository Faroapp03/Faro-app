import type { ColectivoFundae, DatosFundae, EdicionFundae } from '../../../compartido/contratos/tipos-fundae.ts';

export type { ColectivoFundae, DatosFundae, EdicionFundae } from '../../../compartido/contratos/tipos-fundae.ts';

const INTERSECTORIAL = 'INTERSECTORIAL';

const FICHA_DE_FUNDAE = 'https://experienciafundae.es/ficha-curso/oferta/2/';

export function fichaDeFundae(especialidad: string): string {
  return `${FICHA_DE_FUNDAE}${encodeURIComponent(especialidad)}`;
}

const COMO_SE_DICE: Readonly<Record<ColectivoFundae, string>> = {
  asalariados: 'asalariadas',
  autonomos: 'autónomas',
  'economia-social': 'de cooperativas',
  'administracion-publica': 'de la administración pública',
  desempleados: 'en paro',
  erte: 'en ERTE',
};

export function edicionesAbiertasDeFundae(fundae: DatosFundae | undefined, hoy: string): EdicionFundae[] {
  return (fundae?.ediciones ?? []).filter((e) => e.preinscripcion.inicio <= hoy && hoy <= e.preinscripcion.fin);
}

function sectorEnLaFrase(sector: string): string {
  return sector.toLowerCase();
}

function enLista(partes: readonly string[], ultima: 'y' | 'ni' = 'y'): string {
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} ${ultima} ${partes.at(-1)}` : (partes[0] ?? '');
}

const DE_QUIEN_TRABAJA: readonly ColectivoFundae[] = ['asalariados', 'autonomos'];
const SIN_TRABAJAR: readonly ColectivoFundae[] = ['desempleados', 'erte'];

export function paraQuienDeFundae(edicion: EdicionFundae, { breve = false }: { breve?: boolean } = {}): string {
  const sectorial = edicion.sector !== INTERSECTORIAL;
  const nombre = (colectivo: ColectivoFundae): string =>
    colectivo === 'asalariados' && sectorial
      ? `asalariadas de empresas del sector de ${sectorEnLaFrase(edicion.sector)}`
      : COMO_SE_DICE[colectivo];
  const admite = (colectivo: ColectivoFundae): boolean => edicion.colectivos.includes(colectivo);
  const colectivos = breve ? edicion.colectivos.filter((c) => !SIN_TRABAJAR.includes(c)) : edicion.colectivos;
  const faltan = (breve ? DE_QUIEN_TRABAJA : (['asalariados'] as const))
    .filter((c) => !admite(c))
    .map((c) => COMO_SE_DICE[c]);
  if (!colectivos.length) {
    return `No admite personas ${enLista(faltan, 'ni')}`;
  }
  const frase = `Para personas ${enLista(colectivos.map(nombre))}`;
  return faltan.length ? `${frase}; no para personas ${enLista(faltan, 'ni')}` : frase;
}
