import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const CSS = readFileSync(new URL('../../web/estilos/informe-breve.css', import.meta.url), 'utf8');
const ANILLO = readFileSync(
  new URL('../../src/presentacion/informe-breve/tarjetas-contexto.ts', import.meta.url),
  'utf8',
);

interface Regla {
  medios: string;
  selector: string;
  declaraciones: Map<string, string>;
}

function declaracionesDe(bloque: string): Map<string, string> {
  const declaraciones = new Map<string, string>();
  for (const declaracion of bloque.split(';')) {
    const dos = declaracion.indexOf(':');
    if (dos > 0) {
      declaraciones.set(declaracion.slice(0, dos).trim(), declaracion.slice(dos + 1).trim());
    }
  }
  return declaraciones;
}

function mediosDe(abiertos: readonly string[]): string {
  return abiertos.find((prelude) => prelude.startsWith('@media'))?.replace(/^@media\s*/u, '') ?? '';
}

function reglas(css: string): Regla[] {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//gu, '');
  const encontradas: Regla[] = [];
  const abiertos: string[] = [];
  let desde = 0;
  for (const { 0: llave, index } of limpio.matchAll(/[{}]/gu)) {
    if (llave === '{') {
      abiertos.push(limpio.slice(desde, index).trim());
    } else {
      const selector = abiertos.pop() ?? '';
      if (!selector.startsWith('@')) {
        const declaraciones = declaracionesDe(limpio.slice(desde, index));
        encontradas.push({ medios: mediosDe(abiertos), selector: selector.replace(/\s+/gu, ' '), declaraciones });
      }
    }
    desde = index + 1;
  }
  return encontradas;
}

const REGLAS = reglas(CSS);

function valores(propiedad: string, medios: string, selector: string): string[] {
  return REGLAS.filter(
    (regla) => regla.medios === medios && regla.selector === selector && regla.declaraciones.has(propiedad),
  ).map((regla) => regla.declaraciones.get(propiedad) ?? '');
}

const HOJA_DEL_ORIGEN = '.informe-breve [data-origen-documento] > .origen-datos-hoja';
const LETRA_EN_PANTALLA = [
  { hoja: '.informe-breve .hoja.ib', medidas: ['--t-xs', '--t-s', '--ib-s'] },
  { hoja: HOJA_DEL_ORIGEN, medidas: ['--t-xs', '--t-s', '--t-m'] },
];

test('el ancho de la hoja nunca supera el de su contenedor', () => {
  const anchos = REGLAS.flatMap(({ medios, declaraciones }) =>
    declaraciones.has('--ancho-hoja') ? [`${medios || 'todas'} → ${declaraciones.get('--ancho-hoja')}`] : [],
  );
  assert.ok(anchos.length > 0, 'la hoja declara su ancho');
  for (const ancho of anchos) {
    assert.match(ancho, /→ (?:100%|min\(.+,\s*100%\))$/u, ancho);
  }
});

test('en pantalla la letra del cuerpo no baja de 14 px aunque la hoja sea estrecha', () => {
  const MINIMO_PX = 14;
  for (const { hoja, medidas } of LETRA_EN_PANTALLA) {
    for (const propiedad of medidas) {
      const enPantalla = valores(propiedad, 'screen', hoja);
      assert.equal(enPantalla.length, 1, `${hoja}: ${propiedad} tiene una medida de pantalla`);
      const suelo = /^max\((\d+(?:\.\d+)?)px,\s*[\d.]+cqi\)$/u.exec(enPantalla[0] ?? '');
      assert.ok(suelo && Number(suelo[1]) >= MINIMO_PX, `${hoja}: ${propiedad}: ${enPantalla[0]}`);
    }
  }
  const medidas = new Set(LETRA_EN_PANTALLA.flatMap(({ medidas: propias }) => propias));
  const hojas = new Set(LETRA_EN_PANTALLA.map(({ hoja }) => hoja));
  const otras = REGLAS.filter(
    ({ medios, selector, declaraciones }) =>
      /^screen\b/u.test(medios) &&
      !(medios === 'screen' && hojas.has(selector)) &&
      [...declaraciones.keys()].some((propiedad) => medidas.has(propiedad)),
  );
  assert.deepEqual(otras, []);
});

