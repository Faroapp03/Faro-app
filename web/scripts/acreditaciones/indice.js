import { cercana, comparar, frase, MINIMO_CONSULTA, palabrasComunes, referencia, terminosUtiles } from './terminos.js';

/** @import { Alias, Catalogo, Certificado } from './catalogo.js' */
/** @import { Nombres } from './textos.js' */
/** @typedef {{ principales:string[], otros:string[] }} Oficio */
/** @typedef {Map<string,Oficio>} Oficios */
/** @typedef {Map<string,Map<number,number>>} Diccionario */
/** @typedef {Record<string,Nombres>} Familias */
/** @typedef {ReturnType<typeof prepararFicha>} Ficha */
/** @typedef {{puntos:number[], opciones:string[], ampliar:boolean,orientativo?:boolean}} Resultado */
/** @typedef {{fichas:Ficha[], ocupaciones:Oficios, diccionario:Diccionario, codigos:Set<string>}} Indice */
/** @typedef {{entrada:string,pista:string,relevantes:Map<string,number>, opciones:string[]}} Consulta */

const PESO = { titulos: 1.7, tareas: 1, principales: 1.5, otros: 1.15 };
const PUNTOS = {
  directa: 100,
  grupo: 60,
  titulo: 58,
  palabra: 5,
  oficio: 40,
  similar: 29,
  multiplicador: 7,
  tema: 21,
  tarea: 10,
};
const MINIMO = { palabras: 2, proporcion: 0.4, suma: 7, relativa: 0.6, nombre: 3, longitud: 5, ampliar: 4 };
const TOPE = { palabras: 4, cortas: 3, oficios: 4, seleccion: 5, consulta: 200, exactitud: 68, oficio: 7, nombre: 8 };
const DUPLICAR = 2;
const ESPERAR_ELECCION = new Set(['monitor ocio tiempo libre', 'mecanico coches', 'patronista textil']);

/** @param {Certificado} fila @param {Familias} familias */
function prepararFicha(fila, familias) {
  const [codigo, es, ca, , , familia, , directas, grupo, unidades] = fila;
  return {
    codigo,
    directas,
    grupo,
    titulos: [frase(es), frase(ca)],
    temas: (familias[familia] ?? []).map(frase),
    tareas: unidades.flatMap((par) => par.flatMap((t) => (t ? [frase(t)] : []))),
  };
}

/** @param {Catalogo['ocupaciones']} ocupaciones @param {Alias} alias @returns {Oficios} */
function prepararOficios(ocupaciones, alias) {
  return new Map(
    Object.entries(ocupaciones).map(([id, titulos]) => {
      const principales = titulos.flatMap((t) => t.split('/')).map(frase);
      const otros = [...new Set((alias[id] ?? []).map(frase))].filter(
        (x) => x.length >= MINIMO_CONSULTA && !principales.includes(x),
      );
      return [id, { principales, otros }];
    }),
  );
}

/** @param {Ficha[]} fichas @param {Oficios} ocupaciones */
function prepararDiccionario(fichas, ocupaciones) {
  /** @type {Diccionario} */
  const diccionario = new Map();
  /** @param {number} i @param {string[]} textos @param {number} peso */
  function agregar(i, textos, peso) {
    for (const k of terminosUtiles(textos.join(' '))) {
      const filas = diccionario.get(k) ?? new Map();
      filas.set(i, Math.max(filas.get(i) ?? 0, peso));
      diccionario.set(k, filas);
    }
  }
  fichas.forEach((f, i) => {
    agregar(i, f.titulos, PESO.titulos);
    agregar(i, f.tareas, PESO.tareas);
    for (const id of [...f.directas, ...f.grupo]) {
      const oficio = ocupaciones.get(id);
      if (oficio) {
        agregar(i, oficio.principales, PESO.principales);
        agregar(i, oficio.otros, PESO.otros);
      }
    }
  });
  return diccionario;
}

