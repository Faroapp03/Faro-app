import { normalizar } from '../../../../src/comun/texto.ts';
import { formaComun, palabrasDe } from './palabras.ts';

export type Sector =
  | 'publico'
  | 'sanitario'
  | 'cuidados'
  | 'educativo'
  | 'comercio'
  | 'hosteleria'
  | 'financiero'
  | 'logistica'
  | 'construccion'
  | 'industrial'
  | 'domestico'
  | 'transporte'
  | 'telecomunicaciones'
  | 'servicios';

export interface PistaDeSector {
  sector: Sector;
  palabra: string;
  grupos: readonly string[];
  marca?: string;
  cnae?: string;
}

export interface TextoPartido {
  oficio: string;
  lugar: string;
}

const SEPARADORES = /[,.;:!?¡¿()\n]+/;
const ABREN_CON_DETERMINANTE = new Set(['en', 'dins']);
const ABREN_CON_LUGAR = new Set(['a', 'al', 'en', 'dins']);
const ABREN_CON_DETERMINANTE_Y_LUGAR = new Set(['de', 'd', 'del']);
const CON_DETERMINANTE = new Set(['del', 'al']);
const DETERMINANTES = new Set([
  ...[
    'el',
    'la',
    'los',
    'las',
    'lo',
    'un',
    'una',
    'unos',
    'unas',
    'mi',
    'mis',
    'su',
    'sus',
    'tu',
    'nuestro',
    'nuestra',
  ],
  ...[
    'l',
    'els',
    'les',
    'uns',
    'unes',
    'meu',
    'meva',
    'seu',
    'seva',
    'nostre',
    'nostra',
    'aquest',
    'aquesta',
    'este',
    'esta',
  ],
]);

const LUGARES_ESCRITOS = [
  ...['generalitat', 'ajuntament', 'ayuntamiento', 'diputacion', 'diputacio', 'ministerio', 'ministeri', 'conselleria'],
  ...['consejeria', 'juzgado', 'jutjat', 'comisaria', 'comissaria', 'consell comarcal', 'consejo comarcal'],
  ...['hospital', 'cap', 'centro de salud', 'centre de salut', 'ambulatorio', 'ambulatori', 'clinica', 'consultorio'],
  ...['residencia', 'centro de dia', 'centre de dia', 'geriatrico', 'geriatric'],
  ...['escuela', 'escola', 'colegio', 'col legi', 'collegi', 'instituto', 'institut', 'universidad', 'universitat'],
  ...['guarderia', 'llar d infants', 'academia'],
  ...['tienda', 'botiga', 'supermercado', 'supermercat', 'super', 'hipermercado', 'hipermercat', 'centro comercial'],
  ...['centre comercial', 'mercado', 'mercat', 'gran superficie'],
  ...['hotel', 'bar', 'restaurante', 'restaurant', 'cafeteria', 'hostal', 'camping', 'discoteca'],
  ...['banco', 'banc', 'caja de ahorros', 'caixa d estalvis', 'aseguradora', 'asseguradora', 'gestoria'],
  ...['empresa', 'compania', 'companyia', 'entidad', 'entitat', 'organismo', 'multinacional', 'oficina', 'despacho'],
  ...['almacen', 'magatzem', 'puerto', 'port', 'aeropuerto', 'aeroport', 'centro logistico', 'centre logistic'],
  ...['obra', 'obras', 'fabrica', 'taller', 'nave', 'planta', 'cadena de montaje'],
  ...['casa', 'casas', 'call center', 'centro de llamadas', 'centre de trucades'],
];

function enForma(expresion: string): string[] {
  return normalizar(expresion).split(' ').map(formaComun);
}

const LUGARES: readonly string[][] = LUGARES_ESCRITOS.map(enForma);

interface DefinicionDeSector {
  sector: Sector;
  expresiones: readonly string[];
  soloEnLugar?: readonly string[];
  grupos: readonly string[];
}