test('en pantalla la hoja del origen de los datos crece con su letra: el pie va en el flujo y nada la recorta', () => {
  const pie = REGLAS.filter(
    ({ selector, declaraciones }) =>
      selector === '.informe-breve [data-origen-documento] .origen-datos-pie' && declaraciones.has('position'),
  );
  assert.deepEqual(
    pie.map(({ medios, declaraciones }) => `${medios} → ${declaraciones.get('position')}`),
    ['screen and (min-width: 760px) → static', 'screen and (max-width: 759px) → static'],
  );
  const limites = REGLAS.filter(
    ({ medios, selector }) =>
      (medios === '' || /^screen\b/u.test(medios)) &&
      [HOJA_DEL_ORIGEN, '.informe-breve .origen-datos-hoja'].includes(selector),
  ).flatMap(({ medios, selector, declaraciones }) =>
    ['height', 'min-height', 'max-height', 'overflow', 'overflow-y']
      .filter((propiedad) => !/^(?:auto|none|visible)$/u.test(declaraciones.get(propiedad) ?? 'auto'))
      .map((propiedad) => `${medios || 'todas'} ${selector} → ${propiedad}: ${declaraciones.get(propiedad)}`),
  );
  assert.deepEqual(limites, []);
});

test('en pantalla el folio del pie no se parte en dos líneas', () => {
  const folio = REGLAS.filter(({ selector }) => selector === '.informe-breve .hoja-pie-folio');
  const enPantalla = folio.filter(({ medios }) => medios === 'screen');
  assert.equal(enPantalla.length, 1);
  assert.equal(enPantalla[0]?.declaraciones.get('white-space'), 'nowrap');
  assert.deepEqual(
    folio.filter(({ medios, declaraciones }) => medios !== 'screen' && declaraciones.has('white-space')),
    [],
  );
});

test('solo el papel es claro: el cierre y sus avisos siguen el tema de la página', () => {
  const raiz = REGLAS.filter(({ selector, medios }) => selector === '.informe-breve' && medios === '');
  assert.ok(raiz.length > 0);
  for (const { declaraciones } of raiz) {
    assert.equal(declaraciones.has('color-scheme'), false, 'la raíz del informe no fija un esquema de color');
    assert.equal(declaraciones.has('color'), false, 'la raíz del informe no fija la tinta del papel');
  }
  const papel = REGLAS.find(({ selector }) => selector === '.informe-breve :is(.hoja, .ib-contexto)');
  assert.equal(papel?.declaraciones.get('color-scheme'), 'light');
  assert.equal(papel?.declaraciones.get('color'), 'var(--tinta)');
  const otras = REGLAS.filter(
    ({ selector, medios, declaraciones }) =>
      declaraciones.has('color-scheme') && medios !== 'print' && selector !== papel?.selector,
  );
  assert.deepEqual(otras, []);
});

test('el rótulo del anillo cabe en su hueco con dos cifras y en catalán', () => {
  const RADIO_NECESARIO_PX = 56;
  const REM_PX = 16;
  const circulo = /viewBox="0 0 (\d+) \d+"[^>]*>\s*<circle cx="\d+" cy="\d+" r="(\d+)"/u.exec(ANILLO);
  assert.ok(circulo, 'el anillo es un círculo dentro de su viewBox');
  const [lado, radio] = [Number(circulo[1]), Number(circulo[2])];
  const regla = (selector: string) => REGLAS.find((r) => r.selector === selector && r.medios === '');
  const trazo = Number(regla('.informe-breve .ib-anillo svg')?.declaraciones.get('stroke-width'));
  assert.ok(trazo > 0, 'el anillo declara el grosor de su trazo');
  const anillo = regla('.informe-breve .ib-anillo');
  const ancho = /^min\(100%,\s*([\d.]+)rem\)$/u.exec(anillo?.declaraciones.get('width') ?? '');
  assert.ok(ancho, 'el anillo declara su ancho en rem');
  const hueco = ((radio - trazo / 2) / lado) * Number(ancho[1]) * REM_PX;
  assert.ok(hueco >= RADIO_NECESARIO_PX, `hueco de ${hueco} px`);
  assert.equal(regla('.informe-breve .ib-anillo-unidad')?.declaraciones.get('font-size'), '0.875rem');
});