/** @param {Indice} indice @param {string[]} palabras */
function coincidencias({ diccionario, fichas }, palabras) {
  /** @type {Map<number,{n:number,suma:number}>} */
  const hallados = new Map();
  for (const token of palabras) {
    const filas = diccionario.get(token);
    if (!filas) {
      continue;
    }
    const peso = Math.log(fichas.length / filas.size);
    for (const [i, valor] of filas) {
      const h = hallados.get(i) ?? { n: 0, suma: 0 };
      h.n++;
      h.suma += valor * peso;
      hallados.set(i, h);
    }
  }
  return hallados;
}

/** @param {Indice} indice @param {string} entrada @param {number[]} puntos */
function aproximar(indice, entrada, puntos) {
  const palabras = terminosUtiles(entrada);
  if (palabras.length < MINIMO.palabras || /^(donde|com|on|quiero|vull|puedo|puc)\b/.test(entrada)) {
    return;
  }
  const ranking = ordenarAproximadas(indice, palabras);
  const corte = (ranking[0]?.nota ?? 0) * MINIMO.relativa;
  for (const { i, nota } of ranking.slice(0, TOPE.oficios)) {
    if (nota >= corte) {
      puntos[i] = nota;
    }
  }
}

/** @param {Indice} indice @param {string[]} palabras */
function ordenarAproximadas(indice, palabras) {
  const primera = indice.diccionario.get(palabras[0] ?? '');
  const ranking = [];
  for (const [i, { n, suma }] of coincidencias(indice, palabras)) {
    if (n < MINIMO.palabras || n < palabras.length * MINIMO.proporcion || suma < MINIMO.suma) {
      continue;
    }
    if (n < palabras.length && palabras.length <= TOPE.cortas && !primera?.has(i)) {
      continue;
    }
    ranking.push({ i, nota: suma * n });
  }
  return ranking.sort((a, b) => b.nota - a.nota);
}

/** @param {Oficio} oficio @param {string} entrada @param {string[]} claves */
function notaDelNombre({ principales, otros }, entrada, claves) {
  let mejor = 0;
  for (const nombre of principales) {
    mejor = Math.max(mejor, comparar(nombre, entrada, claves) * DUPLICAR);
  }
  if (mejor < TOPE.nombre) {
    for (const nombre of otros) {
      mejor = Math.max(mejor, comparar(nombre, entrada, claves) * DUPLICAR - 1);
    }
  }

  return mejor;
}

/** @param {string} entrada @param {Oficios} ocupaciones */
function buscarOficios(entrada, ocupaciones) {
  const claves = entrada.split(' '),
    primera = claves[0] ?? '';
  /** @type {Map<string,number>} */
  const relevantes = new Map();
  for (const [id, { principales, otros }] of ocupaciones) {
    const mejor = notaDelNombre({ principales, otros }, entrada, claves);
    const prefijo = primera.length >= MINIMO.longitud && principales.some((x) => x.startsWith(primera));
    if (mejor >= MINIMO.nombre || (mejor > 0 && (claves.length > 1 || prefijo))) {
      relevantes.set(id, mejor);
    }
  }
  const orden = [...relevantes].sort((a, b) => b[1] - a[1]);
  const maxOficio = orden[0]?.[1] ?? 0;
  const opciones = orden
    .filter(([, valor]) => valor >= Math.min(MINIMO.nombre, maxOficio))
    .slice(0, TOPE.oficios)
    .map(([id]) => id);
  return { relevantes, opciones, maxOficio };
}

/** @param {string[]} codigos @param {Map<string,number>} relevantes @param {number} base */
function valorar(codigos, relevantes, base) {
  let nota = 0;
  for (const id of codigos) {
    const valor = relevantes.get(id);
    if (valor) {
      nota = Math.max(nota, base + valor * PUNTOS.multiplicador);
    }
  }
  return nota;
}

/** @param {Ficha} f @param {Consulta} consulta @param {string[]} palabras */
function puntuar(f, { entrada, pista, relevantes, opciones }, palabras) {
  if (opciones.length && ESPERAR_ELECCION.has(pista)) {
    return 0;
  }
  const titulo = Math.max(...f.titulos.map((t) => comparar(t, entrada, palabras)));
  const nota = Math.max(
    titulo ? PUNTOS.titulo + titulo * PUNTOS.palabra : 0,
    valorar(f.directas, relevantes, PUNTOS.oficio),
    valorar(f.grupo, relevantes, PUNTOS.similar),
  );
  if (nota) {
    return nota;
  }
  if (f.temas.some((t) => comparar(t, entrada, palabras))) {
    return PUNTOS.tema;
  }
  const umbral = palabras.length === 1 ? MINIMO.palabras : 1;
  return f.tareas.some((t) => comparar(t, entrada, palabras) >= umbral) ? PUNTOS.tarea : 0;
}

