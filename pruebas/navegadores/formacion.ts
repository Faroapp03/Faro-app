import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from 'playwright-core';
import type { EntregaCatalogo, OfertaCatalogo } from '../../src/catalogo-cursos/contrato.ts';
import { ESTADO_HTTP } from '../../src/comun/estados-http.ts';
import { IDENTIDAD_WEB } from '../../src/comun/identidad-web.ts';
import { diaDeCursoEnFrase, fechaDeCursoEnFrase } from '../../web/scripts/catalogo-cursos/fechas-de-curso.js';
import { fechaCorta, partesEnZona, ZONA_BARCELONA } from '../../web/scripts/fechas.js';
import { type Artefacto, huella } from './artefacto.ts';
import type { EntornoObservacion } from './csp-panel.ts';
import type { Fixture } from './fixture.ts';
import { estabilizar } from './observacion.ts';
import {
  comprobarContextosEnPantalla,
  comprobarLetraDelPdf,
  comprobarPaginasConCuerpo,
  elegirOcupacionEnElChat,
  faltanEnElPapel,
  HOJAS_DEL_INFORME,
  type Idioma,
  leerPdf,
  type PaginaPdf,
  PIE_DEL_INFORME,
  papelSinFolio,
  prepararCopia,
  recargarSinRedTrasElPortal,
  SOLO_EN_PANTALLA,
  serieAnualEnPantalla,
  serieAnualEnPapel,
  textosDeLectoresImpresos,
  textoVisible,
} from './recorrido.ts';

const PLAZO_PROPUESTA_MS = 90_000;
const PLAZO_INACCESIBILIDAD_MS = 1000;
const CABECERA_PDF = '%PDF-';
const TOLERANCIA_PX = 1;
const HOJAS_DE_LA_HOJA = 2;
const DIAS_SEMANA = 7;
const DIAS_MINIMOS_DEL_MES = 28;
const DIAS_MAXIMOS_DEL_MES = 31;
const OPCIONES_DE_TIEMPO = 4;
const SOLO_EN_PANTALLA_DE_LA_HOJA = ['.hd[data-plan-elegido] .hd-pie > span', '.pe-calendario-exportar'];
const INDICES_TAREAS = [0, 1];
const ETAPA = 'intermedio';
const MIN_LETRAS_DESCRIPCION = 800;
const MIN_LETRAS_TAREA = 250;
const MAX_LETRAS_TAREA = 300;

const TEXTOS: Record<Idioma, { descripcion: string; tarea: string; si: string; titulo: string; folio: string }> = {
  es: {
    descripcion: [
      'Soy conductor de autobús urbano.',
      'Trabajo en turnos de mañana y de noche en una línea que cruza la ciudad de punta a punta, con paradas en',
      'hospitales, escuelas y mercados. Antes de salir reviso el vehículo, compruebo los frenos, las luces y las',
      'puertas, y anoto cualquier incidencia en el parte del día. Durante el servicio atiendo a las personas',
      'viajeras, les explico los transbordos y las tarifas, ayudo a subir a quien va en silla de ruedas o con',
      'carrito y mantengo la calma cuando hay retenciones, obras o desvíos que obligan a cambiar el itinerario.',
      'Al terminar el turno entrego la recaudación, comento con el equipo de tráfico lo que ha pasado y dejo el',
      'autobús preparado para el siguiente conductor. También participo en la revisión de horarios con los',
      'compañeros y en las sesiones de seguridad vial que organiza la empresa cada trimestre, donde comentamos',
      'los incidentes del periodo, las quejas recibidas y las mejoras que podríamos proponer para el servicio.',
    ].join(' '),
    tarea:
      'Revisar con los compañeros la colección de horarios del servicio nocturno, comparar los tiempos reales de cada parada con los publicados, anotar los retrasos que se repiten por obras o por tráfico y proponer al equipo de planificación una versión más clara para las personas viajeras',
    si: 'Sí, avancemos',
    titulo: 'Tu hoja de ruta',
    folio: '1 / 2',
  },
  ca: {
    descripcion: [
      'Sóc conductor d’autobús urbà.',
      'Treballo en torns de matí i de nit en una línia que travessa la ciutat d’una punta a l’altra, amb parades',
      'a hospitals, escoles i mercats. Abans de sortir reviso el vehicle, comprovo els frens, els llums i les',
      'portes, i anoto qualsevol incidència al comunicat del dia. Durant el servei atenc les persones viatgeres,',
      'els explico els transbordaments i les tarifes, ajudo a pujar qui va amb cadira de rodes o amb cotxet i',
      'mantinc la calma quan hi ha retencions, obres o desviaments que obliguen a canviar l’itinerari. En acabar',
      'el torn lliuro la recaptació, comento amb l’equip de trànsit el que ha passat i deixo l’autobús a punt per',
      'al conductor següent. També participo en la revisió d’horaris amb els companys i en les sessions de',
      'seguretat viària que organitza l’empresa cada trimestre, on parlem de la col·laboració entre torns, de les',
      'queixes rebudes i de les millores que podríem proposar perquè el servei sigui més puntual i més amable.',
    ].join(' '),
    tarea:
      'Revisar amb els companys la col·lecció d’horaris del servei nocturn, comparar els temps reals de cada parada amb els publicats, anotar els retards que es repeteixen per obres o per trànsit i proposar a l’equip de planificació una versió més clara per a les persones viatgeres',
    si: 'Sí, avancem',
    titulo: 'El teu full de ruta',
    folio: '1 / 2',
  },
};

for (const textos of Object.values(TEXTOS)) {
  assert(textos.descripcion.length >= MIN_LETRAS_DESCRIPCION, 'La descripción del caso largo es larga');
  assert(textos.tarea.length >= MIN_LETRAS_TAREA && textos.tarea.length <= MAX_LETRAS_TAREA, 'Tarea larga y admitida');
}

