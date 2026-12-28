import { esJavaScriptDelServidor } from './presupuesto-criterios.mjs';
import { COMPRIMIBLE } from './presupuesto-servidor.mjs';

export const POCA_GANANCIA = 0.9;
const CIFRAS_DE_HUELLA = 16;
const CORRECTO = 200;
const NO_AUTORIZADO = 401;

export const VIAS = Object.freeze({
  serviceWorker: 'el propio service worker (destino serviceworker)',
  fetch: 'fetch: precarga y paquete del service worker y fetch() de la página (destino empty)',
  pagina: 'la página y sus Workers (documento, script, style, font, image, worker…)',
});
export function viaDe(destino) {
  if (destino === 'serviceworker') {
    return 'serviceWorker';
  }
  return destino === 'empty' ? 'fetch' : 'pagina';
}

const TIPOS = [
  ['JS', /javascript/u],
  ['JSON', /json/u],
  ['HTML', /html/u],
  ['CSS', /css/u],
  ['fuentes', /^font\//u],
  ['imágenes', /^image\//u],
];
export const tipoDe = (tipo) => TIPOS.find(([, patron]) => patron.test(tipo ?? ''))?.[0] ?? 'otros';

const suma = (lista, campo) => lista.reduce((total, e) => total + (e[campo] ?? 0), 0);
const tamanoDe = (e) => e.tamano ?? e.servidos ?? 0;

const conCuerpo = (entradas) => entradas.filter((e) => e.metodo === 'GET' && e.estado === CORRECTO && e.sinComprimir);

export function repeticionesDeAutenticacion(entradas) {
  return entradas.filter(
    (e, i) => e.metodo === 'GET' && e.estado === NO_AUTORIZADO && entradas.slice(i + 1).some((d) => d.ruta === e.ruta),
  ).length;
}

export function cifras(entradas) {
  const direcciones = new Set(entradas.map((e) => e.ruta)).size;
  return {
    peticiones: entradas.length,
    direcciones,
    repetidas: entradas.length - direcciones,
    bytesServidos: suma(entradas, 'servidos'),
    bytesDeLasRespuestas: entradas.reduce((total, e) => total + tamanoDe(e), 0),
    bytesSinComprimir: suma(entradas, 'sinComprimir'),
    repeticionesDeAutenticacion: repeticionesDeAutenticacion(entradas),
  };
}

export function compresionPorTipo(entradas) {
  const porTipo = {};
  for (const e of conCuerpo(entradas)) {
    const clase = tipoDe(e.tipo);
    porTipo[clase] ??= { respuestas: 0, sinComprimir: 0, tamano: 0, servidos: 0, codificaciones: {} };
    const grupo = porTipo[clase];
    grupo.respuestas += 1;
    grupo.sinComprimir += e.sinComprimir;
    grupo.tamano += tamanoDe(e);
    grupo.servidos += e.servidos ?? 0;
    const clave = e.codificacion ?? 'ninguna';
    grupo.codificaciones[clave] = (grupo.codificaciones[clave] ?? 0) + 1;
  }
  for (const grupo of Object.values(porTipo)) {
    grupo.razon = grupo.tamano ? grupo.sinComprimir / grupo.tamano : null;
  }
  return porTipo;
}

const linea = (e) => ({
  ruta: e.ruta,
  tipo: e.tipo,
  destino: e.destino,
  sinComprimir: e.sinComprimir,
  tamano: tamanoDe(e),
  servidos: e.servidos,
  aceptada: e.aceptada,
});

export function revisionDeCompresion(entradas) {
  const unicas = new Map(conCuerpo(entradas).map((e) => [`${e.ruta}|${e.codificacion}`, e]));
  const lista = [...unicas.values()];
  return {
    textoSinComprimir: lista.filter((e) => !e.codificacion && COMPRIMIBLE.test(e.tipo ?? '')).map(linea),
    pocaGanancia: lista.filter((e) => e.codificacion && tamanoDe(e) > POCA_GANANCIA * e.sinComprimir).map(linea),
  };
}

export function mismoContenido(entradas) {
  const porHuella = new Map();
  for (const e of conCuerpo(entradas)) {
    const grupo = porHuella.get(e.huella) ?? new Map();
    grupo.set(e.ruta, e);
    porHuella.set(e.huella, grupo);
  }
  const grupos = [...porHuella.entries()]
    .filter(([, rutas]) => rutas.size > 1)
    .map(([huella, rutas]) => {
      const lista = [...rutas.values()];
      return {
        huella: huella.slice(0, CIFRAS_DE_HUELLA),
        rutas: lista.map((e) => e.ruta),
        bytes: lista[0].sinComprimir,
        sobranSinComprimir: suma(lista.slice(1), 'sinComprimir'),
        sobranServidos: suma(lista.slice(1), 'servidos'),
      };
    });
  return {
    grupos,
    bytesDuplicadosSinComprimir: suma(grupos, 'sobranSinComprimir'),
    bytesDuplicadosServidos: suma(grupos, 'sobranServidos'),
  };
}

export function repeticiones(entradas) {
  const veces = new Map();
  for (const e of entradas.filter((x) => x.metodo === 'GET')) {
    const porVia = veces.get(e.ruta) ?? {};
    porVia[viaDe(e.destino)] = (porVia[viaDe(e.destino)] ?? 0) + 1;
    veces.set(e.ruta, porVia);
  }
  const dentroDeUnaVia = {};
  const porVariasVias = [];
  for (const [ruta, porVia] of veces) {
    for (const [via, n] of Object.entries(porVia)) {
      if (n > 1) {
        dentroDeUnaVia[via] ??= [];
        dentroDeUnaVia[via].push({ ruta, veces: n });
      }
    }
    if (Object.keys(porVia).length > 1) {
      porVariasVias.push({ ruta, porVia });
    }
  }
  return { dentroDeUnaVia, porVariasVias };
}

export function cifrasDelRegistro(registro, corte) {
  const get = registro.filter((e) => e.metodo === 'GET');
  const porVia = Object.fromEntries(
    Object.keys(VIAS).map((via) => [via, cifras(get.filter((e) => viaDe(e.destino) === via))]),
  );
  const js = get.filter(esJavaScriptDelServidor);
  return {
    todo: cifras(registro),
    get: cifras(get),
    porVia,
    javascript: cifras(js),
    javascriptAlCorte: cifras(js.filter((e) => e.llegada <= corte)),
    compresion: compresionPorTipo(get),
    revisionDeCompresion: revisionDeCompresion(get),
    mismoContenido: mismoContenido(get),
    repeticiones: repeticiones(get),
    protocolos: [...new Set(registro.map((e) => e.protocolo))],
    sinIdentidadEsperada: registro.filter((e) => !e.identidadEsperada).length,
    cortadas: registro.filter((e) => e.completa === false).map((e) => e.ruta),
  };
}