/** @param {string} entrada */
function temaDe(entrada) {
  if (/\b(?:mejillon\w*|musclo\w*)\b/.test(entrada) && /\b(?:cria\w*|cultiv\w*|engord\w*|engreix\w*)\b/.test(entrada)) {
    return 'moluscos bivalvos';
  }
  if (
    /\b(?:florista|floristes|floristeria)\b/.test(entrada) &&
    !/geren|admin|transpor|repart|netej|limpi/.test(entrada)
  ) {
    return 'floristeria';
  }
  if (/\b(?:peluqueria|perruqueria)\b/.test(entrada) && /\b(?:pelo|cabell\w*|tino|peino|pentino)\b/.test(entrada)) {
    return 'peluqueria';
  }
  return '';
}

/** @param {string} entrada */
function atenderMayores(entrada) {
  return (
    /\b(?:cuid\w*|atend\w*|atenc\w*|atiendo|atenc|auxiliar|ajudo|ayudo)\b/.test(entrada) &&
    /\b(?:mayores|ancian\w*|gent gran|persones grans|dependient\w*|dependents|avis)\b/.test(entrada)
  );
}

/** @param {number[]} puntos @returns {Resultado} */
function soloFichas(puntos) {
  return { puntos, opciones: [], ampliar: false };
}

/** @param {Ficha[]} fichas @param {string} entrada @param {string} pista */
function porTema(fichas, entrada, pista) {
  const titulos = fichas.map((f) => f.titulos[0] ?? '');
  const piscina = /\bpiscin\w*\b/.test(entrada),
    playa = /\b(?:playa|platj\w*|mar|riu|rio)\b/.test(entrada);
  if (piscina !== playa && /\b(?:socor\w*|rescat\w*|salvavidas|salvament\w*)\b/.test(entrada)) {
    const entorno = piscina ? 'instalaciones acuaticas' : 'espacios acuaticos naturales';
    return soloFichas(titulos.map((t) => Number(t.includes(`socorrismo ${entorno}`))));
  }
  const tema = temaDe(entrada);
  if (tema) {
    const puntos = titulos.map((t) => (t.includes(tema) ? 1 / t.length : 0));
    if (puntos.some(Boolean)) {
      return { ...soloFichas(puntos), orientativo: true };
    }
  }
  if (!pista && atenderMayores(entrada)) {
    const puntos = titulos.map((t) => Number(t.startsWith('atencion sociosanitaria personas ')));
    if (puntos.some(Boolean)) {
      return { ...soloFichas(puntos), orientativo: true };
    }
  }
  if (['socorrista', 'socorrismo', 'socorrisme'].includes(entrada)) {
    return soloFichas(titulos.map((t) => Number(t.startsWith('socorrismo '))));
  }
  return null;
}

/** @param {Indice} indice @param {string} texto */
function identificar({ fichas, codigos }, texto) {
  const codigo = texto.toUpperCase().replace(/[\s-]/g, '');
  const exacto = codigos.has(codigo);
  if (exacto || /^[A-Z]{3,5}\d{1,5}[A-Z]?$/.test(codigo)) {
    return soloFichas(fichas.map((f) => Number(exacto ? f.codigo === codigo : f.codigo.startsWith(codigo))));
  }
  const entrada = frase(texto);
  if (entrada.length < MINIMO_CONSULTA) {
    return soloFichas(fichas.map(() => 0));
  }
  if (fichas.some((f) => f.titulos.includes(entrada))) {
    return soloFichas(fichas.map((f) => Number(f.titulos.includes(entrada))));
  }
  return null;
}