async function cursosDeLaPropuesta(pagina: Page) {
  const propuesta = pagina.locator('section.rc-hoja:not(.rc-hoja-cerrada)').last();
  return propuesta.locator('.rc-hoja-curso').evaluateAll((tarjetas) =>
    tarjetas.map((tarjeta) => {
      const entrada = tarjeta.querySelector<HTMLInputElement>('.rc-curso-eleccion input');
      const enlace = tarjeta.querySelector<HTMLAnchorElement>('a');
      return {
        id: entrada?.id ?? '',
        bloque: entrada?.name.split('-').at(-1) ?? '',
        unidadId: entrada?.value ?? '',
        nombre: tarjeta.querySelector('.cursos-titulo-publicado')?.textContent ?? '',
        resumen: tarjeta.querySelector('.cursos-vistazo')?.textContent ?? '',
        enlace: enlace?.textContent ?? '',
        url: enlace?.getAttribute('href') ?? '',
        destino: enlace?.getAttribute('target'),
        rel: enlace?.getAttribute('rel'),
      };
    }),
  );
}

const PROPUESTA_ABIERTA = 'section.rc-hoja:not(.rc-hoja-cerrada) .rc-cursos-continuar';

async function esperarPropuesta(pagina: Page): Promise<void> {
  await pagina.locator(PROPUESTA_ABIERTA).last().waitFor({ state: 'visible', timeout: PLAZO_PROPUESTA_MS });
}

async function confirmarRequisitos(pagina: Page, tarea: string): Promise<void> {
  await pagina.locator(`${PROPUESTA_ABIERTA} .rc-boton-secundario`).last().click();
  await completarPreferencias(pagina, tarea, true);
  await esperarPropuesta(pagina);
}

type Seleccion = 'primera' | 'maxima';

async function completarPreferencias(pagina: Page, tarea: string | null, revisar = false): Promise<string> {
  const preferencias = pagina.locator('form.rc-hoja-pregunta').last();
  await preferencias.waitFor({ state: 'visible' });
  const siguiente = () => preferencias.locator('[type=submit]').click();
  await preferencias.locator(`input[name$="-etapa"][value="${ETAPA}"]`).check();
  await siguiente();
  await preferencias.locator(`input[name$="-agenda.nivel-digital"][value="${ETAPA}"]`).check();
  await siguiente();
  const opcionesTarea = preferencias.locator('label:has(input[name$="-tarea"]:not([value=""]))');
  const objetivo = tarea ?? (await opcionesTarea.first().innerText());
  await opcionesTarea.filter({ hasText: objetivo }).first().locator('input').check();
  await siguiente();
  for (const lengua of await preferencias.locator('input[type=checkbox][id^="idioma-"]').all()) {
    await lengua.check();
  }
  await siguiente();
  await siguiente();
  await completarDiasYTiempo(preferencias, siguiente);
  if (revisar) {
    const requisitos = await preferencias.locator('input[type=checkbox][id^="requisito-"]').all();
    for (const requisito of requisitos) {
      await requisito.check();
    }
    if (requisitos.length > 0) {
      await siguiente();
    }
  }
  await seleccionarFechaDeInicio(pagina, preferencias);
  await siguiente();
  return objetivo;
}

async function completarDiasYTiempo(preferencias: Locator, siguiente: () => Promise<void>): Promise<void> {
  const todos = preferencias.getByRole('checkbox', { name: /^(Todos|Tots)$/u });
  const diasMarcados = preferencias.locator('input[id^="dia-"]:checked');
  await todos.check();
  assert.equal(await diasMarcados.count(), DIAS_SEMANA);
  await todos.uncheck();
  assert.equal(await diasMarcados.count(), 0);
  for (const dia of ['1', '3', '5']) {
    await preferencias.locator(`input[id^="dia-"][id$="-${dia}"]`).check();
  }
  assert.ok(await todos.evaluate((casilla: HTMLInputElement) => casilla.indeterminate));
  await siguiente();
  await preferencias.locator('input[name^="tiempo-formacion-"][value="60"]').check();
  assert.equal(await preferencias.locator('input[name^="tiempo-formacion-"]').count(), OPCIONES_DE_TIEMPO);
  assert.equal(await preferencias.locator('input[type="number"]').count(), 0);
  await siguiente();
}

async function seleccionarFechaDeInicio(pagina: Page, preferencias: Locator): Promise<void> {
  const inicio = await pagina.evaluate(() => {
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
    const fecha = new Date(`${valor('year')}-${valor('month')}-${valor('day')}T12:00:00Z`);
    fecha.setUTCDate(fecha.getUTCDate() + 2);
    return fecha.toISOString().slice(0, 10);
  });
  await preferencias.locator('input[name^="fecha-formacion-"][value="fecha"]').check();
  const fecha = preferencias.locator(`button[data-fecha="${inicio}"]`);
  if ((await fecha.count()) === 0) {
    await preferencias.locator('.rc-calendario-nav').last().click();
  }
  await fecha.click();
}

async function anadirTareaPropia(pagina: Page, tarea: string): Promise<void> {
  await pagina.locator('#boton-anadir').click();
  await pagina.locator('#texto-tarea-nueva').fill(tarea);
  await pagina.locator('#guardar-tarea-nueva').click();
  const propia = pagina.locator('#lista-tareas li input[type=text]');
  await propia.first().waitFor({ state: 'visible' });
  assert.equal(await propia.first().inputValue(), tarea, 'La tarea propia se conserva entera');
}

