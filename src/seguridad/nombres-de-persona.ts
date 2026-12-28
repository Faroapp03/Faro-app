import { CON_MAYUSCULA_INICIAL, formaDeNombre, segunLaLista } from '../comun/nombres-propios.ts';
import { sinDistinguirMayusculas } from '../comun/sin-distinguir-mayusculas.ts';
import type { Limpieza } from './limpieza.ts';
import { type ContextoDelRol, PRONOMBRES_TRAS_EL_NOMBRE, papelesDeOtrasPersonas } from './otras-personas.ts';
import { ACABA_COMO_UN_OFICIO, expresionDePresentacion, patronesDeNombres } from './patrones-de-nombres.ts';

const NOMBRES = patronesDeNombres(sinDistinguirMayusculas);

const MARCA_DE_NOMBRE = '[nombre eliminado]';
const PRESENTACION_Y_ARTICULO = expresionDePresentacion(sinDistinguirMayusculas);
const PALABRA_DE_NOMBRE = /[^\S\n]*(\p{L}+(?:['’·-]\p{L}+)*)/uy;
const GUION = '-';
const FRONTERA = /[^\S\n]*(?:$|\n|[\d,.;:!?¡¿()[\]…"«»“”—–-]|(?:y|e|i|and)(?!\p{L}))/iuy;
const PARTICULAS = new Set(['de', 'del']);
const PARTICULAS_DE_FUERA = new Set(['el', 'da', 'dos', 'ben', 'di', 'van', 'ait']);
const ARTICULOS_DE_PARTICULA = new Set(['la', 'las', 'los', 'les']);
const ENTRE_APELLIDOS = 'i';
const SEGUNDAS_PARTES_DE_COMPUESTO = new Set(['dios', 'o', 'cabeza']);
const NO_SON_NOMBRE_TRAS_PARTICULA = new Set(['manana']);
const ABREN_UN_COMPLEMENTO = new Set(['de', 'del', 'en']);
const GRAMATICALES = new Set(
  [
    'a al ante asi con contra de del desde durante e el en entre hasta la las le les lo los me mi mis muy nada ni no',
    'nos o os para pero por que se si sin so sobre solo su sus te tu tus u un una uno unos unas y ya yo',
    'amb els em ens et fins i jo na per pel pels poc sense ses seu seva sota tot tots uns',
  ].flatMap((linea) => linea.split(' ')),
);
const VERBOS_TRAS_EL_NOMBRE = new Set(
  [
    'soy estoy trabajo tengo llevo hago vivo cuido limpio atiendo preparo cocino vendo conduzco reparto coso corto',
    'pinto monto arreglo reparo instalo cargo ordeno gestiono ayudo doy cobro sirvo plancho lavo peino recojo coloco',
    'reviso controlo vigilo programo leo llamo contesto recibo pido hablo estudio busco voy vengo uso manejo fabrico',
    'soldo mido lijo pego pongo quito saco cojo tomo bajo paso guardo tejo bordo riego curo cuadro ando era tenia',
    'soc estic treballo tinc porto faig visc netejo cuino venc cuso tallo munto dono rento poso passo pujo tanco rego',
    'truco mesuro duc',
  ].flatMap((linea) => linea.split(' ')),
);
const LUGARES_EMPRESAS_Y_PALABRAS_DEL_TRABAJO = new Set(
  [
    'barcelona badalona catalunya cataluna espana espanya europa girona hospitalet lhospitalet lleida madrid manresa',
    'mataro reus sabadell tarragona terrassa',
    'adecco aldi alcampo amazon bbva bonpreu cabify caixabank caprabo carrefour clece condis correos decathlon',
    'deliveroo eroski eulen ferrovial glovo ikea inditex lidl mango mcdonalds mercadona movistar primark prosegur',
    'randstad renfe santander securitas starbucks telefonica telepizza uber zara',
    'becaria becario duena dueno freelance glover interina interino jubilada jubilado rider suplente',
  ].flatMap((linea) => linea.split(' ')),
);

const ENTRE_NOMBRES = /[^\S\n]*(?:,|(?:y|e|i)(?!\p{L}))[^\S\n]*/uy;
const MAX_NOMBRES_TRAS_UN_ROL = 4;

type Palabra = { texto: string; desde: number; hasta: number };
type Tramo = { desde: number; hasta: number; sustituto: string };
type Presentacion = { inequivoca: boolean; cualquierOrigen: boolean; articulo: 'personal' | 'comun' | null };
type Parte = { palabra: Palabra; particula: string | null };
type NombreLeido = {
  fin: number;
  hasta: number;
  conMayuscula: boolean;
  conApellidos: boolean;
  inequivoco: boolean;
};

function palabraEn(texto: string, desde: number): Palabra | null {
  PALABRA_DE_NOMBRE.lastIndex = desde;
  const encontrada = PALABRA_DE_NOMBRE.exec(texto);
  if (!encontrada) {
    return null;
  }
  const hasta = PALABRA_DE_NOMBRE.lastIndex;
  const palabra = encontrada[1] as string;
  return { texto: palabra, desde: hasta - palabra.length, hasta };
}

function hayFrontera(texto: string, posicion: number): boolean {
  FRONTERA.lastIndex = posicion;
  return FRONTERA.test(texto);
}

function parteDelNombre(parte: string): boolean {
  const { forma, dePila, apellido, oficio } = segunLaLista(parte);
  if (oficio || GRAMATICALES.has(forma) || VERBOS_TRAS_EL_NOMBRE.has(forma)) {
    return false;
  }
  return dePila || apellido;
}

function puedeSeguirAlNombre(palabra: string): boolean {
  return palabra.split(GUION).every(parteDelNombre);
}

function puedeSerNombreDePila(palabra: string): boolean {
  const [primera, ...resto] = palabra.split(GUION);
  const { forma, dePila, oficio } = segunLaLista(primera as string);
  if (!dePila || oficio || GRAMATICALES.has(forma)) {
    return false;
  }
  return resto.every(parteDelNombre);
}

function nombreDeCualquierOrigen(palabra: string): boolean {
  if (!CON_MAYUSCULA_INICIAL.test(palabra)) {
    return false;
  }
  return palabra.split(GUION).every((parte) => {
    const { forma, noEsNombre } = segunLaLista(parte);
    if (noEsNombre || GRAMATICALES.has(forma) || VERBOS_TRAS_EL_NOMBRE.has(forma)) {
      return false;
    }
    return !LUGARES_EMPRESAS_Y_PALABRAS_DEL_TRABAJO.has(forma);
  });
}

function abreUnComplemento(texto: string, desde: number): boolean {
  const palabra = palabraEn(texto, desde);
  if (!palabra || GRAMATICALES.has(formaDeNombre(palabra.texto))) {
    return false;
  }
  return CON_MAYUSCULA_INICIAL.test(palabra.texto) || hayFrontera(texto, palabra.hasta);
}

function acabaElNombre(texto: string, posicion: number): boolean {
  if (hayFrontera(texto, posicion)) {
    return true;
  }
  const siguiente = palabraEn(texto, posicion);
  if (!siguiente) {
    return false;
  }
  const { forma, dePila, apellido, oficio } = segunLaLista(siguiente.texto);
  if (GRAMATICALES.has(forma)) {
    return ABREN_UN_COMPLEMENTO.has(forma) && abreUnComplemento(texto, siguiente.hasta);
  }
  if (VERBOS_TRAS_EL_NOMBRE.has(forma) || oficio) {
    return true;
  }
  return !dePila && !apellido && ACABA_COMO_UN_OFICIO.test(forma);
}

function particulaEn(texto: string, desde: number): { forma: string; hasta: number } | null {
  const primera = palabraEn(texto, desde);
  const forma = primera?.texto.toLowerCase();
  if (!primera || !forma) {
    return null;
  }
  const deFuera = PARTICULAS_DE_FUERA.has(forma) && CON_MAYUSCULA_INICIAL.test(primera.texto);
  if (forma !== ENTRE_APELLIDOS && !PARTICULAS.has(forma) && !deFuera) {
    return null;
  }
  const articulo = forma === 'de' ? palabraEn(texto, primera.hasta) : null;
  const conArticulo = articulo?.texto.toLowerCase();
  if (articulo && conArticulo && ARTICULOS_DE_PARTICULA.has(conArticulo)) {
    return { forma: `${forma} ${conArticulo}`, hasta: articulo.hasta };
  }
  return { forma, hasta: primera.hasta };
}

function parteEn(texto: string, desde: number): Parte | null {
  const particula = particulaEn(texto, desde);
  const palabra = palabraEn(texto, particula?.hasta ?? desde);
  return palabra ? { palabra, particula: particula?.forma ?? null } : null;
}

function sigueConMayuscula(palabra: Palabra, nombre: NombreLeido): boolean {
  return nombre.conMayuscula && CON_MAYUSCULA_INICIAL.test(palabra.texto);
}

function esApellidoQueEsOficio(texto: string, palabra: Palabra, nombre: NombreLeido): boolean {
  const { forma, dePila, apellido, oficio } = segunLaLista(palabra.texto);
  if (!oficio || !(dePila || apellido) || palabra.texto.includes(GUION) || GRAMATICALES.has(forma)) {
    return false;
  }
  if (nombre.inequivoco || sigueConMayuscula(palabra, nombre)) {
    return true;
  }
  const siguiente = palabraEn(texto, palabra.hasta);
  return siguiente !== null && puedeSeguirAlNombre(siguiente.texto);
}

function apellidoDeFuera(palabra: Palabra, nombre: NombreLeido): boolean {
  return (
    sigueConMayuscula(palabra, nombre) && (puedeSeguirAlNombre(palabra.texto) || nombreDeCualquierOrigen(palabra.texto))
  );
}

function sigueTrasParticula(parte: Parte, nombre: NombreLeido): boolean {
  const [primera, ...resto] = parte.palabra.texto.split(GUION);
  const { forma, dePila, apellido, oficio } = segunLaLista(primera as string);
  if (!resto.every(parteDelNombre)) {
    return false;
  }
  if (SEGUNDAS_PARTES_DE_COMPUESTO.has(forma)) {
    return parte.particula !== ENTRE_APELLIDOS;
  }
  if (oficio || NO_SON_NOMBRE_TRAS_PARTICULA.has(forma) || GRAMATICALES.has(forma)) {
    return false;
  }
  if (VERBOS_TRAS_EL_NOMBRE.has(forma) || !(dePila || apellido)) {
    return false;
  }
  const conMayuscula = nombre.conApellidos && sigueConMayuscula(parte.palabra, nombre);
  if (parte.particula === ENTRE_APELLIDOS) {
    return apellido && conMayuscula;
  }
  return dePila || nombre.inequivoco || conMayuscula;
}

function sigueAlNombre(texto: string, parte: Parte, nombre: NombreLeido): boolean {
  const { palabra, particula } = parte;
  if (particula && PARTICULAS_DE_FUERA.has(particula)) {
    return apellidoDeFuera(palabra, nombre);
  }
  if (particula) {
    return sigueTrasParticula(parte, nombre);
  }
  if (puedeSeguirAlNombre(palabra.texto) || esApellidoQueEsOficio(texto, palabra, nombre)) {
    return true;
  }
  return sigueConMayuscula(palabra, nombre) && nombreDeCualquierOrigen(palabra.texto);
}

function finDelNombre(texto: string, primera: Palabra, como: Pick<NombreLeido, 'inequivoco' | 'conApellidos'>): number {
  const nombre: NombreLeido = { fin: primera.hasta, hasta: primera.hasta, conMayuscula: true, ...como };
  let parte = parteEn(texto, nombre.hasta);
  while (parte && sigueAlNombre(texto, parte, nombre)) {
    nombre.conMayuscula = sigueConMayuscula(parte.palabra, nombre);
    nombre.hasta = parte.palabra.hasta;
    nombre.conApellidos = true;
    if (nombre.conMayuscula || acabaElNombre(texto, nombre.hasta)) {
      nombre.fin = nombre.hasta;
    }
    parte = parteEn(texto, nombre.hasta);
  }
  return nombre.fin;
}

function nombreSeguro(texto: string, primera: Palabra, fin: number, presentacion: Presentacion): boolean {
  if (presentacion.inequivoca || presentacion.articulo === 'personal') {
    return true;
  }
  if (CON_MAYUSCULA_INICIAL.test(primera.texto) || fin > primera.hasta) {
    return true;
  }
  return acabaElNombre(texto, primera.hasta);
}

function presentacionDe(grupos: Record<string, string | undefined>): Presentacion {
  const inequivoca = grupos.inequivoca !== undefined;
  const cualquierOrigen = grupos.apodo === undefined;
  if (grupos.personal !== undefined) {
    return { inequivoca, cualquierOrigen, articulo: 'personal' };
  }
  return { inequivoca, cualquierOrigen, articulo: grupos.comun !== undefined ? 'comun' : null };
}

function puedeSerSuNombre(palabra: string, presentacion: Presentacion): boolean {
  return puedeSerNombreDePila(palabra) || (presentacion.cualquierOrigen && nombreDeCualquierOrigen(palabra));
}

function nombreTrasPresentacion(texto: string, desde: number, presentacion: Presentacion): Tramo | null {
  const primera = palabraEn(texto, desde);
  if (!primera || !puedeSerSuNombre(primera.texto, presentacion)) {
    return null;
  }
  const inequivoco = presentacion.inequivoca || presentacion.articulo === 'personal';
  const fin = finDelNombre(texto, primera, { inequivoco, conApellidos: false });
  if (!nombreSeguro(texto, primera, fin, presentacion)) {
    return null;
  }
  return { desde: primera.desde, hasta: fin, sustituto: MARCA_DE_NOMBRE };
}

function tramoDelPatron(texto: string, encontrado: RegExpExecArray, tratamiento: boolean): Tramo {
  const antes = encontrado[1] as string;
  const nombre = encontrado[2] as string;
  const desde = encontrado.index + antes.length;
  const primera = { texto: nombre, desde, hasta: desde + nombre.length };
  const conApellidos = !tratamiento && /\s/.test(nombre);
  return {
    desde,
    hasta: finDelNombre(texto, primera, { inequivoco: !tratamiento, conApellidos }),
    sustituto: MARCA_DE_NOMBRE,
  };
}

function sinSolapes(tramos: Tramo[]): Tramo[] {
  let hecho = 0;
  return [...tramos]
    .sort((a, b) => a.desde - b.desde)
    .filter((tramo) => {
      if (tramo.desde < hecho) {
        return false;
      }
      hecho = tramo.hasta;
      return true;
    });
}

function sustituirTramos(texto: string, tramos: Tramo[]): Limpieza {
  const aplicados = sinSolapes(tramos);
  let resultado = '';
  let hecho = 0;
  for (const tramo of aplicados) {
    resultado += texto.slice(hecho, tramo.desde) + tramo.sustituto;
    hecho = tramo.hasta;
  }
  return { texto: resultado + texto.slice(hecho), eliminados: aplicados.length };
}

export function quitarNombresDeLosPatrones(texto: string): Limpieza {
  const tramos = NOMBRES.flatMap(({ patron, tratamiento }) =>
    [...texto.matchAll(patron)].map((encontrado) => tramoDelPatron(texto, encontrado, tratamiento)),
  );
  return sustituirTramos(texto, tramos);
}

export function quitarNombresDeLaLista(texto: string): Limpieza {
  const nombres = [...texto.matchAll(PRESENTACION_Y_ARTICULO)].flatMap((encontrada) => {
    const desde = encontrada.index + encontrada[0].length;
    return nombreTrasPresentacion(texto, desde, presentacionDe(encontrada.groups ?? {})) ?? [];
  });
  return sustituirTramos(texto, nombres);
}

function puedeSerNombreDeOtraPersona(palabra: string, contexto: ContextoDelRol): boolean {
  if (CON_MAYUSCULA_INICIAL.test(palabra)) {
    return puedeSerNombreDePila(palabra) || (contexto.cualquierOrigen && nombreDeCualquierOrigen(palabra));
  }
  if (!contexto.minusculas || !puedeSerNombreDePila(palabra)) {
    return false;
  }
  if (contexto.llamado) {
    return true;
  }
  const { forma, noEsNombre } = segunLaLista(palabra.split(GUION)[0] as string);
  return !noEsNombre && !VERBOS_TRAS_EL_NOMBRE.has(forma);
}

function finEnMinusculas(texto: string, primera: Palabra): number {
  let hasta = primera.hasta;
  for (let siguiente = palabraEn(texto, hasta); siguiente && puedeSeguirAlNombre(siguiente.texto); ) {
    hasta = siguiente.hasta;
    siguiente = palabraEn(texto, hasta);
  }
  return hasta;
}

function cierraElNombre(texto: string, posicion: number): boolean {
  if (hayFrontera(texto, posicion)) {
    return true;
  }
  const siguiente = palabraEn(texto, posicion);
  return siguiente !== null && PRONOMBRES_TRAS_EL_NOMBRE.has(siguiente.texto.toLowerCase());
}

function nombreDeOtraPersona(texto: string, palabra: Palabra, contexto: ContextoDelRol): Tramo | null {
  if (!puedeSerNombreDeOtraPersona(palabra.texto, contexto)) {
    return null;
  }
  const tramo = (hasta: number): Tramo => ({ desde: palabra.desde, hasta, sustituto: MARCA_DE_NOMBRE });
  if (CON_MAYUSCULA_INICIAL.test(palabra.texto)) {
    return tramo(finDelNombre(texto, palabra, { inequivoco: contexto.llamado, conApellidos: false }));
  }
  const hasta = finEnMinusculas(texto, palabra);
  return contexto.llamado || cierraElNombre(texto, hasta) ? tramo(hasta) : null;
}

function siguienteNombre(texto: string, desde: number): Palabra | null {
  ENTRE_NOMBRES.lastIndex = desde;
  if (!ENTRE_NOMBRES.test(texto)) {
    return null;
  }
  const palabra = palabraEn(texto, ENTRE_NOMBRES.lastIndex);
  return palabra && CON_MAYUSCULA_INICIAL.test(palabra.texto) ? palabra : null;
}

function contextoDeLaSerie(texto: string, primera: Palabra, contexto: ContextoDelRol): ContextoDelRol {
  const enSerie = CON_MAYUSCULA_INICIAL.test(primera.texto) && siguienteNombre(texto, primera.hasta) !== null;
  return enSerie ? { ...contexto, cualquierOrigen: true } : contexto;
}

function nombresTrasUnRol(texto: string, desde: number, contextoDelPapel: ContextoDelRol): Tramo[] {
  const tramos: Tramo[] = [];
  let palabra = palabraEn(texto, desde);
  const contexto = palabra ? contextoDeLaSerie(texto, palabra, contextoDelPapel) : contextoDelPapel;
  while (palabra && tramos.length < MAX_NOMBRES_TRAS_UN_ROL) {
    const nombre = nombreDeOtraPersona(texto, palabra, contexto);
    if (!nombre) {
      break;
    }
    tramos.push(nombre);
    palabra = siguienteNombre(texto, nombre.hasta);
  }
  return tramos;
}

export function quitarNombresDeOtrasPersonas(texto: string): Limpieza {
  const nombres = papelesDeOtrasPersonas(texto).flatMap(({ desde, contexto }) =>
    nombresTrasUnRol(texto, desde, contexto),
  );
  return sustituirTramos(texto, nombres);
}
