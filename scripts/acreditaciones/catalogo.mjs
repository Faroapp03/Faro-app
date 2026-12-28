import { diasEntreFechas } from '../../compartido/utilidades/fechas.ts';
import { DENOMINACIONES_DE_DICCIONARIO } from '../../motores/ocupaciones/src/index.ts';
import { certificadosRelacionados } from '../../src/dominio/acreditacion.ts';

function exigir(ok, campo) {
  if (!ok) {
    throw new Error(`Acreditaciones: falta o es incorrecto ${campo}`);
  }
}

const NIVEL_MAXIMO = 3;
const texto = (s) => typeof s === 'string' && s.trim().length > 0;
const bilingue = ({ es, ca }) => (texto(es) || texto(ca)) && [es, ca].every((s) => s === null || texto(s));
const duracion = (n) => n === null || (Number.isSafeInteger(n) && n > 0);

function enlace(url, host) {
  exigir(texto(url), host);
  const u = new URL(url);
  exigir(u.protocol === 'https:' && u.host === host && !u.username && !u.password, host);
  return url;
}

function referencias(a, derechos) {
  const citas = derechos.citas.filter((x) => x.id === 'estatuto-23-3');
  exigir(citas.length === 1, 'el artículo 23.3');
  const cita = { enlace: enlace(citas[0].enlace, 'www.boe.es') };
  const { telefono, url, comprobado } = a.punto_de_informacion;
  exigir(/^[\d ]+$/.test(telefono), 'el teléfono del punto de información');
  exigir(diasEntreFechas(comprobado, comprobado) === 0, 'la fecha del punto de información');
  const punto = { telefono, url: enlace(url, 'www.cornella.cat'), comprobado };
  const enlaces = {};
  for (const clave of ['tramite', 'expedicion', 'agencia', 'orientacion']) {
    const host = ['tramite', 'expedicion'].includes(clave) ? 'tramits.gencat.cat' : 'fp.gencat.cat';
    const { ca, es } = a.enlaces[clave];
    enlaces[clave] = { ca: enlace(ca, host) };
    if (es !== undefined || clave === 'tramite') {
      enlaces[clave].es = enlace(es ?? ca, host);
    }
  }
  exigir(diasEntreFechas(a.fecha_boe, a.fecha_boe) === 0, 'la fecha del BOE');
  return { comprobado: a.fecha_boe, enlaces, cita, punto };
}

function relacionar(a, { esco: id, isco08 }, porCodigo, revisiones) {
  // Con ESCO confirmado solo cuentan las relaciones revisadas para ese oficio.
  // El apartado histórico del SEPE y el grupo ISCO sin oficio quedan fuera del índice.
  const pares = certificadosRelacionados(a, { esco: id, isco08 });
  const vistos = new Set();
  for (const [codigo, tipo] of pares) {
    exigir(!vistos.has(codigo) && (tipo === 'ocupacion' || tipo === 'grupo'), `el vínculo de ${id}`);
    const revision = a.revision.ids[id]?.[codigo];
    exigir(/^R-[0-9a-f]{7}$/.test(revision) && !revisiones.has(revision), `la revisión de ${id} y ${codigo}`);
    exigir(Object.hasOwn(a.certificados, codigo), `el certificado ${codigo}`);
    revisiones.add(revision);
    vistos.add(codigo);
    porCodigo.get(codigo)?.[tipo].push(id);
  }
  return pares.some(([codigo]) => porCodigo.has(codigo));
}

function indice({ acreditacion: a, esco, catalan }, codigos) {
  const porCodigo = new Map(codigos.map((k) => [k, { ocupacion: [], grupo: [] }]));
  const ocupaciones = {};
  const alias = {};
  const revisiones = new Set();
  for (const id of Object.keys(a.relaciones.ocupaciones).sort()) {
    const oficio = esco.ocupaciones[id];
    exigir(/^\d{4}(?:\.\d+)+$/.test(id) && oficio?.isco08 === id.split('.')[0], `la ocupación ${id}`);
    if (!relacionar(a, { esco: id, isco08: oficio.isco08 }, porCodigo, revisiones)) {
      continue;
    }
    const tituloCa = catalan.ocupaciones[id];
    exigir(texto(oficio.titulo) && texto(tituloCa), `el título bilingüe de ${id}`);
    const alternativos = oficio.alternativos ?? [];
    exigir(Array.isArray(alternativos) && alternativos.every(texto), `las denominaciones de ${id}`);
    const { es = [], ca = [] } = DENOMINACIONES_DE_DICCIONARIO.get(id) ?? {};
    ocupaciones[id] = [oficio.titulo, tituloCa];
    alias[id] = [...new Set([...alternativos, ...es, ...ca])];
  }
  return { porCodigo, ocupaciones, alias };
}

function fila(codigo, ficha, vinculos) {
  const { nombre, nivel, horas, familia, boe, unidades } = ficha;
  exigir(
    /^[A-Z]{4}\d{4}[A-Z]?$/.test(codigo) && /^[A-Z]{3}$/.test(familia) && codigo.startsWith(familia),
    `la familia de ${codigo}`,
  );
  exigir(
    Number.isInteger(nivel) && nivel >= 1 && nivel <= NIVEL_MAXIMO && duracion(horas),
    `el nivel o las horas de ${codigo}`,
  );
  exigir(
    unidades.every((u) => duracion(u.horas) && bilingue(u.nombre)),
    `las unidades de ${codigo}`,
  );
  exigir(bilingue(nombre), `el nombre de ${codigo}`);
  // Mismo criterio que horasDelCertificado, incluso en fichas sin ocupaciones relacionadas.
  const suma = unidades.reduce((n, u) => n + (u.horas ?? 0), 0);
  return [
    codigo,
    nombre.es ?? nombre.ca,
    nombre.ca ?? nombre.es,
    nivel,
    horas !== null && horas >= suma ? horas : null,
    familia,
    enlace(boe, 'www.boe.es'),
    vinculos.ocupacion,
    vinculos.grupo,
    unidades.map((u) => [u.nombre.es, u.nombre.ca]),
  ];
}

export function catalogo(datos, derechos) {
  const a = datos.acreditacion;
  const disponibles = new Set(Object.keys(a.certificados));
  for (const codigo of a.no_disponibles) {
    exigir(disponibles.delete(codigo), `la exclusión de ${codigo}`);
  }
  exigir(disponibles.size, 'el catálogo de certificados');
  const codigos = [...disponibles].sort();
  const { porCodigo, ocupaciones, alias } = indice(datos, codigos);
  const certificados = codigos.map((k) => fila(k, a.certificados[k], porCodigo.get(k)));
  return { fichas: { ...referencias(a, derechos), ocupaciones, certificados }, alias };
}