async function hastaLaPropuesta(
  pagina: Page,
  idioma: Idioma,
  seleccion: Seleccion,
  { alVer, soloOficiales = false }: { alVer?: (fase: string) => Promise<void>; soloOficiales?: boolean } = {},
): Promise<string> {
  const textos = TEXTOS[idioma];
  await pagina.locator('#conversacion .rc-mensaje').first().waitFor();
  await pagina.locator('#mensaje').fill(textos.descripcion);
  await pagina.locator('#mensaje').press('Enter');
  await elegirOcupacionEnElChat(pagina, () => alVer?.('ocupacion') ?? Promise.resolve());
  const oficiales = pagina.locator('#bloques-oficiales input[type=checkbox]');
  await oficiales.first().waitFor({ state: 'visible' });
  await alVer?.('tareas');
  for (const indice of INDICES_TAREAS) {
    await oficiales.nth(indice).check();
  }
  if (!soloOficiales) {
    await anadirTareaPropia(pagina, textos.tarea);
  }
  for (const fila of await pagina.locator('[data-tarea]:visible').all()) {
    await fila.locator('input[type=radio][value="mucho"]').check();
  }
  await pagina.locator('#form-tareas [type=submit]').click();
  await pagina.locator('#sugerencias .rc-sugerencia').filter({ hasText: textos.si }).click();
  const objetivo = await completarPreferencias(pagina, soloOficiales ? null : textos.tarea);
  await esperarPropuesta(pagina);
  await alVer?.('propuesta');
  if (seleccion === 'maxima') {
    await confirmarRequisitos(pagina, objetivo);
  }
  return objetivo;
}

async function capturar(pagina: Page, ruta: string): Promise<void> {
  if (pagina.context().browser()?.browserType().name() !== 'webkit') {
    await pagina.screenshot({ path: ruta, caret: 'initial' });
  }
}

async function leerDocumento(pagina: Page) {
  return pagina.locator('#hoja-de-ruta .hd[data-plan-elegido]').evaluate((raiz) => ({
    idioma: raiz.getAttribute('lang'),
    hojas: raiz.querySelectorAll('.hd-hoja').length,
    titulo: raiz.querySelector('#hd-titulo')?.textContent ?? '',
    folio: raiz.querySelector('.hd-pie span')?.textContent ?? '',
    diasDelMes: raiz.querySelectorAll('.pe-mes td:not(.pe-dia-fuera)').length,
    contenido: raiz.textContent ?? '',
    fichas: [...raiz.querySelectorAll('.pe-ficha-compacta')].map((ficha) => ({
      texto: ficha.textContent ?? '',
      titulo: ficha.querySelector('h3')?.textContent ?? '',
      url: ficha.querySelector('a.pe-enlace')?.getAttribute('href') ?? '',
      rel: ficha.querySelector('a.pe-enlace')?.getAttribute('rel') ?? '',
    })),
  }));
}

const SIN_RED_A_PROPOSITO = new Set(['/secciones.json', '/api/salud', '/recorrido.html']);
const PREFETCH_SIN_HTTPS = 'Prefetch request denied: URL must be secure (HTTPS)';
const AVISO_TECLADO_WEBKIT = 'Viewport argument key "interactive-widget" not recognized and ignored.';
export interface MensajeDeConsola {
  fase: 'conectada' | 'sin-red';
  tipo: string;
  texto: string;
  url: string;
}

export function comprobarConsolaDeFormacion(
  consola: readonly MensajeDeConsola[],
  origen: string,
  motor: EntornoObservacion['motor'],
  plataforma: NodeJS.Platform = process.platform,
) {
  const http = new URL(origen).protocol === 'http:';
  const reconocidos = consola.filter((mensaje) => {
    if (mensaje.texto === AVISO_TECLADO_WEBKIT) {
      return (
        motor === 'webkit' &&
        plataforma === 'linux' &&
        mensaje.fase === 'conectada' &&
        mensaje.tipo === 'error' &&
        mensaje.url === `${origen}/recorrido.html`
      );
    }
    const url = URL.canParse(mensaje.url) ? new URL(mensaje.url) : null;
    const prefetch = http && mensaje.texto === PREFETCH_SIN_HTTPS && mensaje.url === '';
    return prefetch || (mensaje.fase === 'sin-red' && url?.origin === origen && SIN_RED_A_PROPOSITO.has(url.pathname));
  });
  const errores = consola.filter((mensaje) => !reconocidos.includes(mensaje));
  assert.deepEqual(errores, [], 'El recorrido de formación escribió errores en la consola');
  return reconocidos;
}

type ConImpresiones = { impresiones: number };

async function medirHojasDeFormacion(pagina: Page) {
  return pagina.locator('#hoja-de-ruta .hd-hoja').evaluateAll(
    (elementos, tolerancia) =>
      elementos.map((hoja) => ({
        alto: hoja.clientHeight,
        ancho: hoja.clientWidth,
        contenidoAncho: hoja.scrollWidth,
        finDelCuerpo: hoja.querySelector('.hd-cuerpo')?.getBoundingClientRect().bottom,
        principioDelPie: (() => {
          const pie = hoja.querySelector('.hd-pie');
          return pie && getComputedStyle(pie).display !== 'none' ? pie.getBoundingClientRect().top : null;
        })(),
        recortes: [hoja, ...hoja.querySelectorAll('*')]
          .filter((caja) => {
            const estilo = getComputedStyle(caja);
            return (
              /hidden|clip/u.test(`${estilo.overflowX} ${estilo.overflowY}`) &&
              (caja.scrollHeight > caja.clientHeight + tolerancia || caja.scrollWidth > caja.clientWidth + tolerancia)
            );
          })
          .map((caja) => `${caja.tagName.toLowerCase()}.${caja.className}`),
      })),
    TOLERANCIA_PX,
  );
}

