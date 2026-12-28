import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { MAX_FRASE } from '../../src/comun/limites-frases.ts';
import { MAX_TAREA, MAX_TAREAS_INFORME } from '../../src/comun/protocolo-web.ts';
import { construirInforme } from '../../src/dominio/informe.ts';
import { construirInformeBreve } from '../../src/dominio/informe-breve.ts';
import { cargarDatos } from '../../src/plataforma/node/datos.ts';
import {
  avanceDelCaracter,
  esMedible,
  INTERVALOS_MEDIBLES,
} from '../../src/presentacion/informe-breve/tareas-en-papel.ts';
import { renderizarInformeBreve } from '../../src/presentacion/informe-breve.ts';
import { planDePrueba } from '../fixtures/plan-formacion.ts';
import { casosPeoresDeLosDatos } from './casos-peores-de-los-datos.mjs';
import { leerPdf } from './recorrido.ts';
import { cerrarSinSustituir, conPlazo, lanzarConPlazo, recursosDelCaso } from './recursos-del-caso.mjs';

const WEB = new URL('../../web/', import.meta.url);
const PLAZO_MS = 30_000;
const DESPUES_DE_APLICARSE = '2027-12-03';
const HOJAS = 2;
const PAGINAS_DEL_PDF = HOJAS;
const MIN_IMPRESAS_DE_DOCE = 2;
const MIN_TAREA_CORRIENTE = 60;
const MAX_TAREA_CORRIENTE = 120;
const ALTO_DEL_A4_MM = 297;
const PIXELES_POR_PULGADA = 96;
const MM_POR_PULGADA = 25.4;
const PIXELES_POR_MM = PIXELES_POR_PULGADA / MM_POR_PULGADA;

async function altoUtilDeLaPagina() {
  const estilo = await readFile(new URL('estilos/informe-breve.css', WEB), 'utf8');
  const margen = /@page informe\s*\{[^}]*?\bmargin:\s*([^;]+);/u.exec(estilo)?.[1];
  assert.ok(margen, 'informe-breve.css declara los márgenes de @page informe');
  const medidas = margen
    .trim()
    .split(/\s+/u)
    .map((medida) => {
      assert.match(medida, /^\d+(?:\.\d+)?mm$|^0$/u, `el margen ${medida} va en milímetros`);
      return Number.parseFloat(medida);
    });
  const [arriba = 0, , abajo = arriba] = medidas.length === 2 ? [medidas[0], 0, medidas[0]] : medidas;
  return Math.ceil((ALTO_DEL_A4_MM - arriba - abajo) * PIXELES_POR_MM) + 1;
}
const ESTADOS_LARGOS = ['en-aplicacion', 'prevista'];