/** @param {Indice} indice @param {string} texto @returns {Resultado} */
function consultar(indice, texto) {
  const q = texto.trim().slice(0, TOPE.consulta);
  if (!q) {
    return soloFichas(indice.fichas.map(() => 1));
  }
  const encontrada = identificar(indice, q);
  if (encontrada) {
    return encontrada;
  }
  const entrada = frase(q),
    palabras = entrada.split(' ');
  const pista = referencia(entrada);
  const tematica = porTema(indice.fichas, entrada, pista);
  if (tematica) {
    return tematica;
  }
  const ocupacion = pista || entrada.replace(/\b(?:coches?|cotxes?)\b/g, 'automovil');
  const { relevantes, opciones, maxOficio } = buscarOficios(ocupacion, indice.ocupaciones);
  const consulta = { entrada, pista, relevantes, opciones };
  const puntos = indice.fichas.map((f) => puntuar(f, consulta, palabras));
  const exactitud = Math.max(...puntos);
  const ampliar =
    !pista &&
    maxOficio < TOPE.oficio &&
    entrada.length >= MINIMO.ampliar &&
    palabras.length <= TOPE.palabras &&
    exactitud < TOPE.exactitud &&
    terminosUtiles(entrada).length > 0 &&
    opciones.length < TOPE.oficios;
  if (!pista && !exactitud) {
    aproximar(indice, entrada, puntos);
  }
  return { puntos, opciones, ampliar, orientativo: (!exactitud || !!pista) && puntos.some(Boolean) };
}

/** @param {string} entrada @param {Oficio} oficio @param {Diccionario} diccionario @param {boolean} primero */
function incluir(entrada, oficio, diccionario, primero) {
  const palabras = terminosUtiles(entrada);
  const formas = [...oficio.principales, ...oficio.otros];
  const nombre = terminosUtiles(formas.join(' '));
  const n = palabras.filter((x) => nombre.includes(x)).length;
  if (formas.some((y) => cercana(entrada, y))) {
    return true;
  }
  const partes = entrada.split(' ');
  const inicial = partes.find((x) => !palabrasComunes.has(x) && x.length >= MINIMO_CONSULTA) ?? '';
  const tieneOficio = formas.some((y) => y.split(' ').some((x) => x === inicial || cercana(inicial, x)));
  if (n >= MINIMO.palabras && tieneOficio) {
    return true;
  }
  if (!primero) {
    return false;
  }
  const destacado = formas.some((y) => y === inicial || (!y.includes(' ') && partes.includes(y)));
  const especifico = palabras.some((x) => nombre.includes(x) && (diccionario.get(x)?.size ?? Infinity) <= TOPE.cortas);
  return (
    destacado || especifico || (tieneOficio && palabras.length <= TOPE.cortas) || (palabras.length === 1 && n === 1)
  );
}

/** @param {Ficha} ficha @param {string} id */
function porOficio(ficha, id) {
  if (ficha.directas.includes(id)) {
    return PUNTOS.directa;
  }
  return ficha.grupo.includes(id) ? PUNTOS.grupo : 0;
}

/** @param {Catalogo} datos @param {Alias} alias @param {Familias} familias */
export function crearIndice({ certificados, ocupaciones }, alias, familias) {
  const oficios = prepararOficios(ocupaciones, alias);
  const fichas = certificados.map((f) => prepararFicha(f, familias));
  const indice = {
    fichas,
    ocupaciones: oficios,
    diccionario: prepararDiccionario(fichas, oficios),
    codigos: new Set(fichas.map((f) => f.codigo)),
  };
  return {
    /** @param {string} texto */
    consultar: (texto) => consultar(indice, texto),
    /** @param {string} id */
    paraOficio: (id) => fichas.map((f) => porOficio(f, id)),
    /** @param {string} texto @param {string[]} opciones @param {{esco:string}[]} candidatas */
    completar(texto, opciones, candidatas) {
      const entrada = frase(texto);
      if (!terminosUtiles(entrada).length) {
        return opciones;
      }
      const nuevas = new Set(opciones);
      for (const [pos, { esco }] of candidatas.slice(0, TOPE.seleccion).entries()) {
        const oficio = oficios.get(esco);
        if (oficio && incluir(entrada, oficio, indice.diccionario, pos === 0)) {
          nuevas.add(esco);
        }
      }
      return [...nuevas].slice(0, TOPE.oficios);
    },
  };
}