async function comprobarHojasDeFormacion(pagina: Page): Promise<void> {
  const hojas = await medirHojasDeFormacion(pagina);
  assert.equal(hojas.length, HOJAS_DE_LA_HOJA, 'La hoja de ruta conserva sus dos hojas');
  for (const [indice, hoja] of hojas.entries()) {
    const medidas = `hoja ${indice + 1}: ${JSON.stringify(hoja)}`;
    assert(hoja.alto > 0, `La hoja se compone al imprimir (${medidas})`);
    assert(hoja.contenidoAncho <= hoja.ancho + TOLERANCIA_PX, `Los nombres y enlaces caben en el ancho (${medidas})`);
    assert.deepEqual(hoja.recortes, [], `Nada queda recortado (${medidas})`);
    assert(hoja.finDelCuerpo !== undefined, medidas);
    if (hoja.principioDelPie !== null) {
      assert(hoja.finDelCuerpo <= hoja.principioDelPie + TOLERANCIA_PX, `El pie va detrás del cuerpo (${medidas})`);
    }
  }
}

const HOJA_DE_RUTA = '#hoja-de-ruta .hd';

const folioDelPdf =
  (total: number, desde = 0) =>
  (indice: number) =>
    `${desde + indice + 1}/${total}`;

function comprobarFolios(paginas: readonly PaginaPdf[], destino: string): void {
  const folio = folioDelPdf(paginas.length);
  for (const [indice, { texto }] of paginas.entries()) {
    assert(
      texto.normalize('NFC').replace(/\s+/gu, '').startsWith(folio(indice)),
      `La página ${indice + 1} empieza por su folio «${indice + 1} / ${paginas.length}» (${destino})`,
    );
  }
}

function faltanEn(paginas: readonly PaginaPdf[], trozos: readonly string[], folio: (indice: number) => string | null) {
  return faltanEnElPapel(
    papelSinFolio(
      paginas.map(({ texto }) => texto),
      folio,
    ),
    trozos,
  );
}

async function textoDelInformeEnPantalla(pagina: Page): Promise<{ texto: string[]; pies: string[]; serie: boolean }> {
  const vista = await pagina.evaluate(() => {
    const paso = document.querySelector<HTMLElement>('#paso-4');
    const anterior = paso?.dataset.vista ?? null;
    delete paso?.dataset.vista;
    return anterior;
  });
  await estabilizar(pagina);
  await comprobarContextosEnPantalla(pagina);
  const serie = await serieAnualEnPantalla(pagina);
  const texto = await textoVisible(pagina, '#informe', SOLO_EN_PANTALLA);
  const pies = await textoVisible(pagina, '#informe', SOLO_EN_PANTALLA, PIE_DEL_INFORME);
  await pagina.evaluate((anterior) => {
    const paso = document.querySelector<HTMLElement>('#paso-4');
    if (paso && anterior !== null) {
      paso.dataset.vista = anterior;
    }
  }, vista);
  await estabilizar(pagina);
  return { texto, pies, serie };
}

function comprobarInformeDelante(
  paginas: readonly PaginaPdf[],
  folio: (indice: number) => string,
  informe: { texto: string[]; pies: string[]; lectores: readonly string[] },
  destino: string,
): void {
  assert.equal(paginas.length, HOJAS_DEL_INFORME, `El informe ocupa exactamente dos páginas (${destino})`);
  assert.deepEqual(faltanEn(paginas, informe.texto, folio), [], 'El informe va entero delante de la hoja de ruta');
  comprobarLetraDelPdf(paginas, folio, informe.lectores);
  comprobarPaginasConCuerpo(
    paginas.map(({ texto }) => texto),
    folio,
    informe.pies,
  );
}

function comprobarHojaAlFinal(
  paginas: readonly PaginaPdf[],
  hoja: { texto: string[]; pies: string[]; lectores: readonly string[] },
  destino: string,
): number {
  const total = paginas.length;
  let inicio = total;
  while (inicio > 0 && faltanEn(paginas.slice(inicio), hoja.texto, folioDelPdf(total, inicio)).length > 0) {
    inicio -= 1;
  }
  const deLaHoja = paginas.slice(inicio);
  const folio = folioDelPdf(total, inicio);
  assert.deepEqual(faltanEn(deLaHoja, hoja.texto, folio), [], 'La hoja de ruta está entera en el PDF');
  assert.equal(deLaHoja.length, HOJAS_DE_LA_HOJA, `La formación ocupa exactamente dos páginas (${destino})`);
  comprobarLetraDelPdf(deLaHoja, folio, hoja.lectores);
  comprobarPaginasConCuerpo(
    deLaHoja.map(({ texto }) => texto),
    folio,
    hoja.pies,
  );
  return inicio;
}

export function comprobarTotalDePaginas(total: number, conInforme: boolean): void {
  assert.equal(
    total,
    conInforme ? HOJAS_DEL_INFORME + HOJAS_DE_LA_HOJA : HOJAS_DE_LA_HOJA,
    conInforme ? 'El PDF combinado ocupa cuatro páginas' : 'El PDF de formación ocupa dos páginas',
  );
}

