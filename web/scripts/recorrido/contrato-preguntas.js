/** @typedef {{ id: string, texto: string }} OpcionDelMotor */
/** @typedef {{ id: string, texto: string, neutra: boolean }} OpcionVista */
/** @typedef {{ id: string, texto: string, opciones: OpcionVista[], escala: 3 | 5 | null }} PreguntaVista */

const NO_LO_SE = 'no_lo_se';

const ESCALA_5 = [
  ['si'],
  ['mas_si', 'mas_bien_si', 'bastante_si'],
  [NO_LO_SE],
  ['mas_no', 'mas_bien_no', 'bastante_no'],
  ['no'],
];

/** @type {Map<string, 3 | 5>} */
const ESCALAS = new Map([
  ['0,2,4', /** @type {3} */ (ESCALA_5.length - 2)],
  ['0,1,2,3,4', /** @type {5} */ (ESCALA_5.length)],
]);

/**
 * @param {string} id
 * @returns {number}
 */
function nivel(id) {
  return ESCALA_5.findIndex((ids) => ids.includes(id));
}

/**
 * @param {readonly OpcionDelMotor[]} opciones
 * @returns {3 | 5 | null}
 */
function nivelesDeEscala(opciones) {
  const niveles = opciones.map((o) => nivel(o.id));
  if (niveles.some((n) => n < 0) || new Set(niveles).size !== niveles.length) {
    return null;
  }
  const conjunto = [...niveles].sort((a, b) => a - b).join(',');
  return ESCALAS.get(conjunto) ?? null;
}

/**
 * @type {Readonly<Record<string, Readonly<Record<string, { es: string, ca: string }>>>>}
 */
const TEXTOS_MAS_CLAROS = {
  nivel1: {
    3: {
      es: 'Técnico o técnica: laboratorio, sanidad, informática, ventas o gestión',
      ca: 'Tècnic o tècnica: laboratori, sanitat, informàtica, vendes o gestió',
    },
  },
};

/**
 * @param {string} pregunta
 * @param {OpcionDelMotor} opcion
 * @param {'es' | 'ca'} idioma
 */
function textoDeOpcion(pregunta, opcion, idioma) {
  const tipo = pregunta.split(':')[0] ?? '';
  return TEXTOS_MAS_CLAROS[tipo]?.[opcion.id]?.[idioma] ?? opcion.texto;
}

/**
 * @param {{ id: string, texto: string, opciones: readonly OpcionDelMotor[] }} pregunta
 * @param {'es' | 'ca'} [idioma]
 * @returns {PreguntaVista}
 */
export function vistaDePregunta(pregunta, idioma = 'es') {
  const escala = nivelesDeEscala(pregunta.opciones);
  const opciones = pregunta.opciones.map((o) => ({
    id: o.id,
    texto: textoDeOpcion(pregunta.id, o, idioma),
    neutra: o.id === NO_LO_SE,
  }));
  if (escala) {
    opciones.sort((a, b) => nivel(a.id) - nivel(b.id));
  }
  return { id: pregunta.id, texto: pregunta.texto, opciones, escala };
}
