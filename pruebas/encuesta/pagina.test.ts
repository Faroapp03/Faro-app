import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { CONDICIONES, PREGUNTAS } from '../../src/encuesta/cuestionario.ts';
import { RUTA_DE_LA_ENCUESTA } from '../../src/encuesta/punto-publico.ts';
import TEXTOS_CA from '../../web/idiomas/ca.js';
import TEXTOS_ES from '../../web/idiomas/es.js';

const leer = (ruta: string) => readFileSync(new URL(`../../${ruta}`, import.meta.url), 'utf8');
const PAGINA = leer('web/encuesta.html');
const GUION = leer('web/scripts/encuesta.js');
const INFORMACION = leer('web/informacion-y-creditos.html');
const textoDe = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
function elementoCon(html: string, clave: string, etiqueta: string): string {
  const inicio = html.lastIndexOf(`<${etiqueta}`, html.indexOf(`data-texto="${clave}"`));
  const fin = html.indexOf(`</${etiqueta}`, inicio);
  assert.ok(inicio >= 0 && fin > inicio, clave);
  return html.slice(inicio, fin);
}

function opcionesDe(idFormulario: string): Record<string, string[]> {
  const inicio = PAGINA.indexOf(`id="${idFormulario}"`);
  const fin = PAGINA.indexOf('</form', inicio);
  assert.ok(inicio > 0 && fin > inicio);
  const opciones: Record<string, string[]> = {};
  for (const [, nombre = '', valor = ''] of PAGINA.slice(inicio, fin).matchAll(/name="([^"]+)" value="([^"]+)"/g)) {
    opciones[nombre] = [...(opciones[nombre] ?? []), valor];
  }
  return opciones;
}

test('cada formulario pregunta exactamente lo que el servidor admite, con los mismos valores y en el mismo orden', () => {
  const comoListas = (tipo: keyof typeof PREGUNTAS) =>
    Object.fromEntries(Object.entries(PREGUNTAS[tipo]).map(([pregunta, valores]) => [pregunta, [...valores]]));
  assert.deepEqual(opcionesDe('encuesta-participante'), comoListas('participante'));
  assert.deepEqual(opcionesDe('encuesta-profesional'), comoListas('profesional'));
});

test('el formulario tiene las mismas condiciones que el servidor', () => {
  const condiciones = Object.fromEntries(
    [...PAGINA.matchAll(/data-pregunta="([^"]+)"[^>]*data-si="([^"]+)"/g)].map(([, pregunta, condicion]) => [
      pregunta,
      condicion,
    ]),
  );
  assert.deepEqual(
    condiciones,
    Object.fromEntries(
      Object.entries(CONDICIONES.participante).map(([pregunta, si]) => [
        pregunta,
        `${si.pregunta}:${si.valores.join(' ')}`,
      ]),
    ),
  );
});

test('el guion envía a la ruta del servidor y no guarda nada en el dispositivo', () => {
  assert.ok(GUION.includes(`const RUTA = '${RUTA_DE_LA_ENCUESTA}';`));
  assert.doesNotMatch(GUION, /localStorage|sessionStorage|indexedDB|document\.cookie|caches\./);
  assert.match(PAGINA, /<meta name="referrer" content="no-referrer" \/>/);
  assert.match(GUION, /referrerPolicy: 'no-referrer'/);
  assert.match(GUION, /credentials: 'omit'/);
  assert.match(GUION, /redirect: 'error'/);
});

test('todos los textos de la página existen en castellano y en catalán, y el HTML lleva el castellano', () => {
  const claves = [...PAGINA.matchAll(/data-texto(?:-[a-z-]+)?="(encuesta\.[^"]+)"/g)].map(([, clave = '']) => clave);
  const delGuion = [...GUION.matchAll(/`encuesta\.estado\.\$\{clave\}`/g)].length;
  assert.ok(claves.length > 0 && delGuion === 1);
  const es = TEXTOS_ES as Record<string, string>;
  const ca = TEXTOS_CA as Record<string, string>;
  for (const clave of new Set(claves)) {
    assert.ok(es[clave] && ca[clave], clave);
  }
  for (const clave of Object.keys(es).filter((c) => c.startsWith('encuesta.estado.'))) {
    assert.ok(ca[clave], clave);
  }
  assert.equal(textoDe(elementoCon(PAGINA, 'encuesta.entradilla', 'p')), es['encuesta.entradilla']);
  const clavesDeEncuesta = (textos: Record<string, string>) =>
    Object.keys(textos)
      .filter((clave) => clave.startsWith('encuesta.'))
      .sort();
  assert.deepEqual(clavesDeEncuesta(es), clavesDeEncuesta(ca));
});