async function pdfDe(pagina: Page, destino: string, conInforme: boolean) {
  const hojaDeRuta = await textoVisible(pagina, HOJA_DE_RUTA, SOLO_EN_PANTALLA_DE_LA_HOJA);
  const piesDeLaHoja = await textoVisible(pagina, HOJA_DE_RUTA, SOLO_EN_PANTALLA_DE_LA_HOJA, '.hd-pie');
  const informe = conInforme ? await textoDelInformeEnPantalla(pagina) : { texto: [], pies: [], serie: false };
  await pagina.emulateMedia({ media: 'print' });
  await estabilizar(pagina);
  await comprobarHojasDeFormacion(pagina);
  const lectores = await textosDeLectoresImpresos(pagina);
  const tablaAnual = await serieAnualEnPapel(pagina, informe.serie);
  await pagina.pdf({ path: destino, format: 'A4', printBackground: true });
  await pagina.emulateMedia({ media: null });
  const bytes = readFileSync(destino);
  assert.equal(bytes.subarray(0, CABECERA_PDF.length).toString(), CABECERA_PDF);
  assert(bytes.includes(Buffer.from('%%EOF')), 'El PDF debe estar terminado');
  const paginas = leerPdf(bytes);
  comprobarFolios(paginas, destino);
  const total = paginas.length;
  comprobarTotalDePaginas(total, conInforme);
  const inicioDeLaHoja = comprobarHojaAlFinal(paginas, { texto: hojaDeRuta, pies: piesDeLaHoja, lectores }, destino);
  const paginasDelInforme = paginas.slice(0, inicioDeLaHoja);
  if (conInforme) {
    comprobarInformeDelante(paginasDelInforme, folioDelPdf(total), { ...informe, lectores }, destino);
    assert.deepEqual(
      faltanEn(paginasDelInforme, tablaAnual, folioDelPdf(total)),
      [],
      'La tabla anual completa llega al PDF combinado',
    );
  } else {
    assert.equal(paginasDelInforme.length, 0, `El PDF de la hoja de ruta no lleva otras páginas (${destino})`);
  }
  return {
    archivo: destino,
    bytes: bytes.length,
    sha256: huella(bytes),
    paginas: total,
    paginasDelInforme: paginasDelInforme.length,
    paginasDeLaHoja: total - inicioDeLaHoja,
  };
}

async function imprimirFormacion(pagina: Page, salida: string, nombre: string) {
  await pagina.evaluate(() => {
    const ventana = window as unknown as ConImpresiones & Window;
    ventana.impresiones = 0;
    ventana.print = () => {
      ventana.impresiones += 1;
    };
  });
  const chromium = pagina.context().browser()?.browserType().name() === 'chromium';
  const clases = () => pagina.evaluate(() => document.documentElement.className);
  const bloqueo = () => pagina.locator('#hd-error-impresion').allInnerTexts();
  await pagina.locator('#conversacion .rc-documento-hoja button.rc-boton-secundario').last().click();
  assert.deepEqual(await bloqueo(), [], 'La hoja vigente se puede imprimir');
  assert.match(await clases(), /\bimprimir-hoja\b/u, 'Se imprime solo la hoja de ruta');
  if (await pagina.locator('#volver-documentos').count()) {
    await pagina.locator('#conversacion .rc-documento-hoja a.rc-boton-principal').last().click();
  }
  const hoja = chromium ? await pdfDe(pagina, join(salida, `${nombre}-hoja.pdf`), false) : null;
  if (await pagina.locator('#volver-documentos').isVisible()) {
    await pagina.locator('#volver-documentos').click();
  }
  await pagina.locator('#conversacion .rc-carpeta-los-dos').last().click();
  assert.deepEqual(await bloqueo(), [], 'Los dos documentos se pueden imprimir');
  assert.match(await clases(), /\bimprimir-los-dos\b/u, 'Se imprimen el informe y la hoja seguidos');
  if (await pagina.locator('#volver-documentos').count()) {
    await pagina.locator('#conversacion .rc-documento-hoja a.rc-boton-principal').last().click();
  }
  const dos = chromium ? await pdfDe(pagina, join(salida, `${nombre}-los-dos.pdf`), true) : null;
  if (await pagina.locator('#volver-documentos').isVisible()) {
    await pagina.locator('#volver-documentos').click();
  }
  const impresiones = await pagina.evaluate(() => (window as unknown as ConImpresiones).impresiones);
  assert.equal(impresiones, 2, 'Los dos botones de la carpeta llaman a window.print');
  return { impresiones, hoja, losDos: dos };
}

async function elegirDosCursos(pagina: Page, seleccion: Seleccion, enElCatalogo: CatalogoDelEnsayo) {
  const cursos = [];
  for (const bloque of ['ia', 'digital'] as const) {
    const disponibles = await cursosDeLaPropuesta(pagina);
    const candidatas = disponibles.filter((c) => c.bloque === bloque);
    assert(candidatas.length > 0, `Hay al menos una oferta disponible en ${bloque}`);
    if (seleccion === 'maxima') {
      candidatas.sort((a, b) => b.nombre.length - a.nombre.length);
    }
    const curso = candidatas[0];
    assert(curso?.id, `La oferta de ${bloque} tiene un radio identificable`);
    assert(curso.nombre.trim() && curso.resumen.trim(), 'Cada curso tiene nombre y resumen visibles');
    assert(curso.enlace.trim(), 'El enlace a la ficha oficial tiene texto');
    assert.equal(new URL(curso.url).protocol, 'https:', `Enlace seguro: ${curso.url}`);
    assert.equal(curso.destino, '_blank');
    assert.equal(curso.rel, 'noopener noreferrer');
    assert(enElCatalogo(curso.url), `El curso está en el catálogo publicado: ${curso.url}`);
    const dato = enElCatalogo.buscar(curso.unidadId);
    assert(dato, 'La unidad elegida existe en el catálogo publicado');
    assert.equal(dato.oferta.url, curso.url);
    assert.equal(dato.oferta.titulo_programa, curso.nombre);
    const proveedor = pagina.locator(`li:has(#${curso.id}) .lecturas-ficha-fuente`);
    assert.equal(await proveedor.textContent(), dato.proveedor);
    cursos.push({ ...curso, proveedor: dato.proveedor });
    const radio = pagina.locator(`#${curso.id}`);
    const grupo = radio.locator('xpath=ancestor::fieldset');
    for (let intento = 0; !(await radio.isVisible()) && intento < disponibles.length; intento += 1) {
      const siguiente = grupo.locator('.cursos-paginas button[data-paso="siguiente"]');
      assert(
        (await siguiente.isVisible()) && (await siguiente.isEnabled()),
        `La oferta ${curso.id} debe aparecer al paginar`,
      );
      await siguiente.click();
    }
    await radio.check();
    if (bloque === 'ia') {
      await pagina.locator(`${PROPUESTA_ABIERTA} .rc-boton-principal`).last().click();
      await esperarPropuesta(pagina);
    }
  }
  assert.notEqual(cursos[0]?.unidadId, cursos[1]?.unidadId, 'Se escogen dos ofertas distintas');
  return cursos;
}