async function estilosDeLaPagina() {
  const pagina = await readFile(new URL('informe-ejemplo.html', WEB), 'utf8');
  const estilos = [...pagina.matchAll(/<link\b[^>]*>/gu)]
    .map(([enlace]) => enlace)
    .filter((enlace) => /\brel=["']?stylesheet["']?/u.test(enlace))
    .map((enlace) => /\bhref=["']([^"']+)["']/u.exec(enlace)?.[1] ?? '');
  assert.ok(estilos.length > 0, 'informe-ejemplo.html carga sus hojas de estilo');
  return estilos;
}
const TIPOS = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function tareasCorrientes(_idioma) {
  return ['4110-1', '4110-2', '4110-3'].map((tareaOit, i) => ({
    id: `t${i + 1}`,
    texto: ['Comprobar documentos', 'Archivar expedientes', 'Atender llamadas'][i],
    tiempo: ['mucho', 'poco', 'algo'][i],
    referencia: { tareaOit, relacion: 'propia' },
  }));
}

const RELATOS = {
  es: [
    'Atender las llamadas de los clientes y anotar sus peticiones en la hoja de seguimiento',
    'Preparar los pedidos de la semana y comprobar que coinciden con el albarán del proveedor',
    'Revisar las facturas recibidas, clasificarlas por proveedor y pasarlas a contabilidad',
    'Contestar los correos de la oficina y derivar cada consulta a la persona responsable',
    'Organizar la agenda de la dirección, las reuniones y los viajes del equipo comercial',
    'Archivar en papel y en digital los contratos firmados con su fecha de vencimiento',
    'Dar la bienvenida a las visitas, avisar a quien corresponda y entregar las acreditaciones',
    'Actualizar la base de datos de clientes cuando cambian sus datos de contacto o de pago',
    'Preparar los informes mensuales de ventas con gráficos para la reunión del equipo',
    'Pedir presupuestos a varios proveedores y comparar precios, plazos y condiciones de pago',
    'Enseñar a las personas que se incorporan cómo funcionan los programas de la oficina',
    'Resolver incidencias con los envíos: llamar a la empresa de transporte y avisar al cliente',
  ],
  ca: [
    'Atendre les trucades dels clients i anotar les seves peticions al full de seguiment',
    "Preparar les comandes de la setmana i comprovar que coincideixen amb l'albarà del proveïdor",
    'Revisar les factures rebudes, classificar-les per proveïdor i passar-les a comptabilitat',
    "Respondre els correus de l'oficina i derivar cada consulta a la persona responsable",
    "Organitzar l'agenda de la direcció, les reunions i els viatges de l'equip comercial",
    'Arxivar en paper i en digital els contractes signats amb la seva data de venciment',
    'Donar la benvinguda a les visites, avisar qui correspongui i lliurar les acreditacions',
    'Actualitzar la base de dades de clients quan canvien les dades de contacte o de pagament',
    "Preparar els informes mensuals de vendes amb gràfics per a la reunió de l'equip",
    'Demanar pressupostos a diversos proveïdors i comparar preus, terminis i condicions de pagament',
    "Ensenyar a les persones que s'incorporen com funcionen els programes de l'oficina",
    "Resoldre incidències amb els enviaments: trucar a l'empresa de transport i avisar el client",
  ],
};

const TIEMPOS_Y_NOTAS = [
  { tiempo: 'mucho', valor: 0.2, minimo: 0.1, maximo: 0.3 },
  { tiempo: 'algo', valor: 0.5, minimo: 0.4, maximo: 0.6 },
  { tiempo: 'poco', valor: 0.8, minimo: 0.7, maximo: 0.9 },
];

function estimacionDeFaro(i, incierta, frases) {
  const { valor, minimo, maximo } = TIEMPOS_Y_NOTAS[i % TIEMPOS_Y_NOTAS.length];
  return { valor, margen: [minimo, maximo], origen: 'faro', referencias: 'ocupacion', incierta, ...frases };
}

function tareasDeUnRelato(idioma) {
  return RELATOS[idioma].map((texto, i) => {
    assert.ok(
      texto.length >= MIN_TAREA_CORRIENTE && texto.length <= MAX_TAREA_CORRIENTE,
      `la tarea «${texto}» mide de ${MIN_TAREA_CORRIENTE} a ${MAX_TAREA_CORRIENTE} caracteres`,
    );
    return {
      id: `t${i + 1}`,
      texto,
      tiempo: TIEMPOS_Y_NOTAS[i % TIEMPOS_Y_NOTAS.length].tiempo,
      estimacion: estimacionDeFaro(i, i % 2 === 0, {}),
    };
  });
}

const PALABRAS = ['revisar', 'las', 'solicitudes', 'de', 'los', 'clientes', 'y', 'registrar', 'cada', 'cambio', 'en'];

function textoDeLongitud(longitud, semilla) {
  let texto = '';
  for (let i = semilla; texto.length < longitud; i += 1) {
    texto += `${PALABRAS[i % PALABRAS.length]} `;
  }
  return texto.slice(0, longitud).replace(/\s$/u, 'a');
}

function tareasMaximas(_idioma) {
  return Array.from({ length: MAX_TAREAS_INFORME }, (_, i) => ({
    id: `t${i + 1}`,
    texto: textoDeLongitud(MAX_TAREA, i),
    tiempo: TIEMPOS_Y_NOTAS[i % TIEMPOS_Y_NOTAS.length].tiempo,
    estimacion: estimacionDeFaro(i, true, {
      iaPodria: textoDeLongitud(MAX_FRASE, i),
      loTuyo: textoDeLongitud(MAX_FRASE, i + 1),
    }),
  }));
}

const PALABRAS_ANCHAS = ['MWMW', 'mwmw', 'WMW', 'mmww', 'WWMM', 'wmw'];

function textoCon(palabras, longitud, semilla) {
  let texto = '';
  for (let i = semilla; texto.length < longitud; i += 1) {
    texto += `${palabras[i % palabras.length]} `;
  }
  return texto.slice(0, longitud).replace(/\s$/u, 'W');
}

const LONGITUDES = [...'40 90 150'.split(' ').map(Number), MAX_TAREA];
const NOTAS_MENOS_EXPUESTAS = [
  { valor: 0.02, minimo: 0, maximo: 0.05 },
  { valor: 0.05, minimo: 0, maximo: 0.1 },
];

function menosDeUnaPalabra(i) {
  return `${PALABRAS[i]}${i}`;
}

function tareasQueExigen(textoDe, menosDe = menosDeUnaPalabra) {
  return Array.from({ length: MAX_TAREAS_INFORME }, (_, i) => {
    const menos = i < NOTAS_MENOS_EXPUESTAS.length;
    const { valor, minimo, maximo } = menos ? NOTAS_MENOS_EXPUESTAS[i] : TIEMPOS_Y_NOTAS[i % TIEMPOS_Y_NOTAS.length];
    return {
      id: `t${i + 1}`,
      texto: menos ? menosDe(i) : textoDe(i),
      tiempo: TIEMPOS_Y_NOTAS[i % TIEMPOS_Y_NOTAS.length].tiempo,
      estimacion: { valor, margen: [minimo, maximo], origen: 'faro', referencias: 'ocupacion', incierta: true },
    };
  });
}

function textoAncho(i) {
  return textoCon(PALABRAS_ANCHAS, LONGITUDES[i % LONGITUDES.length], i);
}

function textoSinEspacios(i) {
  return textoAncho(i).replaceAll(' ', 'm');
}

function tareasAnchas(_idioma) {
  return tareasQueExigen(textoAncho);
}

function tareasSinEspacios(_idioma) {
  return tareasQueExigen(textoSinEspacios);
}

function textoAnchoMaximo(i) {
  return textoCon(PALABRAS_ANCHAS, MAX_TAREA, i);
}

function tareasConLasMenosAnchas(_idioma) {
  return tareasQueExigen(textoAncho, textoAnchoMaximo);
}

function tareasConUnaMenosAncha(_idioma) {
  return tareasQueExigen(textoAncho, (i) => (i === 0 ? menosDeUnaPalabra(i) : textoAnchoMaximo(i)));
}

function tareasDeUnaPalabra(_idioma) {
  return tareasQueExigen((i) => `${PALABRAS[i % PALABRAS.length]}${i}`);
}

function tareasMezcladas(idioma) {
  const textos = [
    (i) => RELATOS[idioma][i % RELATOS[idioma].length],
    (i) => textoDeLongitud(MAX_TAREA, i),
    textoAncho,
    textoSinEspacios,
    (i) => `${PALABRAS[i % PALABRAS.length]}${i}`,
  ];
  return tareasQueExigen((i) => textos[i % textos.length](i));
}

const ESPACIOS_DE_UNICODE = ['\u00a0', '\u2003', '\u3000'];

function textoConEspaciosDeUnicode(i) {
  const longitud = LONGITUDES[i % LONGITUDES.length];
  let texto = '';
  for (let k = i; texto.length < longitud; k += 1) {
    texto += `${PALABRAS_ANCHAS[k % PALABRAS_ANCHAS.length]}${ESPACIOS_DE_UNICODE[k % ESPACIOS_DE_UNICODE.length]}`;
  }
  return texto.slice(0, longitud).replace(/[\u00a0\u2003\u3000]$/u, 'W');
}

function textoDeUnEspacioRepetido(i) {
  return `a${ESPACIOS_DE_UNICODE[i % ESPACIOS_DE_UNICODE.length].repeat(MAX_TAREA - 2)}b`;
}

const UNA_DE_CADA = 5;

function tareasConEspaciosDeUnicode(_idioma) {
  return tareasQueExigen((i) => (i % UNA_DE_CADA === 0 ? textoDeUnEspacioRepetido(i) : textoConEspaciosDeUnicode(i)));
}

function tareasConTresCuartos(_idioma) {
  return tareasQueExigen((i) =>
    i % 2 === 0
      ? '¾'.repeat(MAX_TAREA)
      : textoCon(['¾¾¾¾¾¾¾', '¾¾¾', '¾¾¾¾¾¾¾¾¾¾¾'], LONGITUDES[i % LONGITUDES.length], i),
  );
}

const TRES_CUARTOS_POR_TAREA = 105;

function tareasConTresCuartosEnLasMenos(_idioma) {
  return tareasQueExigen(
    (i) => '¾'.repeat(TRES_CUARTOS_POR_TAREA + (i % 2)),
    () => '¾'.repeat(MAX_TAREA),
  );
}

function tareasConEmojis(_idioma) {
  const emojis = ['😀', '🚀', '🧑‍💻', '👨‍👩‍👧‍👦', '🇪🇸'];
  return tareasQueExigen(
    (i) =>
      i % 2 === 0
        ? emojis[i % emojis.length].repeat(Math.floor(MAX_TAREA / emojis[i % emojis.length].length))
        : textoCon(emojis, MAX_TAREA, i),
    (i) => emojis[i].repeat(Math.floor(MAX_TAREA / emojis[i].length)),
  );
}

function tareasEnCjk(_idioma) {
  const palabras = ['漢字語日本', '中文汉语', 'あいうえお', 'アイウエオ', '한국어'];
  return tareasQueExigen(
    (i) =>
      i % 2 === 0
        ? palabras[i % palabras.length].repeat(MAX_TAREA).slice(0, MAX_TAREA)
        : textoCon(palabras, MAX_TAREA, i),
    () => '漢'.repeat(MAX_TAREA),
  );
}

function unaSolaTareaAncha(_idioma) {
  return [
    {
      id: 't1',
      texto: textoAnchoMaximo(0),
      tiempo: 'mucho',
      estimacion: estimacionDeFaro(0, true, {}),
    },
  ];
}

const POCAS_TAREAS = 3;

function tresTareasDeUnRelato(idioma) {
  return tareasDeUnRelato(idioma).slice(0, POCAS_TAREAS);
}

const OCUPACIONES_DE_LOS_CASOS = {
  centroMedico: { ocupacionEsco: '3344.1', isco08: '3344' },
  tituloVistoDoce: { ocupacionEsco: '1324.3.1.6.11', isco08: '1324' },
  tituloVistoTres: { ocupacionEsco: '1324.3.1.6.11', isco08: '1324' },
  tituloEscritoDoce: { ocupacionEsco: '3323.2.4', isco08: '3323' },
  tituloEscritoTres: { ocupacionEsco: '3323.2.4', isco08: '3323' },
};

const CASOS_DE_LA_HOJA_2 = ['peorTitulo', 'peorGrupo', 'peorMercado', 'peorSellos'];
const PEORES = { es: {}, ca: {} };

const CASOS = {
  corriente: tareasCorrientes,
  centroMedico: tresTareasDeUnRelato,
  doce: tareasDeUnRelato,
  maximo: tareasMaximas,
  anchas: tareasAnchas,
  sinEspacios: tareasSinEspacios,
  unaPalabra: tareasDeUnaPalabra,
  mezcla: tareasMezcladas,
  menosAnchas: tareasConLasMenosAnchas,
  unaMenos: tareasConUnaMenosAncha,
  tresCuartos: tareasConTresCuartos,
  tresCuartosEnLasMenos: tareasConTresCuartosEnLasMenos,
  espaciosDeUnicode: tareasConEspaciosDeUnicode,
  emojis: tareasConEmojis,
  cjk: tareasEnCjk,
  unaSolaTarea: unaSolaTareaAncha,
  tituloVistoDoce: tareasDeUnRelato,
  tituloVistoTres: tresTareasDeUnRelato,
  tituloEscritoDoce: tareasDeUnRelato,
  tituloEscritoTres: tresTareasDeUnRelato,
  ...Object.fromEntries(CASOS_DE_LA_HOJA_2.map((caso) => [caso, tresTareasDeUnRelato])),
};

function informeDelCaso(idioma, caso, incrustado = false) {
  const datos = cargarDatos(fileURLToPath(new URL('../../datos/', import.meta.url)));
  const tareas = CASOS[caso](idioma);
  const { medida: _medida, ...peor } = PEORES[idioma][caso] ?? {};
  const ocupacion = OCUPACIONES_DE_LOS_CASOS[caso] ?? (CASOS_DE_LA_HOJA_2.includes(caso) ? peor : { isco08: '4110' });
  const informe = construirInforme({ ...ocupacion, fecha: '2026-10-23', tareas }, datos, { idioma, formacion: null });
  const construido = construirInformeBreve(informe, datos);
  const senales = construido.senales.map((senal) =>
    senal.clave === 'personas'
      ? { ...senal, proxima: DESPUES_DE_APLICARSE, publicada: undefined, publicadaSegunCalendario: undefined }
      : senal,
  );
  const breve = { ...construido, fecha: DESPUES_DE_APLICARSE, senales };
  return renderizarInformeBreve(breve, informe, { incrustado });
}

function paginaDelInforme(idioma, estilos, caso, tema) {
  const enlaces = estilos.map((ruta) => `<link rel="stylesheet" href="/${ruta}" />`).join('');
  const conTema = tema ? ` data-tema="${tema}"` : '';
  return `<!doctype html><html lang="${idioma}"${conTema}><head><meta charset="utf-8" /><title>Informe</title>${enlaces}</head><body>${informeDelCaso(idioma, caso)}</body></html>`;
}

const TEXTO_LARGO_DEL_PLAN = textoDeLongitud(MAX_TAREA, 0);
const DIAS_DE_LA_SEMANA = 7;
const TODA_LA_SEMANA = Array.from({ length: DIAS_DE_LA_SEMANA }, (_, i) => i + 1);
const MINUTOS_MINIMOS_DEL_PLAN = 15;

const CASOS_DEL_PLAN = {
  cero: { hojas: 1, plan: (idioma) => ({ ...planDePrueba(idioma), elecciones: [] }) },
  uno: {
    hojas: 2,
    plan: (idioma) => ({ ...planDePrueba(idioma), elecciones: planDePrueba(idioma).elecciones.slice(0, 1) }),
  },
  dos: { hojas: 2, plan: (idioma) => planDePrueba(idioma) },
  lleno: { hojas: 2, plan: planLleno },
  largo: { hojas: 2, plan: planConLasDosNotas },
  oficial: { hojas: 2, plan: planConSesionesOficiales },
  recorte: { hojas: 2, plan: planRecortado },
};

const DIA_MAS_LARGO = { es: '2027-09-28', ca: '2027-02-23' };
const LUNES_Y_MARTES = [1, 2];
const MINUTOS_DEL_CASO_OFICIAL = 120;

function cursoAsincrono(eleccion) {
  const hechos = eleccion.oferta.hechos;
  return {
    ...eleccion,
    oferta: {
      ...eleccion.oferta,
      hechos: { ...hechos, sincronia: { ...hechos.sincronia, valor: 'asincrona', motivo: 'conocido' } },
    },
  };
}

function cursoConSesiones(eleccion, sesiones) {
  return {
    ...eleccion,
    oferta: {
      ...eleccion.oferta,
      unidad: { ...eleccion.oferta.unidad, tipo: 'edicion' },
      hechos: {
        ...eleccion.oferta.hechos,
        calendario_formacion: {
          valor: { tipo: 'sesiones', sesiones },
          motivo: 'conocido',
          unidad: null,
          moneda: null,
          alcance: 'edicion',
          vigencia: { comprobado_el: '2026-10-22T10:00:00Z' },
        },
      },
    },
  };
}

function sesion(dia, desde, hasta) {
  return { inicio: `${dia}T${desde}:00Z`, fin: `${dia}T${hasta}:00Z` };
}

const DIA_MS = 86_400_000;

function diaAnterior(dia) {
  return new Date(Date.parse(`${dia}T12:00:00Z`) - DIA_MS).toISOString().slice(0, 10);
}

function sesionesLejanas(idioma) {
  return [diaAnterior(DIA_MAS_LARGO[idioma]), DIA_MAS_LARGO[idioma]].map((dia) => sesion(dia, '17:30', '17:45'));
}

function planRecortado(idioma) {
  const plan = planConTextosLargos(idioma);
  const [primero, segundo] = plan.elecciones;
  return {
    ...plan,
    disponibilidad: { dias: TODA_LA_SEMANA, minutosPorDia: MINUTOS_MINIMOS_DEL_PLAN },
    elecciones: [cursoAsincrono(primero), cursoConSesiones(segundo, sesionesLejanas(idioma))],
  };
}

function planConLasDosNotas(idioma) {
  const plan = planRecortado(idioma);
  const [primero, segundo] = plan.elecciones;
  const sinHora = { inicio: '2026-11-24T18:30:00-00:00', fin: '2026-11-24T18:45:00-00:00' };
  return {
    ...plan,
    elecciones: [primero, cursoConSesiones(segundo, [...sesionesLejanas(idioma), sinHora])],
  };
}

function planLleno(idioma) {
  return {
    ...planConTextosLargos(idioma),
    disponibilidad: { dias: TODA_LA_SEMANA, minutosPorDia: MINUTOS_MINIMOS_DEL_PLAN },
  };
}

function planConSesionesOficiales(idioma) {
  const plan = planConTextosLargos(idioma);
  const [primero, segundo] = plan.elecciones;
  return {
    ...plan,
    disponibilidad: { dias: LUNES_Y_MARTES, minutosPorDia: MINUTOS_DEL_CASO_OFICIAL },
    elecciones: [cursoAsincrono(primero), cursoConSesiones(segundo, sesionesLejanas(idioma))],
  };
}

function planConTextosLargos(idioma) {
  const plan = planDePrueba(idioma);
  return {
    ...plan,
    objetivo: TEXTO_LARGO_DEL_PLAN,
    elecciones: plan.elecciones.map((eleccion) => ({
      ...eleccion,
      proveedor: `${eleccion.proveedor} · Consorci per a la Formació Contínua de Catalunya`,
      motivo: { es: TEXTO_LARGO_DEL_PLAN, ca: TEXTO_LARGO_DEL_PLAN },
    })),
    acreditacion: {
      codigo: 'ADGG0208',
      nombre: textoDeLongitud(MAX_TAREA / 2, 1),
      nivel: 2,
      relacion: 'grupo',
      enlaceBoe: 'https://www.boe.es/ejemplo',
      ocupacion: '4110',
      idioma,
      tramite: 'https://ejemplo.invalid/tramite',
      fuente: 'https://ejemplo.invalid/fuente',
      comprobado: '2026-10-06',
    },
  };
}

async function estilosDelRecorrido() {
  const pagina = await readFile(new URL('recorrido.html', WEB), 'utf8');
  return [...pagina.matchAll(/href="(estilos\/[^"]+\.css)"/gu)].map(([, ruta]) => ruta);
}

function paginaDelPlan(idioma, estilos, caso) {
  const plan = JSON.stringify(CASOS_DEL_PLAN[caso].plan(idioma));
  const enlaces = estilos.map((ruta) => `<link rel="stylesheet" href="/${ruta}" />`).join('');
  return `<!doctype html><html lang="${idioma}" class="imprimir-hoja"><head><meta charset="utf-8" /><title>Plan</title>${enlaces}</head><body><main><section id="paso-4"><div class="rc-hoja-documento"></div></section></main><script type="module">import { crearDocumentoDelPlan } from '/scripts/recorrido/plan-formacion/documento.js';
try { document.querySelector('.rc-hoja-documento').append(crearDocumentoDelPlan(${plan})); window.planListo = 'sí'; } catch (error) { window.planListo = String(error); }</script></body></html>`;
}

const TEMAS = ['oscuro', 'claro'];
const IMPRESIONES_DEL_RECORRIDO = ['informe', 'hoja', 'los-dos'];

function paginaDelRecorrido(estilos, impresion, tema) {
  const plan = JSON.stringify(CASOS_DEL_PLAN.dos.plan('es'));
  const enlaces = estilos.map((ruta) => `<link rel="stylesheet" href="/${ruta}" />`).join('');
  return `<!doctype html><html lang="es" data-tema="${tema}" class="imprimir-${impresion}"><head><meta charset="utf-8" /><title>Recorrido</title>${enlaces}</head><body class="rc-cuerpo" data-paso="4"><main id="contenido" class="rc-pagina"><div class="rc-informe" id="paso-4"><div id="informe" lang="es">${informeDelCaso('es', 'corriente', true)}</div><div id="hoja-de-ruta" class="rc-hoja-documento"></div></div></main><script type="module">import { crearDocumentoDelPlan } from '/scripts/recorrido/plan-formacion/documento.js';
try { document.getElementById('hoja-de-ruta').append(crearDocumentoDelPlan(${plan})); window.planListo = 'sí'; } catch (error) { window.planListo = String(error); }</script></body></html>`;
}

async function servir() {
  const estilos = await estilosDeLaPagina();
  const delRecorrido = await estilosDelRecorrido();
  const paginas = Object.fromEntries([
    ...Object.keys(CASOS).flatMap((caso) =>
      ['es', 'ca'].map((idioma) => [`/${caso}-${idioma}.html`, paginaDelInforme(idioma, estilos, caso)]),
    ),
    ...Object.keys(CASOS_DEL_PLAN).flatMap((caso) =>
      ['es', 'ca'].map((idioma) => [`/plan-${caso}-${idioma}.html`, paginaDelPlan(idioma, delRecorrido, caso)]),
    ),
    ...TEMAS.flatMap((tema) => [
      [`/papel-ejemplo-${tema}.html`, paginaDelInforme('es', estilos, 'corriente', tema)],
      ...IMPRESIONES_DEL_RECORRIDO.map((impresion) => [
        `/papel-${impresion}-${tema}.html`,
        paginaDelRecorrido(delRecorrido, impresion, tema),
      ]),
    ]),
  ]);
  return new Promise((resolver) => {
    const servidor = createServer(async (peticion, respuesta) => {
      const ruta = new URL(peticion.url ?? '/', 'http://127.0.0.1').pathname;
      if (Object.hasOwn(paginas, ruta)) {
        respuesta.writeHead(ESTADO_HTTP.correcto, { 'content-type': 'text/html; charset=utf-8' }).end(paginas[ruta]);
        return;
      }
      const tipo = TIPOS[extname(ruta)];
      if (!tipo || ruta.includes('..')) {
        respuesta.writeHead(ESTADO_HTTP.noEncontrado).end();
        return;
      }
      try {
        respuesta
          .writeHead(ESTADO_HTTP.correcto, { 'content-type': tipo })
          .end(await readFile(new URL(ruta.slice(1), WEB)));
      } catch {
        respuesta.writeHead(ESTADO_HTTP.noEncontrado).end();
      }
    });
    servidor.listen(0, '127.0.0.1', () => resolver(servidor));
  });
}

function medirCeldas(pagina) {
  return pagina.evaluate(() =>
    [...document.querySelectorAll('.ib-tabla-tendencias td')].map((celda) => {
      const rango = document.createRange();
      rango.selectNodeContents(celda);
      const caja = celda.getBoundingClientRect();
      const texto = rango.getBoundingClientRect();
      return {
        texto: celda.textContent?.trim() ?? '',
        sobra: Math.max(0, celda.scrollWidth - celda.clientWidth, Math.ceil(texto.right - caja.right)),
      };
    }),
  );
}

function medirHojas(pagina) {
  return pagina.evaluate(() => {
    const alto = (elemento) => Math.ceil(elemento.getBoundingClientRect().height);
    const nombre = (elemento) => elemento.getAttribute('aria-label') || elemento.className || elemento.tagName;
    return {
      estados: [...document.querySelectorAll('.ib-tabla-tendencias tr[data-proxima]')].map((fila) =>
        fila.getAttribute('data-proxima'),
      ),
      altos: [...document.querySelectorAll('.documento > .hoja')].map(alto),
      bloques: [...document.querySelectorAll('.documento > .hoja')].map((hoja) =>
        [...hoja.children].flatMap((hijo) =>
          hijo.classList.contains('ib-cuerpo')
            ? [...hijo.children].map((bloque) => `${nombre(bloque)}: ${alto(bloque)}`)
            : [`${nombre(hijo)}: ${alto(hijo)}`],
        ),
      ),
    };
  });
}

/**
 * @param {Buffer} pdf
 */
function paginasDelPdf(pdf) {
  const objetos = [...pdf.toString('latin1').matchAll(/\d+ \d+ obj([\s\S]*?)endobj/gu)].map(([, cuerpo]) => cuerpo);
  const raices = objetos.filter((cuerpo) => /\/Type\s*\/Pages\b/u.test(cuerpo) && !/\/Parent\b/u.test(cuerpo));
  assert.equal(raices.length, 1, 'El PDF tiene un solo árbol de páginas');
  return Number(/\/Count\s+(\d+)/u.exec(raices[0] ?? '')?.[1]);
}

/** @type {import('node:http').Server | undefined} */
let servidor;
let altoUtil = 0;
before(async () => {
  const datos = cargarDatos(fileURLToPath(new URL('../../datos/', import.meta.url)));
  for (const idioma of ['es', 'ca']) {
    PEORES[idioma] = casosPeoresDeLosDatos(datos, idioma);
  }
  servidor = await servir();
  altoUtil = await altoUtilDeLaPagina();
});
after(() => new Promise((resolver) => (servidor ? servidor.close(() => resolver(undefined)) : resolver(undefined))));

async function abrir(navegador, caso, idioma) {
  const direccion = servidor?.address();
  assert.ok(direccion && typeof direccion === 'object', 'El servidor de la prueba está escuchando');
  const contexto = await navegador.newContext({ viewport: { width: 794, height: 1123 } });
  const pagina = await contexto.newPage();
  await conPlazo(
    pagina.goto(`http://127.0.0.1:${direccion.port}/${caso}-${idioma}.html`),
    PLAZO_MS,
    'el informe no se abrió',
  );
  await pagina.emulateMedia({ media: 'print' });
  await conPlazo(
    pagina.evaluate(() => document.fonts.ready.then(() => undefined)),
    PLAZO_MS,
    'las tipografías no cargaron',
  );
  return { contexto, pagina };
}

const ANCHO_MOVIL = 375;
const ANCHO_TABLETA = 768;
const ANCHO_ESCRITORIO = 1280;
const ANCHOS_DE_MERCADO = [ANCHO_MOVIL, ANCHO_TABLETA, ANCHO_ESCRITORIO];
const ALTO_DE_MERCADO = 900;

async function comprobarPantallaDeMercado(pagina, caso, donde) {
  if (caso !== 'centroMedico') {
    return;
  }
  await pagina.emulateMedia({ media: 'screen' });
  for (const width of ANCHOS_DE_MERCADO) {
    await pagina.setViewportSize({ width, height: ALTO_DE_MERCADO });
    await comprobarTarjetasDeMercado(pagina, `${donde}, ${width}px`);
  }
}

async function comprobarTarjetasDeMercado(pagina, donde) {
  const fallos = await pagina.evaluate(() => {
    const errores = [];
    for (const cabeza of document.querySelectorAll('.ib-mercado .ib-tarjeta-cabeza')) {
      const titulo = cabeza.querySelector('.ib-tarjeta-titulo');
      const estado = cabeza.querySelector('.ib-estado').getBoundingClientRect();
      const rango = document.createRange();
      rango.selectNodeContents(titulo);
      const solapa = (linea) => linea.right > estado.left && linea.top < estado.bottom && linea.bottom > estado.top;
      if (Array.from(rango.getClientRects()).some(solapa)) {
        errores.push(titulo.textContent);
      }
    }
    const unica = document.querySelector('.ib-contratos-territorio > :only-child');
    if (unica) {
      const panel = unica.parentElement;
      const estilo = getComputedStyle(panel);
      const disponible = panel.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
      const margenDeRedondeo = 2;
      if (unica.getBoundingClientRect().width < disponible - margenDeRedondeo) {
        errores.push('el gráfico territorial no ocupa el ancho disponible');
      }
    }
    return errores;
  });
  assert.deepEqual(fallos, [], donde);
}

function medirSaltos(pagina) {
  return pagina.evaluate(() => {
    const salto = (elemento, propiedad) => getComputedStyle(elemento).getPropertyValue(propiedad).trim();
    const hojas = [...document.querySelectorAll('.documento > .hoja')];
    return {
      filas: [...document.querySelectorAll('.ib-tarea')]
        .filter((fila) => getComputedStyle(fila).display !== 'none')
        .map((fila) => salto(fila, 'break-inside')),
      despuesDeCadaHoja: hojas.slice(0, -1).map((hoja) => salto(hoja, 'break-after')),
    };
  });
}

function medirTareas(pagina) {
  return pagina.evaluate(() => {
    const filas = [...document.querySelectorAll('.ib-tarea')];
    const impresas = filas.filter((fila) => getComputedStyle(fila).display !== 'none');
    const visible = (elemento) => elemento && getComputedStyle(elemento).display !== 'none';
    const cifrasDe = (selector) => {
      const linea = document.querySelector(selector);
      return visible(linea) ? [...(linea.textContent ?? '').matchAll(/\d+/gu)].map(([cifra]) => Number(cifra)) : null;
    };
    const lineaDe = (selector) => {
      const linea = document.querySelector(selector);
      return visible(linea) ? (linea.textContent ?? '') : null;
    };
    const vista = visible(document.querySelector('.ib-bloque-tareas .ib-tareas-fuera'))
      ? document.querySelector('.ib-bloque-tareas .ib-tareas-fuera')
      : null;
    const lineas = (selector, fila) => fila.querySelector(selector)?.getClientRects().length ?? 0;
    const menos = [...document.querySelectorAll('.ib-menos li')];
    return {
      menos: {
        total: menos.length,
        impresas: menos.filter(visible).length,
        cifras: cifrasDe('.ib-tuyo .ib-tareas-fuera'),
        linea: lineaDe('.ib-tuyo .ib-tareas-fuera'),
      },
      total: filas.length,
      textos: impresas.map((fila) => fila.querySelector('.ib-tarea-nombre')?.textContent ?? ''),
      filas: impresas.map(
        (fila) =>
          `${Math.ceil(fila.getBoundingClientRect().height)}/${lineas('.ib-tarea-nombre', fila)}+${lineas('.ib-tarea-marcas', fila)}`,
      ),
      cifras: cifrasDe('.ib-bloque-tareas .ib-tareas-fuera'),
      linea: lineaDe('.ib-bloque-tareas .ib-tareas-fuera'),
      alto: vista ? Math.ceil(vista.getBoundingClientRect().height) : 0,
    };
  });
}

function sobra(alto) {
  return Math.max(0, alto - altoUtil);
}

function resumen(donde, altos, bloques) {
  const hojas = altos.map(
    (alto, i) => `hoja ${i + 1}: ${alto} px (área útil ${altoUtil} px, sobran ${sobra(alto)} px)`,
  );
  return `${donde}: ${hojas.join('; ')}. Bloques: ${bloques.map((hoja) => hoja.join(', ')).join(' | ')}`;
}

const MENOS_IMPRESAS = { menosAnchas: 0, unaMenos: 1 };

function cifrasEsperadas(impresas, total) {
  if (impresas) {
    return [impresas, total];
  }
  return total === 1 ? [] : [total];
}

function comprobarLaLinea(impresas, total, cifras, donde) {
  if (impresas === total) {
    assert.equal(cifras, null, `${donde}: con todas impresas no hay línea de papel`);
  } else {
    assert.deepEqual(cifras, cifrasEsperadas(impresas, total), `${donde}: la línea de papel cuadra`);
  }
}

function comprobarLasTareas(tareas, caso, idioma, donde) {
  assert.equal(tareas.total, CASOS[caso](idioma).length, `${donde}: en pantalla están todas las tareas`);
  const impresas = tareas.textos.length;
  comprobarLaLinea(impresas, tareas.total, tareas.cifras, `${donde}, la lista`);
  comprobarLaLinea(tareas.menos.impresas, tareas.menos.total, tareas.menos.cifras, `${donde}, las menos expuestas`);
  for (const linea of [tareas.linea, tareas.menos.linea]) {
    assert.doesNotMatch(linea ?? '', /\b1 (?:tareas|tasques)\b/u, `${donde}: la línea de papel concuerda en singular`);
  }
  if (caso === 'unaSolaTarea') {
    assert.equal(impresas, 0, `${donde}: la tarea de 300 letras anchas no cabe en la hoja impresa`);
    assert.match(
      tareas.linea ?? '',
      /^(?:Tu tarea|La teva tasca) /u,
      `${donde}: la línea de papel habla de una sola tarea`,
    );
  }
  if (caso in MENOS_IMPRESAS) {
    assert.equal(tareas.menos.impresas, MENOS_IMPRESAS[caso], `${donde}: las menos expuestas que caben en papel`);
  }
  if (caso === 'doce') {
    assert.ok(
      impresas >= MIN_IMPRESAS_DE_DOCE,
      `${donde}: se imprimen al menos ${MIN_IMPRESAS_DE_DOCE} de las 12 tareas (${impresas})`,
    );
  }
}

for (const [nombre, motor] of [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
]) {
  test(`${nombre}: impresa, ninguna celda desborda, cada hoja cabe en su página, la línea de papel cuadra y los saltos de página son los previstos`, async (t) => {
    const recursos = recursosDelCaso(t);
    const navegador = await lanzarConPlazo(motor, { headless: true }, t.name, { recursos });
    try {
      for (const caso of Object.keys(CASOS)) {
        for (const idioma of ['es', 'ca']) {
          const donde = `${caso}, ${idioma}`;
          const { contexto, pagina } = await abrir(navegador, caso, idioma);
          await comprobarTarjetasDeMercado(pagina, donde);
          const celdas = await medirCeldas(pagina);
          assert.ok(celdas.length > 0 && celdas.every((celda) => celda.texto), `${donde}: la tabla tiene sus celdas`);
          assert.deepEqual(
            celdas.filter((celda) => celda.sobra > 0),
            [],
            `${donde}: las celdas caben en su columna`,
          );
          const { estados, altos, bloques } = await medirHojas(pagina);
          t.diagnostic(resumen(`${nombre}, ${donde}`, altos, bloques));
          for (const estado of CASOS_DE_LA_HOJA_2.includes(caso) ? [] : ESTADOS_LARGOS) {
            assert.ok(estados.includes(estado), `${donde}: la tabla lleva el estado ${estado}`);
          }
          assert.equal(altos.length, HOJAS, `${donde}: el informe tiene sus hojas`);
          const tareas = await medirTareas(pagina);
          t.diagnostic(
            `${nombre}, ${donde}: ${tareas.textos.length} de ${tareas.total} tareas impresas; ${tareas.menos.impresas} de ${tareas.menos.total} menos expuestas; línea de papel ${tareas.alto} px; filas (alto/líneas del nombre+de las marcas): ${tareas.filas.join(' ')}`,
          );
          comprobarLasTareas(tareas, caso, idioma, donde);
          assert.deepEqual(
            altos.filter((alto) => alto > altoUtil),
            [],
            `${donde}: cada hoja cabe en el área útil de su página (${altoUtil} px)`,
          );
          const { filas, despuesDeCadaHoja } = await medirSaltos(pagina);
          assert.deepEqual(
            filas.filter((salto) => salto !== 'avoid'),
            [],
            `${donde}: ninguna fila de tarea se parte entre páginas`,
          );
          assert.deepEqual(despuesDeCadaHoja, ['page'], `${donde}: la hoja 2 empieza página`);
          await comprobarPantallaDeMercado(pagina, caso, donde);
          await contexto.close();
        }
      }
    } finally {
      await cerrarSinSustituir(() => recursos.cerrar(navegador), 'el navegador no se cerró');
    }
  });
}

function caracteresMedidos() {
  const medidos = [];
  for (const { desde, hasta } of INTERVALOS_MEDIBLES) {
    for (let codigo = desde; codigo <= hasta; codigo += 1) {
      const caracter = String.fromCodePoint(codigo);
      if (esMedible(caracter)) {
        medidos.push(caracter);
      }
    }
  }
  return medidos;
}

const REPETICIONES = 12;
const TOLERANCIA_EM = 0.003;

function medirAvances(pagina, caracteres, { clase, padre, etiqueta }) {
  return pagina.evaluate(
    ({ lista, clase, padre, tag, veces }) => {
      const contenedor = document.querySelector(padre);
      const li = document.createElement(contenedor?.tagName === 'OL' || contenedor?.tagName === 'UL' ? 'li' : 'div');
      li.setAttribute(
        'style',
        'position:absolute;visibility:hidden;width:max-content;white-space:pre;overflow-wrap:normal',
      );
      const medida = document.createElement(tag);
      medida.className = clase;
      medida.setAttribute('style', 'display:inline;white-space:pre;overflow-wrap:normal');
      li.append(medida);
      contenedor?.append(li);
      const tamano = Number.parseFloat(getComputedStyle(medida).fontSize);
      const resultado = lista.map((caracter) => {
        medida.textContent = caracter.repeat(veces);
        const rango = document.createRange();
        rango.selectNodeContents(medida);
        return rango.getBoundingClientRect().width / veces / tamano;
      });
      const estilo = getComputedStyle(medida);
      const fuente = `${estilo.fontWeight} ${estilo.fontFamily}`;
      li.remove();
      return { resultado, fuente };
    },
    { lista: caracteres, clase, padre, tag: etiqueta, veces: REPETICIONES },
  );
}

const BASE_HEXADECIMAL = 16;
const CIFRAS_DEL_CODIGO = 4;
const DECIMALES = 3;

function codigoHexadecimal(caracter) {
  return caracter.codePointAt(0).toString(BASE_HEXADECIMAL).toUpperCase().padStart(CIFRAS_DEL_CODIGO, '0');
}

function excesos(caracteres, medidos, negrita) {
  return caracteres.flatMap((caracter, i) => {
    const asignado = avanceDelCaracter(caracter, negrita);
    const medido = medidos[i];
    if (medido <= asignado + TOLERANCIA_EM) {
      return [];
    }
    return [
      `U+${codigoHexadecimal(caracter)} «${caracter}» mide ${medido.toFixed(DECIMALES)} em y se le da ${asignado.toFixed(DECIMALES)}`,
    ];
  });
}

for (const [nombre, motor] of [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
]) {
  test(`${nombre}: ningún carácter mide más que el avance que le da tareas-en-papel.ts, en peso normal y en negrita`, async (t) => {
    const recursos = recursosDelCaso(t);
    const navegador = await lanzarConPlazo(motor, { headless: true }, t.name, { recursos });
    try {
      const { contexto, pagina } = await abrir(navegador, 'anchas', 'es');
      const caracteres = caracteresMedidos();
      const normal = await medirAvances(pagina, caracteres, {
        clase: 'ib-tarea-nombre',
        padre: '.ib-tareas',
        etiqueta: 'span',
      });
      const negrita = await medirAvances(pagina, caracteres, {
        clase: 'ib-menos-nombre',
        padre: '.ib-menos',
        etiqueta: 'b',
      });
      t.diagnostic(
        `${nombre}: ${caracteres.length} caracteres medidos; letra de las tareas: ${normal.fuente}; de las menos expuestas: ${negrita.fuente}`,
      );
      assert.deepEqual(
        [
          ...excesos(caracteres, normal.resultado, false).map((exceso) => `peso normal: ${exceso}`),
          ...excesos(caracteres, negrita.resultado, true).map((exceso) => `negrita: ${exceso}`),
        ],
        [],
        `${nombre}: avances que pasan de la cota`,
      );
      await contexto.close();
    } finally {
      await cerrarSinSustituir(() => recursos.cerrar(navegador), 'el navegador no se cerró');
    }
  });
}

function compacto(texto) {
  return texto.normalize('NFC').replace(/\s+/gu, '');
}

async function paginasDeLaHoja(pagina, indice) {
  await pagina.evaluate((solo) => {
    document.querySelectorAll('.documento > .hoja').forEach((hoja, i) => {
      hoja.style.display = i === solo ? '' : 'none';
    });
  }, indice);
  const pdf = await conPlazo(pagina.pdf({ preferCSSPageSize: true }), PLAZO_MS, 'el PDF de una hoja no se generó');
  await pagina.evaluate(() => {
    document.querySelectorAll('.documento > .hoja').forEach((hoja) => {
      hoja.style.display = '';
    });
  });
  return paginasDelPdf(pdf);
}

test('chromium: el PDF del informe tiene exactamente sus dos páginas, una por hoja, y cada tarea impresa está entera', async (t) => {
  const recursos = recursosDelCaso(t);
  const navegador = await lanzarConPlazo(chromium, { headless: true }, t.name, { recursos });
  try {
    for (const caso of Object.keys(CASOS)) {
      for (const idioma of ['es', 'ca']) {
        const donde = `${caso}, ${idioma}`;
        const { contexto, pagina } = await abrir(navegador, caso, idioma);
        const { altos } = await medirHojas(pagina);
        assert.equal(altos.length, HOJAS, `${donde}: el informe tiene sus hojas`);
        const { textos: impresas } = await medirTareas(pagina);
        const pdf = await conPlazo(pagina.pdf({ preferCSSPageSize: true }), PLAZO_MS, 'el PDF no se generó');
        const paginas = paginasDelPdf(pdf);
        const porHoja = [await paginasDeLaHoja(pagina, 0), await paginasDeLaHoja(pagina, 1)];
        t.diagnostic(`chromium, ${donde}: ${paginas} páginas en el PDF; cada hoja sola, ${porHoja.join(' y ')}`);
        assert.equal(paginas, PAGINAS_DEL_PDF, `${donde}: el PDF tiene ${PAGINAS_DEL_PDF} páginas`);
        assert.deepEqual(porHoja, [1, 1], `${donde}: cada hoja impresa sola ocupa una página`);
        const textos = leerPdf(pdf).map((hoja) => compacto(hoja.texto));
        assert.deepEqual(
          impresas.map(compacto).filter((tarea) => !textos.some((pagina) => pagina.includes(tarea))),
          [],
          `${donde}: cada tarea impresa está entera en una sola página del PDF`,
        );
        await contexto.close();
      }
    }
  } finally {
    await cerrarSinSustituir(() => recursos.cerrar(navegador), 'el navegador no se cerró');
  }
});

const MARGENES_DEL_PLAN_MM = 22;
const ALTO_UTIL_DEL_PLAN = Math.floor((ALTO_DEL_A4_MM - MARGENES_DEL_PLAN_MM) * PIXELES_POR_MM);

async function abrirPlan(navegador, caso, idioma) {
  const direccion = servidor?.address();
  assert.ok(direccion && typeof direccion === 'object', 'El servidor de la prueba está escuchando');
  const contexto = await navegador.newContext({ viewport: { width: 794, height: 1123 } });
  const pagina = await contexto.newPage();
  await conPlazo(
    pagina.goto(`http://127.0.0.1:${direccion.port}/plan-${caso}-${idioma}.html`),
    PLAZO_MS,
    'el plan no se abrió',
  );
  await conPlazo(
    pagina.waitForFunction(() => window.planListo),
    PLAZO_MS,
    'el plan no se pintó',
  );
  assert.equal(await pagina.evaluate(() => window.planListo), 'sí', `plan ${caso}, ${idioma}: se pinta`);
  await pagina.emulateMedia({ media: 'print' });
  await conPlazo(
    pagina.evaluate(() => document.fonts.ready.then(() => undefined)),
    PLAZO_MS,
    'las tipografías no cargaron',
  );
  return { contexto, pagina };
}

async function medirPlan(pagina, conPdf) {
  const { altos, dias } = await pagina.evaluate(() => ({
    altos: [...document.querySelectorAll('.hd-hoja')].map((hoja) => Math.ceil(hoja.getBoundingClientRect().height)),
    dias: document.querySelectorAll('.pe-mes td:not(.pe-dia-fuera)').length,
  }));
  const pdf = conPdf ? await conPlazo(pagina.pdf({ preferCSSPageSize: true }), PLAZO_MS, 'el PDF no se generó') : null;
  return { altos, dias, paginas: pdf ? paginasDelPdf(pdf) : null };
}

const MES_MAS_CORTO = 28;
const MES_MAS_LARGO = 31;

for (const [nombre, motor] of [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
]) {
  test(`${nombre}: el plan de formación impreso cabe en sus hojas, cada una en su página`, async (t) => {
    const recursos = recursosDelCaso(t);
    const navegador = await lanzarConPlazo(motor, { headless: true }, t.name, { recursos });
    try {
      for (const [caso, { hojas }] of Object.entries(CASOS_DEL_PLAN)) {
        for (const idioma of ['es', 'ca']) {
          const donde = `plan ${caso}, ${idioma}`;
          const { contexto, pagina } = await abrirPlan(navegador, caso, idioma);
          const { altos, dias, paginas } = await medirPlan(pagina, nombre === 'chromium');
          t.diagnostic(`${nombre}, ${donde}: hojas de ${altos.join(' y ')} px, ${dias} días en el calendario`);
          assert(
            caso === 'cero' ? dias === 0 : dias >= MES_MAS_CORTO && dias <= MES_MAS_LARGO,
            `${donde}: el calendario muestra un mes completo si hay cursos`,
          );
          assert.equal(altos.length, hojas, `${donde}: el plan tiene sus hojas`);
          assert.deepEqual(
            altos.filter((alto) => alto > ALTO_UTIL_DEL_PLAN),
            [],
            `${donde}: cada hoja cabe en su página`,
          );
          if (paginas !== null) {
            assert.equal(paginas, hojas, `${donde}: el PDF tiene una página por hoja`);
          }
          await contexto.close();
        }
      }
    } finally {
      await cerrarSinSustituir(() => recursos.cerrar(navegador), 'el navegador no se cerró');
    }
  });
}

const LUMINANCIA = {
  maximoDelCanal: 255,
  umbralLineal: 0.03928,
  divisorLineal: 12.92,
  desplazamiento: 0.055,
  escala: 1.055,
  exponente: 2.4,
  pesoRojo: 0.2126,
  pesoVerde: 0.7152,
  pesoAzul: 0.0722,
  medio: 0.179,
};
const CANALES_DE_COLOR = 3;

function esOscuro(color) {
  const partes = (color.match(/\d+(?:\.\d+)?/gu) ?? []).map(Number);
  const opacidad = partes[CANALES_DE_COLOR] ?? 1;
  if (partes.length < CANALES_DE_COLOR || opacidad === 0) {
    return false;
  }
  const lineal = (canal) => {
    const valor = canal / LUMINANCIA.maximoDelCanal;
    return valor <= LUMINANCIA.umbralLineal
      ? valor / LUMINANCIA.divisorLineal
      : ((valor + LUMINANCIA.desplazamiento) / LUMINANCIA.escala) ** LUMINANCIA.exponente;
  };
  const [rojo, verde, azul] = partes.map(lineal);
  const luminancia = LUMINANCIA.pesoRojo * rojo + LUMINANCIA.pesoVerde * verde + LUMINANCIA.pesoAzul * azul;
  return luminancia < LUMINANCIA.medio;
}

async function medirElPapel(pagina) {
  const medida = await pagina.evaluate(() => {
    const fondo = (elemento) => getComputedStyle(elemento).backgroundColor;
    const nombre = (elemento) =>
      [elemento.localName, elemento.id && `#${elemento.id}`, ...[...elemento.classList].map((clase) => `.${clase}`)]
        .filter(Boolean)
        .join('');
    const fondosFuera = [...document.body.querySelectorAll('*')]
      .filter((elemento) => !elemento.closest('.hoja, .hd-hoja') && elemento.getClientRects().length > 0)
      .map((elemento) => ({ nombre: nombre(elemento), fondo: fondo(elemento) }));
    return {
      html: fondo(document.documentElement),
      body: fondo(document.body),
      esquema: getComputedStyle(document.documentElement).colorScheme,
      fondosFuera,
    };
  });
  const { fondosFuera, ...papel } = medida;
  const oscurosFuera = fondosFuera
    .filter(({ fondo }) => esOscuro(fondo))
    .map(({ nombre, fondo }) => `${nombre} (${fondo})`);
  return { ...papel, oscurosFuera };
}

function esPapel(color) {
  return ['rgb(255, 255, 255)', 'rgba(0, 0, 0, 0)', 'transparent'].includes(color);
}

async function abrirPapel(navegador, nombre) {
  const direccion = servidor?.address();
  assert.ok(direccion && typeof direccion === 'object', 'El servidor de la prueba está escuchando');
  const contexto = await navegador.newContext({ viewport: { width: 794, height: 1123 } });
  const pagina = await contexto.newPage();
  await conPlazo(
    pagina.goto(`http://127.0.0.1:${direccion.port}/papel-${nombre}.html`),
    PLAZO_MS,
    `${nombre}: la página no se abrió`,
  );
  if (!nombre.startsWith('ejemplo-')) {
    await conPlazo(
      pagina.waitForFunction(() => window.planListo),
      PLAZO_MS,
      `${nombre}: el plan no se pintó`,
    );
    assert.equal(await pagina.evaluate(() => window.planListo), 'sí', `${nombre}: el plan se pinta`);
  }
  await pagina.emulateMedia({ media: 'print' });
  return { contexto, pagina };
}

for (const [nombre, motor] of [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
]) {
  test(`${nombre}: lo impreso sale en papel blanco con los dos temas, en el informe, en el plan y en los dos juntos`, async (t) => {
    const recursos = recursosDelCaso(t);
    const navegador = await lanzarConPlazo(motor, { headless: true }, t.name, { recursos });
    try {
      for (const tema of TEMAS) {
        for (const impresion of ['ejemplo', ...IMPRESIONES_DEL_RECORRIDO]) {
          const donde = `${impresion}-${tema}`;
          const { contexto, pagina } = await abrirPapel(navegador, donde);
          const papel = await medirElPapel(pagina);
          t.diagnostic(
            `${nombre}, ${donde}: html ${papel.html} (esquema ${papel.esquema}), body ${papel.body}, ${papel.oscurosFuera.length} bloques oscuros fuera de las hojas`,
          );
          assert.equal(papel.esquema, 'light', `${donde}: la página se imprime en el esquema claro`);
          assert.ok(esPapel(papel.html), `${donde}: el fondo de html es papel blanco (${papel.html})`);
          assert.ok(esPapel(papel.body), `${donde}: el fondo de body es papel blanco (${papel.body})`);
          assert.deepEqual(papel.oscurosFuera, [], `${donde}: fuera de las hojas no queda ningún bloque oscuro`);
          await contexto.close();
        }
      }
    } finally {
      await cerrarSinSustituir(() => recursos.cerrar(navegador), 'el navegador no se cerró');
    }
  });
}