const SECTORES: readonly DefinicionDeSector[] = [
  {
    sector: 'publico',
    expresiones: [
      ...['generalitat', 'ajuntament', 'ayuntamiento', 'diputacion', 'diputacio', 'ministerio', 'ministeri'],
      ...['conselleria', 'consejeria', 'consell comarcal', 'consejo comarcal', 'administracion publica'],
      ...['administracio publica', 'seguridad social', 'seguretat social', 'funcionario', 'funcionari'],
      ...['oficina de empleo', 'oficina de treball', 'agencia tributaria', 'hacienda', 'juzgado', 'jutjat'],
    ],
    grupos: ['1112', '242', '335', '3343', '4110'],
  },
  {
    sector: 'sanitario',
    expresiones: [
      ...['hospital', 'centro de salud', 'centre de salut', 'ambulatorio', 'ambulatori', 'clinica', 'consultorio'],
      ...['urgencias', 'urgencies', 'quirofano', 'quirofan'],
    ],
    soloEnLugar: ['cap'],
    grupos: ['22', '32', '5321'],
  },
  {
    sector: 'cuidados',
    expresiones: ['residencia', 'centro de dia', 'centre de dia', 'geriatrico', 'geriatric'],
    grupos: ['5321', '5322', '2635', '3412'],
  },
  {
    sector: 'educativo',
    expresiones: [
      ...['escuela', 'escola', 'colegio', 'col legi', 'collegi', 'instituto', 'institut', 'universidad'],
      ...['universitat', 'guarderia', 'llar d infants'],
    ],
    grupos: ['23', '5312'],
  },
  {
    sector: 'comercio',
    expresiones: [
      ...['tienda', 'botiga', 'supermercado', 'supermercat', 'hipermercado', 'hipermercat', 'centro comercial'],
      ...['centre comercial', 'gran superficie'],
    ],
    grupos: ['52'],
  },
  {
    sector: 'hosteleria',
    expresiones: ['hotel', 'restaurante', 'restaurant', 'cafeteria', 'hostal', 'camping', 'hosteleria', 'hostaleria'],
    soloEnLugar: ['bar'],
    grupos: ['51', '94', '3434', '141'],
  },
  {
    sector: 'financiero',
    expresiones: [
      ...['banco', 'banca', 'banc', 'caja de ahorros', 'caixa d estalvis', 'aseguradora', 'asseguradora'],
      ...['compania de seguros', 'companyia d assegurances', 'entidad bancaria', 'entitat bancaria'],
    ],
    grupos: ['241', '331', '332', '421', '4312'],
  },
  {
    sector: 'logistica',
    expresiones: ['almacen', 'magatzem', 'aeropuerto', 'aeroport', 'centro logistico', 'centre logistic'],
    soloEnLugar: ['puerto', 'port'],
    grupos: ['432', '933', '834'],
  },
  {
    sector: 'construccion',
    expresiones: ['obra', 'obras', 'construccion', 'construccio', 'constructora'],
    grupos: ['71', '931', '3123'],
  },
  {
    sector: 'industrial',
    expresiones: ['fabrica', 'nave industrial', 'cadena de montaje', 'industria'],
    soloEnLugar: ['planta', 'taller'],
    grupos: ['7', '8', '932'],
  },
  {
    sector: 'domestico',
    expresiones: ['casas particulares', 'casa particular', 'cases particulars', 'domicilio', 'domicilios', 'domicili'],
    grupos: ['911', '5322', '5311'],
  },
];

const SECTORES_EN_FORMA = SECTORES.map((definicion) => ({
  ...definicion,
  formas: definicion.expresiones.map((expresion) => ({ expresion, palabras: enForma(expresion) })),
  formasEnLugar: (definicion.soloEnLugar ?? []).map((expresion) => ({ expresion, palabras: enForma(expresion) })),
}));

function empiezaAlguna(formas: readonly string[], desde: number, expresiones: readonly (readonly string[])[]): boolean {
  return expresiones.some((expresion) => expresion.every((palabra, i) => formas[desde + i] === palabra));
}

function abreUnLugar(palabras: readonly string[], formas: readonly string[], i: number): boolean {
  const preposicion = palabras[i] as string;
  let siguiente = i + 1;
  let conDeterminante = CON_DETERMINANTE.has(preposicion);
  if (DETERMINANTES.has(palabras[siguiente] ?? '')) {
    conDeterminante = true;
    siguiente += 1;
  }
  const lugarConocido = empiezaAlguna(formas, siguiente, LUGARES);
  if (ABREN_CON_DETERMINANTE_Y_LUGAR.has(preposicion)) {
    return conDeterminante && lugarConocido;
  }
  return (
    (ABREN_CON_DETERMINANTE.has(preposicion) && conDeterminante) || (ABREN_CON_LUGAR.has(preposicion) && lugarConocido)
  );
}

export function partirOficioYLugar(texto: string): TextoPartido {
  const oficio: string[] = [];
  const lugar: string[] = [];
  for (const frase of texto.split(SEPARADORES)) {
    const palabras = normalizar(frase).split(' ').filter(Boolean);
    const formas = palabras.map(formaComun);
    let desde = -1;
    for (let i = 1; i < palabras.length && desde < 0; i++) {
      if (palabrasDe(palabras.slice(0, i).join(' ')).length > 0 && abreUnLugar(palabras, formas, i)) {
        desde = i;
      }
    }
    if (desde < 0) {
      oficio.push(palabras.join(' '));
      continue;
    }
    oficio.push(palabras.slice(0, desde).join(' '));
    lugar.push(palabras.slice(desde).join(' '));
  }
  const unir = (partes: string[]) => partes.filter(Boolean).join(' ');
  return { oficio: unir(oficio), lugar: unir(lugar) };
}

export function pistasDeSector(partido: TextoPartido): PistaDeSector[] {
  const todo = `${partido.oficio} ${partido.lugar}`.split(' ').filter(Boolean).map(formaComun);
  const enLugar = partido.lugar.split(' ').filter(Boolean).map(formaComun);
  const pistas: PistaDeSector[] = [];
  for (const definicion of SECTORES_EN_FORMA) {
    const encontrada =
      definicion.formas.find(({ palabras }) => todo.some((_, i) => empiezaAlguna(todo, i, [palabras]))) ??
      definicion.formasEnLugar.find(({ palabras }) => enLugar.some((_, i) => empiezaAlguna(enLugar, i, [palabras])));
    if (encontrada) {
      pistas.push({ sector: definicion.sector, palabra: encontrada.expresion, grupos: definicion.grupos });
    }
  }
  return pistas;
}

export function delSector(isco08: string, pistas: readonly PistaDeSector[]): boolean {
  return pistas.some((pista) => pista.grupos.some((prefijo) => isco08.startsWith(prefijo)));
}