function enBarcelona(instante: string, idioma: Idioma): string {
  return fechaCorta(partesEnZona(instante, ZONA_BARCELONA), idioma);
}

function fechasQueExplicanElLimite(oferta: OfertaCatalogo): boolean {
  const { calendario_aula, calendario_formacion } = oferta.hechos;
  const formacion = calendario_formacion.motivo === 'conocido' ? calendario_formacion.valor : null;
  const calendarioDeClases =
    formacion &&
    typeof formacion === 'object' &&
    'tipo' in formacion &&
    (formacion.tipo === 'periodo-formativo' || (formacion.tipo === 'sesiones' && formacion.sesiones.length > 0));
  return calendario_aula.motivo === 'conocido' || Boolean(calendarioDeClases);
}

export function comprobarDatosDeFicha(texto: string, oferta: OfertaCatalogo, idioma: Idioma): void {
  const ca = idioma === 'ca';
  const comprobada = ca ? 'Faro va comprovar l’oferta' : 'Faro comprobó la oferta';
  assert(
    texto.includes(`${comprobada} ${diaDeCursoEnFrase(oferta.comprobado_el, idioma, 'el')}.`),
    'La ficha conserva la comprobación de la oferta',
  );
  const publicadaHasta = ca ? 'està publicada' : 'está publicada';
  if (oferta.cierra_el && !fechasQueExplicanElLimite(oferta)) {
    assert(
      texto.includes(`${publicadaHasta} ${fechaDeCursoEnFrase(oferta.cierra_el, idioma, 'hasta')}.`),
      'La ficha conserva el límite publicado aplicable',
    );
  } else {
    assert(!texto.includes(publicadaHasta), 'Sin límite publicado, la ficha no presenta ninguno');
  }
  const modalidad = oferta.hechos.modalidad;
  const nombres: Record<string, Record<Idioma, string>> = {
    'en-linea': { es: 'En línea', ca: 'En línia' },
    presencial: { es: 'Presencial', ca: 'Presencial' },
    mixta: { es: 'Mixta', ca: 'Mixta' },
  };
  const nombre = typeof modalidad.valor === 'string' ? nombres[modalidad.valor]?.[idioma] : undefined;
  if (modalidad.motivo === 'conocido' && nombre) {
    assert(texto.includes(nombre), 'La modalidad procede del catálogo');
  }
  if (oferta.incidencia_enlace_el) {
    assert(
      texto.includes(`(${enBarcelona(oferta.incidencia_enlace_el, idioma)})`),
      'La incidencia observada conserva su fecha',
    );
  }
}

async function comprobarInformeEnEntrega(pagina: Page): Promise<void> {
  await pagina.locator('.rc-cuerpo[data-entrega="final"]').waitFor({ state: 'visible', timeout: 15_000 });
  const carpeta = pagina.locator('.rc-entrega-final .rc-carpeta');
  await carpeta.locator('.rc-documento:not(.rc-documento-hoja) a.rc-boton-principal').click();
  await pagina.locator('#paso-4 #informe .informe-breve').waitFor({ state: 'visible' });
  await pagina.locator('#volver-documentos').click();
  await carpeta.waitFor({ state: 'visible' });
}

export async function comprobarSalidaFinal(pagina: Page): Promise<void> {
  const carpeta = pagina.locator('.rc-entrega-final .rc-carpeta');
  await carpeta.locator('[data-nueva-conversacion]').click();
  const dialogo = pagina.locator('#dialogo-nueva');
  assert.equal(await dialogo.evaluate((d) => (d as HTMLDialogElement).open), true);
  await dialogo.evaluate((d) => (d as HTMLDialogElement).close());
  assert.equal(await carpeta.isVisible(), true, 'Cancelar conserva la carpeta');
  await carpeta.locator('[data-volver="3"]').click();
  assert.equal(await pagina.locator('.rc-cuerpo').getAttribute('data-entrega'), null);
  await pagina.locator('#tarjeta-tareas').waitFor({ state: 'visible' });
  assert.equal(await pagina.locator('#volver-documentos').count(), 0);
  await pagina.locator('[data-nueva-conversacion]:visible').first().click();
  await pagina.locator('#confirmar-dialogo-nueva').click();
  await pagina.locator('.rc-cuerpo[data-paso="1"]').waitFor({ state: 'visible' });
  assert.equal(await pagina.locator('#volver-documentos').count(), 0);
}

async function esperarEntregaDeFormacion(pagina: Page, acreditacion: 'primera' | 'omitir') {
  const eleccion = pagina.locator('#conversacion .rc-acreditaciones').last();
  const tarjeta = pagina.locator('#conversacion .rc-documento-hoja').last();
  await pagina.locator('#conversacion .rc-acreditaciones, #conversacion .rc-documento-hoja').last().waitFor({
    state: 'visible',
    timeout: PLAZO_PROPUESTA_MS,
  });
  let certificado: { codigo: string; nombre: string } | null = null;
  if (await eleccion.isVisible()) {
    if (acreditacion === 'primera') {
      const opcion = eleccion.locator('button.rc-acreditacion-opcion').first();
      const codigoVisible = (await opcion.locator('.rc-acreditacion-codigo').innerText()).trim();
      const codigo = /[A-Z]{4}\d{4}$/u.exec(codigoVisible)?.[0];
      const nombre = (await opcion.locator('.rc-acreditacion-nombre').innerText()).trim();
      assert(codigo && nombre, 'La tarjeta ofrece el código y el nombre del certificado');
      certificado = { codigo, nombre };
      await opcion.click();
    } else {
      await eleccion.locator('button.rc-boton-secundario').click();
    }
  }
  return { tarjeta, certificado };
}