test('el pie de la página enlaza a «Tus datos», que explica la encuesta en los dos idiomas', () => {
  const es = TEXTOS_ES as Record<string, string>;
  const ca = TEXTOS_CA as Record<string, string>;
  const pie = PAGINA.slice(PAGINA.indexOf('<footer'));
  assert.match(pie, /<a\s+href="informacion-y-creditos\.html#t-datos"\s+data-texto="comun\.pie\.datos"/);
  const datos = INFORMACION.slice(INFORMACION.indexOf('aria-labelledby="t-datos"'));
  const parrafo = elementoCon(
    datos.slice(0, datos.indexOf('</section')),
    'informacion-y-creditos.datos.encuesta',
    'li',
  );
  const clave = 'informacion-y-creditos.datos.encuesta';
  assert.equal(textoDe(parrafo), es[clave]);
  assert.ok(ca[clave]);
  for (const texto of [es[clave] ?? '', ca[clave] ?? '']) {
    assert.match(texto, /anónima|anònima/);
    assert.doesNotMatch(texto, /huella|empremta|hash|SQLite|servidor|base de dades|base de datos|fila/i);
  }
});

test('el piloto explica los dos tipos de invitación y pide una respuesta por persona', () => {
  const clave = 'informacion-y-creditos.datos.encuesta';
  const es = (TEXTOS_ES as Record<string, string>)[clave] ?? '';
  const ca = (TEXTOS_CA as Record<string, string>)[clave] ?? '';
  assert.match(es, /individual.+compartido/);
  assert.match(ca, /individual.+compartit/);
  assert.match(es, /una sola vez/);
  assert.match(ca, /una sola vegada/);
  assert.doesNotMatch(es, /deja de servir en cuanto lo usas/);
  assert.doesNotMatch(ca, /deixa de servir quan l’utilitzes/);
});

test('las condiciones de uso impiden evaluar y perfilar personas en los dos idiomas', () => {
  const clave = 'informacion-y-creditos.datos.uso';
  const es = (TEXTOS_ES as Record<string, string>)[clave];
  const ca = (TEXTOS_CA as Record<string, string>)[clave];
  assert.match(es ?? '', /evaluar.+perfilar.+personas.+decisiones/);
  assert.match(ca ?? '', /avaluar.+perfilar.+persones.+decisions/);
  assert.equal(textoDe(elementoCon(INFORMACION, clave, 'li')), es);
});

const PUNTOS_DE_LA_ESCALA = 5;
function etiquetasDe(pregunta: string): string[] {
  const inicio = PAGINA.indexOf(`data-pregunta="${pregunta}"`);
  const grupo = PAGINA.slice(inicio, PAGINA.indexOf('</fieldset', inicio));
  return [...grupo.matchAll(/<label[\s\S]*?<\/label\s*>/g)].map(([etiqueta]) => etiqueta);
}
test('cada punto de la escala muestra su número y su nombre, y su nombre accesible los incluye («4, Bastante»)', () => {
  const escalas = Object.entries({ ...PREGUNTAS.participante, ...PREGUNTAS.profesional })
    .filter(([, valores]) => valores.includes('5'))
    .map(([pregunta]) => pregunta);
  assert.deepEqual(escalas, [
    'comprension',
    'confianza',
    'formacion',
    'facilidad',
    'ayudaOrientacion',
    'explicarCambio',
    'encajeFormacion',
    'fiabilidad',
  ]);
  const es = TEXTOS_ES as Record<string, string>;
  const ca = TEXTOS_CA as Record<string, string>;
  for (const pregunta of escalas) {
    const puntos = etiquetasDe(pregunta).filter((etiqueta) => /value="[1-5]"/.test(etiqueta));
    assert.equal(puntos.length, PUNTOS_DE_LA_ESCALA, pregunta);
    puntos.forEach((etiqueta, i) => {
      const punto = String(i + 1);
      const clave = `encuesta.escala.${punto}`;
      assert.ok(es[clave] && ca[clave], clave);
      assert.match(etiqueta, new RegExp(`<span class="encuesta-punto">${punto}</span`), pregunta);
      assert.match(etiqueta, new RegExp(`data-texto="${clave}">${es[clave]}</span>`), pregunta);
      assert.equal(textoDe(etiqueta), `${punto}, ${es[clave]}`, pregunta);
    });
  }
  assert.doesNotMatch(PAGINA, /encuesta\.escala\.leyenda/);
  assert.ok(etiquetasDe('formacion').some((e) => /value="sin_ver"/.test(e) && /formacion\.sin-ver/.test(e)));
});

