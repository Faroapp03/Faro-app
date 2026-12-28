const PROPIAS = new Map([
  ['ES51', 'identidad/bandera-catalunya.svg'],
  ['ESP', 'identidad/bandera-espana.svg'],
  ['DEU', 'identidad/bandera-alemania.svg'],
  ['FRA', 'identidad/bandera-francia.svg'],
  ['ITA', 'identidad/bandera-italia.svg'],
  ['EU27_2020', 'identidad/bandera-union-europea.svg'],
]);

const DEL_JUEGO = new Set([
  'ALB',
  'AUS',
  'AUT',
  'BEL',
  'BGR',
  'BIH',
  'BRA',
  'CAN',
  'CHE',
  'CHL',
  'COL',
  'CYP',
  'CZE',
  'DNK',
  'EST',
  'FIN',
  'GBR',
  'GRC',
  'HRV',
  'HUN',
  'IRL',
  'ISL',
  'ISR',
  'KOR',
  'LTU',
  'LUX',
  'LVA',
  'MKD',
  'MLT',
  'MNE',
  'NLD',
  'NOR',
  'POL',
  'PRT',
  'ROU',
  'SRB',
  'SVK',
  'SVN',
  'SWE',
  'TUR',
  'URY',
  'USA',
  'XKK',
]);

/**
 * @param {string | null} codigo
 * @param {{ delJuego?: boolean }} [opciones]
 * @returns {string | null}
 */
export function direccionDeLaBandera(codigo, { delJuego = false } = {}) {
  if (codigo === null) {
    return null;
  }
  const propia = PROPIAS.get(codigo);
  if (propia) {
    return `imagenes/${propia}`;
  }
  return delJuego && DEL_JUEGO.has(codigo) ? `imagenes/banderas/${codigo.toLowerCase()}.svg` : null;
}