async function comprobarCertificado(pagina: Page, archivo: string, certificado: { codigo: string; nombre: string }) {
  const normalizar = (s: string) => s.normalize('NFC').replace(/\s+/gu, '').toLocaleLowerCase('es');
  const pantalla = normalizar((await pagina.locator('#hoja-de-ruta .pe-acreditacion').textContent()) ?? '');
  const papel = normalizar(
    leerPdf(readFileSync(archivo))
      .map((p) => p.texto)
      .join(' '),
  );
  for (const valor of [certificado.codigo, certificado.nombre]) {
    assert(pantalla.includes(normalizar(valor)), `El documento conserva ${valor}`);
    assert(papel.includes(normalizar(valor)), `El PDF conserva ${valor}`);
  }
}

function comprobarFichasElegidas(
  documento: Awaited<ReturnType<typeof leerDocumento>>,
  cursos: Awaited<ReturnType<typeof elegirDosCursos>>,
  enElCatalogo: CatalogoDelEnsayo,
  idioma: Idioma,
): void {
  for (const [indice, curso] of cursos.entries()) {
    const ficha = documento.fichas.find((f) => f.titulo.includes(curso.nombre) && f.url === curso.url);
    assert(ficha, `Existe la ficha del curso ${indice + 1}`);
    assert(ficha.titulo.includes(curso.nombre) && ficha.texto.includes(curso.proveedor));
    assert.equal(ficha.url, curso.url, 'La ficha conserva la URL exacta de la elección');
    assert.equal(ficha.rel, 'noopener noreferrer');
    const datos = enElCatalogo.buscar(curso.unidadId);
    assert(datos);
    comprobarDatosDeFicha(ficha.texto, datos.oferta, idioma);
  }
}

export async function recorrerFormacion(opciones: {
  pagina: Page;
  idioma: Idioma;
  enElCatalogo: CatalogoDelEnsayo;
  salida: string;
  nombre: string;
  seleccion: Seleccion;
  alVer?: (fase: string) => Promise<void>;
  probarEntregaFinal?: boolean;
  acreditacion?: 'primera' | 'omitir';
  soloOficiales?: boolean;
}) {
  const { pagina, idioma, enElCatalogo, salida, nombre } = opciones;
  const textos = TEXTOS[idioma];
  const objetivo = await hastaLaPropuesta(pagina, idioma, opciones.seleccion, opciones);
  const cursos = await elegirDosCursos(pagina, opciones.seleccion, enElCatalogo);
  await pagina.locator(`${PROPUESTA_ABIERTA} .rc-boton-principal`).last().click();
  const { tarjeta, certificado } = await esperarEntregaDeFormacion(pagina, opciones.acreditacion ?? 'omitir');
  await tarjeta.waitFor({ state: 'visible', timeout: PLAZO_PROPUESTA_MS });
  if (opciones.probarEntregaFinal) {
    await comprobarInformeEnEntrega(pagina);
  }
  await opciones.alVer?.('entrega');
  const resumen = await tarjeta.innerText();
  assert.match(resumen, /\b2\b/u, 'La carpeta cuenta los dos cursos elegidos');
  await tarjeta.locator('a.rc-boton-principal').click();
  await pagina.locator('#paso-4[data-vista="hoja"] #hoja-de-ruta .hd[data-plan-elegido]').waitFor({ state: 'visible' });
  await estabilizar(pagina);
  const documento = await leerDocumento(pagina);
  assert.equal(documento.idioma, idioma, 'El documento declara el idioma del recorrido');
  assert.equal(documento.hojas, HOJAS_DE_LA_HOJA);
  assert.equal(documento.titulo, textos.titulo);
  assert.equal(documento.folio, textos.folio);
  assert(!documento.contenido.includes(objetivo), 'La tarea del informe laboral queda fuera de la hoja de ruta');
  assert(
    documento.diasDelMes >= DIAS_MINIMOS_DEL_MES && documento.diasDelMes <= DIAS_MAXIMOS_DEL_MES,
    'El calendario muestra un mes completo',
  );
  assert.equal(documento.fichas.length, 2, 'El documento contiene solo las dos ofertas elegidas');
  comprobarFichasElegidas(documento, cursos, enElCatalogo, idioma);
  await capturar(pagina, join(salida, `${nombre}.png`));
  const acreditacionEnPantalla = certificado
    ? await pagina.locator('#hoja-de-ruta .pe-acreditacion').innerText()
    : null;
  if (await pagina.locator('#volver-documentos').isVisible()) {
    await pagina.locator('#volver-documentos').click();
  }
  const impresion = await imprimirFormacion(pagina, salida, nombre);
  if (certificado && impresion.hoja) {
    await comprobarCertificado(pagina, impresion.hoja.archivo, certificado);
  }
  const nombreMasLargo = Math.max(...cursos.map((curso) => curso.nombre.length));
  return { cursos, documento, impresion, nombreMasLargo, certificado, acreditacionEnPantalla };
}

export type CatalogoDelEnsayo = ((url: string) => boolean) & {
  buscar: (id: string) => { oferta: OfertaCatalogo; proveedor: string } | null;
};
export function consultaDelCatalogo(catalogo: EntregaCatalogo): CatalogoDelEnsayo {
  const proveedor = new Map(catalogo.proveedores.map((p) => [p.id, p.nombre]));
  const buscar = (id: string) => {
    const oferta = catalogo.ofertas.find((o) => o.unidad.id === id);
    if (!oferta) {
      return null;
    }
    const nombre = proveedor.get(oferta.proveedor_id);
    return nombre ? { oferta, proveedor: nombre } : null;
  };
  return Object.assign((url: string) => catalogo.ofertas.some((o) => o.url === url), { buscar });
}
export function catalogoPublicado(artefacto: Artefacto): CatalogoDelEnsayo {
  const archivos = [...artefacto.fichas.keys()].filter((ruta) =>
    /^web\/datos\/catalogo-cursos\/[^/]+\.json$/u.test(ruta),
  );
  assert.equal(archivos.length, 1, 'La construcción publica un catálogo de cursos');
  const ruta = archivos[0];
  assert(ruta);
  return consultaDelCatalogo(JSON.parse(artefacto.leer(ruta).toString('utf8')) as EntregaCatalogo);
}