test('ningún formulario tiene campos de texto libre: solo botones de radio, y todos obligatorios', () => {
  for (const id of ['encuesta-participante', 'encuesta-profesional']) {
    const inicio = PAGINA.indexOf(`id="${id}"`);
    const formulario = PAGINA.slice(inicio, PAGINA.indexOf('</form', inicio));
    assert.doesNotMatch(formulario, /<textarea|<select|contenteditable/);
    const campos = [...formulario.matchAll(/<input\b[^>]*>/g)].map(([campo]) => campo);
    assert.ok(campos.length > 0);
    for (const campo of campos) {
      assert.match(campo, /type="radio"[^>]*required/, campo);
    }
  }
});

test('cada formulario indica el máximo de preguntas y cuándo aparecen los datos de acceso', () => {
  const es = TEXTOS_ES as Record<string, string>;
  const ca = TEXTOS_CA as Record<string, string>;
  for (const textos of [es, ca]) {
    assert.match(textos['encuesta.dato.preguntas-participante'] ?? '', /10/u);
    assert.match(textos['encuesta.dato.preguntas-profesional'] ?? '', /5/u);
  }
  assert.match(PAGINA, /id="encuesta-paso-codigo" hidden/);
  assert.equal(
    Object.keys(PREGUNTAS.participante).length,
    Number(/\d+/u.exec(es['encuesta.dato.preguntas-participante'] ?? '')?.[0]),
  );
  assert.equal(
    Object.keys(PREGUNTAS.profesional).length,
    Number(/\d+/u.exec(es['encuesta.dato.preguntas-profesional'] ?? '')?.[0]),
  );
  assert.match(PAGINA, /id="encuesta-entrada-profesional" data-texto="encuesta\.entradilla-profesional" hidden/);
  assert.equal(
    textoDe(elementoCon(PAGINA, 'encuesta.entradilla-profesional', 'p')),
    es['encuesta.entradilla-profesional'],
  );
  assert.equal(textoDe(elementoCon(PAGINA, 'encuesta.gracias.texto', 'p')), es['encuesta.gracias.texto']);
});

test('un 503 tiene su propio aviso, distinto del de sin conexión', () => {
  assert.match(GUION, /case NO_DISPONIBLE:\s*return 'no-disponible';/);
  assert.match(GUION, /const NO_DISPONIBLE = 503;/);
  const es = TEXTOS_ES as Record<string, string>;
  const ca = TEXTOS_CA as Record<string, string>;
  for (const textos of [es, ca]) {
    assert.ok(textos['encuesta.estado.no-disponible']);
    assert.notEqual(textos['encuesta.estado.no-disponible'], textos['encuesta.estado.sin-conexion']);
  }
});

function idiomaInicialCon(direccion: string) {
  const leidas: string[] = [];
  const reemplazos: unknown[][] = [];
  const guardados: [string, string][] = [];
  const url = new URL(direccion);
  const location = new Proxy(
    { href: url.href, search: url.search, hash: url.hash, pathname: url.pathname },
    {
      get(objetivo, nombre) {
        leidas.push(String(nombre));
        return Reflect.get(objetivo, nombre);
      },
    },
  );
  const prohibido = (que: string) => () => assert.fail(`idioma-inicial.js no puede usar ${que}`);
  const document = {
    documentElement: { dataset: {} },
    baseURI: direccion,
    currentScript: { getAttribute: () => 'scripts/idioma-inicial.js' },
    createElement: () => ({}),
    head: { append: () => {} },
    querySelector: (selector: string) => (selector === 'link[rel=manifest]' ? { setAttribute: () => {} } : null),
  };
  runInNewContext(leer('web/scripts/idioma-inicial.js'), {
    document,
    URL,
    URLSearchParams,
    location,
    history: { state: null, replaceState: (...argumentos: unknown[]) => reemplazos.push(argumentos) },
    localStorage: {
      getItem: () => null,
      setItem: (clave: string, valor: string) => guardados.push([clave, valor]),
    },
    sessionStorage: { getItem: prohibido('sessionStorage'), setItem: prohibido('sessionStorage') },
    navigator: { languages: ['es'], sendBeacon: prohibido('sendBeacon') },
    fetch: prohibido('fetch'),
    XMLHttpRequest: prohibido('XMLHttpRequest'),
    WebSocket: prohibido('WebSocket'),
    Image: prohibido('Image'),
    setTimeout: () => 0,
  });
  return { leidas, reemplazos, guardados };
}

test('el código del fragmento solo pasa antes por guiones propios que no lo leen, ni lo guardan ni lo envían', () => {
  const guiones = [...PAGINA.matchAll(/<script[^>]*src="([^"]+)"/g)].map(([, src]) => src);
  assert.deepEqual(guiones, ['scripts/tema-inicial.js', 'scripts/idioma-inicial.js', 'scripts/encuesta.js']);
  assert.doesNotMatch(leer('web/scripts/tema-inicial.js'), /location|history|\.hash\b|document\.URL\b|baseURI/);
  const codigo = '#codigo=PART-0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV';
  for (const consulta of ['', '?idioma=fr', '?otra=1']) {
    const sin = idiomaInicialCon(`https://faro.example/encuesta.html${consulta}${codigo}`);
    assert.deepEqual(sin, { leidas: ['search'], reemplazos: [], guardados: [] }, consulta);
  }
  const con = idiomaInicialCon(`https://faro.example/encuesta.html?otra=1&idioma=ca${codigo}`);
  assert.deepEqual(con.leidas, ['search', 'href']);
  assert.deepEqual(con.reemplazos, [[null, '', `https://faro.example/encuesta.html?otra=1${codigo}`]]);
  assert.deepEqual(con.guardados, [['faro-idioma', 'ca']]);
  const dependencias = [...GUION.matchAll(/^import (?:[^'";]+ from )?'([^']+)';$/gm)].map(([, ruta]) => ruta);
  assert.deepEqual(dependencias.slice(0, dependencias.indexOf('./encuesta-fragmento.js')), [
    './encuesta-abierta.js',
    './encuesta-codigo.js',
  ]);
  const encuestaAbierta = leer('web/scripts/encuesta-abierta.js');
  assert.doesNotMatch(encuestaAbierta, /^import|location|document|window|history/m);
  assert.match(encuestaAbierta, /fetch\('\/encuesta\/estado-abierta',/);
  assert.equal(encuestaAbierta.match(/\bfetch\b/g)?.length, 1);
  assert.doesNotMatch(leer('web/scripts/encuesta-codigo.js'), /^import|location|document|window|history/m);
});

test('la página no deja caracteres sueltos entre etiquetas', () => {
  assert.doesNotMatch(PAGINA, />\n\s*>/);
});

test('quien llega con su enlace no ve el campo del código: el paso empieza oculto y solo se enseña sin código válido', () => {
  assert.match(PAGINA, /<div class="encuesta-paso-codigo" id="encuesta-paso-codigo" hidden>/);
  assert.match(
    GUION,
    /if \(canonico !== null && FORMATO\.test\(canonico\)\) \{\s*prepararTipo\(canonico\);\s*\} else \{\s*pasoCodigo\.hidden = false;/,
  );
  const es = TEXTOS_ES as Record<string, string>;
  const ca = TEXTOS_CA as Record<string, string>;
  const textos = Object.keys(es)
    .filter((clave) => clave.startsWith('encuesta.'))
    .flatMap((clave) => [es[clave] ?? '', ca[clave] ?? '']);
  for (const texto of textos) {
    assert.doesNotMatch(texto, /tarjeta|targeta|\bQR\b/i);
  }
  assert.doesNotMatch(PAGINA, /encuesta-usar-otro-codigo/);
  assert.match(es['encuesta.estado.codigo-no-valido'] ?? '', /pide otro/);
  assert.match(ca['encuesta.estado.codigo-no-valido'] ?? '', /demana’n un altre/);
});

test('la página de la encuesta solo olvida la invitación cuando el servidor responde que ha registrado las respuestas', () => {
  assert.equal(GUION.match(/olvidarInvitacion\(/g)?.length, 1);
  assert.match(GUION, /const SUMADA = 200;/);
  const rama = GUION.slice(GUION.indexOf('if (estadoHttp === SUMADA) {'));
  assert.ok(rama.indexOf('olvidarInvitacion(codigo)') > 0);
  assert.ok(rama.indexOf('olvidarInvitacion(codigo)') < rama.indexOf('return;'));
});