async function sinRed(pagina: Page, fixture: Fixture, idioma: Idioma) {
  await fixture.apagar();
  await assert.rejects(
    fetch(`${fixture.origen}/recorrido.html`, {
      headers: { ...IDENTIDAD_WEB },
      signal: AbortSignal.timeout(PLAZO_INACCESIBILIDAD_MS),
    }),
  );
  return recargarSinRedTrasElPortal(pagina, idioma, fixture.origen);
}

async function recargar(pagina: Page, idioma: Idioma): Promise<void> {
  assert.equal((await pagina.reload({ waitUntil: 'load' }))?.status(), ESTADO_HTTP.correcto);
  await pagina.waitForFunction((elegido) => document.documentElement.lang === elegido, idioma);
}

async function seleccionMaxima(opciones: Parameters<typeof recorrerFormacion>[0]) {
  const { pagina, salida, nombre } = opciones;
  try {
    const visto = await recorrerFormacion(opciones);
    return { correcto: true, cursos: visto.cursos.length, fallo: '', aviso: [] as string[] };
  } catch (error) {
    await capturar(pagina, join(salida, `${nombre}-fallo.png`));
    return {
      correcto: false,
      cursos: await pagina.locator('#hoja-de-ruta .pe-ficha-compacta').count(),
      fallo: String(error),
      aviso: await pagina.locator('#hd-error-impresion').allInnerTexts(),
      medidas: await medirHojasEnImpresion(pagina),
    };
  }
}

function prepararMedida(pagina: Page): Promise<boolean> {
  return pagina.evaluate(() => {
    const raiz = document.documentElement;
    const bloqueada = raiz.classList.contains('formacion-no-imprimible');
    raiz.classList.remove('formacion-no-imprimible');
    raiz.classList.add('imprimir-hoja');
    return bloqueada;
  });
}

async function restaurar(pagina: Page, bloqueada: boolean): Promise<void> {
  await pagina.evaluate((estaba) => {
    const raiz = document.documentElement;
    raiz.classList.remove('imprimir-hoja');
    raiz.classList.toggle('formacion-no-imprimible', estaba);
  }, bloqueada);
}

async function medirHojasEnImpresion(pagina: Page) {
  await pagina.emulateMedia({ media: 'print' });
  const bloqueada = await prepararMedida(pagina);
  try {
    await estabilizar(pagina);
    const hojas = await medirHojasDeFormacion(pagina);
    const partes = await pagina.locator('#hoja-de-ruta .hd-hoja').evaluateAll((elementos) =>
      elementos.map((hoja) =>
        [...hoja.querySelectorAll('.hd-cuerpo > *')].map((parte) => ({
          parte: `${parte.className} ${parte.querySelector('h3')?.textContent ?? ''}`.trim(),
          alto: Math.round(parte.getBoundingClientRect().height),
        })),
      ),
    );
    return hojas.map((hoja, indice) => ({ ...hoja, partes: partes[indice] ?? [] }));
  } finally {
    await restaurar(pagina, bloqueada);
    await pagina.emulateMedia({ media: 'screen' });
  }
}

function registrarConsola(pagina: Page) {
  const registro = { fase: 'conectada' as MensajeDeConsola['fase'], consola: [] as MensajeDeConsola[] };
  pagina.on('console', (mensaje) => {
    if (mensaje.type() === 'error') {
      const { fase } = registro;
      registro.consola.push({ fase, tipo: mensaje.type(), texto: mensaje.text(), url: mensaje.location().url });
    }
  });
  return registro;
}

export async function probarFormacion(opciones: {
  pagina: Page;
  fixture: Fixture;
  idioma: Idioma;
  salida: string;
  enElCatalogo: CatalogoDelEnsayo;
}) {
  const { pagina, fixture, idioma } = opciones;
  const registro = registrarConsola(pagina);
  await pagina.addInitScript((elegido) => {
    localStorage.setItem('faro-idioma', elegido);
    localStorage.setItem('faro-modo-elegido', 'ia-off');
  }, idioma);
  assert.equal((await pagina.goto(`${fixture.origen}/recorrido.html`))?.status(), ESTADO_HTTP.correcto);
  await pagina.waitForFunction((elegido) => document.documentElement.lang === elegido, idioma);
  await prepararCopia(pagina);
  const comun = { ...opciones, seleccion: 'primera' as const };
  const conectada = await recorrerFormacion({ ...comun, nombre: `${idioma}-formacion` });
  await recargar(pagina, idioma);
  const maxima = await seleccionMaxima({ ...comun, seleccion: 'maxima', nombre: `${idioma}-formacion-maxima` });
  registro.fase = 'sin-red';
  const desconectada = await sinRed(pagina, fixture, idioma);
  return {
    idioma,
    etapa: ETAPA,
    cursos: conectada.cursos.length,
    nombreMasLargo: conectada.nombreMasLargo,
    letrasDescripcion: TEXTOS[idioma].descripcion.length,
    letrasTarea: TEXTOS[idioma].tarea.length,
    conectada: { documento: conectada.documento, impresion: conectada.impresion },
    sinRed: desconectada,
    seleccionMaxima: maxima,
    consola: registro.consola,
  };
}
