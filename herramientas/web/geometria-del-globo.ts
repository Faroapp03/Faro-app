export type Punto = readonly [number, number];
export type Anillo = readonly Punto[];

export class GeometriaInvalida extends Error {
  override name = 'GeometriaInvalida';
}

const LONGITUD_MAXIMA_GRADOS = 180;
const LATITUD_MAXIMA_GRADOS = 90;
const POSICIONES_MINIMAS_DEL_ANILLO = 4;
const PUNTOS_MINIMOS = 3;

export const ESCALA = 100;

export function redondearAEscala(grados: number): number {
  return Math.round(grados * ESCALA) / ESCALA;
}

function coordenada(valor: unknown, limite: number): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || Math.abs(valor) > limite) {
    throw new GeometriaInvalida(`coordenada fuera de rango: ${String(valor)}`);
  }
  return valor;
}

function anilloDeGeojson(valor: unknown): Anillo {
  if (!Array.isArray(valor) || valor.length < POSICIONES_MINIMAS_DEL_ANILLO) {
    throw new GeometriaInvalida(`un anillo necesita ${POSICIONES_MINIMAS_DEL_ANILLO} posiciones o más`);
  }
  const puntos = valor.map((posicion: unknown): Punto => {
    if (!Array.isArray(posicion)) {
      throw new GeometriaInvalida('una posición no es una lista');
    }
    return [coordenada(posicion[0], LONGITUD_MAXIMA_GRADOS), coordenada(posicion[1], LATITUD_MAXIMA_GRADOS)];
  });
  const [primero, ultimo] = [puntos[0], puntos.at(-1)];
  if (!primero || !ultimo || primero[0] !== ultimo[0] || primero[1] !== ultimo[1]) {
    throw new GeometriaInvalida('un anillo de GeoJSON termina en su primer punto (RFC 7946, 3.1.6)');
  }
  return puntos.slice(0, -1);
}

function anillosDePoligono(valor: unknown): Anillo[] {
  if (!Array.isArray(valor)) {
    throw new GeometriaInvalida('un polígono no es una lista de anillos');
  }
  return valor.map(anilloDeGeojson);
}

function clave([longitud, latitud]: Punto): string {
  return `${longitud},${latitud}`;
}

function claveDeSegmento(origen: Punto, destino: Punto): string {
  const [a, b] = [clave(origen), clave(destino)];
  return a < b ? `${a};${b}` : `${b};${a}`;
}

function segmentosDelBorde(anillos: readonly Anillo[]): [Punto, Punto][] {
  const veces = new Map<string, number>();
  const segmentos: [Punto, Punto][] = anillos.flatMap((anillo) =>
    anillo.map((punto, i): [Punto, Punto] => [punto, anillo[(i + 1) % anillo.length] ?? punto]),
  );
  for (const [origen, destino] of segmentos) {
    const llave = claveDeSegmento(origen, destino);
    veces.set(llave, (veces.get(llave) ?? 0) + 1);
  }
  return segmentos.filter(([origen, destino]) => veces.get(claveDeSegmento(origen, destino)) === 1);
}

function seguirAnillo(desde: Map<string, Punto>, inicio: Punto): Anillo {
  const anillo: Punto[] = [];
  const limite = desde.size;
  const claveDelInicio = clave(inicio);
  let punto: Punto | undefined = inicio;
  for (let paso = 0; punto && paso < limite; paso += 1) {
    const clavePunto = clave(punto);
    const siguiente = desde.get(clavePunto);
    if (!siguiente) {
      throw new GeometriaInvalida(`el contorno queda abierto en ${clavePunto}`);
    }
    desde.delete(clavePunto);
    anillo.push(punto);
    punto = clave(siguiente) === claveDelInicio ? undefined : siguiente;
  }
  if (punto) {
    throw new GeometriaInvalida(`el contorno no vuelve a su inicio, ${claveDelInicio}`);
  }
  return anillo;
}

function encadenar(segmentos: readonly [Punto, Punto][]): Anillo[] {
  const desde = new Map(segmentos.map(([origen, destino]) => [clave(origen), destino]));
  if (desde.size !== segmentos.length) {
    throw new GeometriaInvalida('dos segmentos del contorno salen del mismo punto');
  }
  const anillos: Anillo[] = [];
  for (const [inicio] of segmentos) {
    if (desde.has(clave(inicio))) {
      anillos.push(seguirAnillo(desde, inicio));
    }
  }
  return anillos;
}

function distanciaALaRecta(punto: Punto, origen: Punto, destino: Punto): number {
  const [dx, dy] = [destino[0] - origen[0], destino[1] - origen[1]];
  const largo = Math.hypot(dx, dy);
  if (largo === 0) {
    return Math.hypot(punto[0] - origen[0], punto[1] - origen[1]);
  }
  return Math.abs(dy * (punto[0] - origen[0]) - dx * (punto[1] - origen[1])) / largo;
}

function masAlejado(anillo: Anillo, desde: number, hasta: number): { indice: number; distancia: number } {
  let mejor = { indice: -1, distancia: 0 };
  const [origen, destino] = [anillo[desde], anillo[hasta % anillo.length]];
  if (!origen || !destino) {
    return mejor;
  }
  for (let i = desde + 1; i < hasta; i += 1) {
    const distancia = distanciaALaRecta(anillo[i] ?? origen, origen, destino);
    if (distancia > mejor.distancia) {
      mejor = { indice: i, distancia };
    }
  }
  return mejor;
}

export function anillosDeGeometria(geometria: unknown): Anillo[] {
  if (typeof geometria !== 'object' || geometria === null) {
    throw new GeometriaInvalida('la geometría no es un objeto');
  }
  const { type: tipo, coordinates: coordenadas } = geometria as { type?: unknown; coordinates?: unknown };
  if (tipo === 'Polygon') {
    return anillosDePoligono(coordenadas);
  }
  if (tipo === 'MultiPolygon') {
    if (!Array.isArray(coordenadas)) {
      throw new GeometriaInvalida('un MultiPolygon necesita una lista de polígonos');
    }
    return coordenadas.flatMap(anillosDePoligono);
  }
  throw new GeometriaInvalida(`geometría «${String(tipo)}»: se esperaba Polygon o MultiPolygon`);
}

export function contornoDeLaUnion(anillos: readonly Anillo[]): Anillo[] {
  return encadenar(segmentosDelBorde(anillos));
}

export function simplificar(anillo: Anillo, tolerancia: number): Anillo {
  if (anillo.length <= PUNTOS_MINIMOS) {
    return anillo;
  }
  const conservar = new Set([0]);
  const pendientes: [number, number][] = [[0, anillo.length]];
  for (let tramo = pendientes.pop(); tramo; tramo = pendientes.pop()) {
    const [desde, hasta] = tramo;
    const { indice, distancia } = masAlejado(anillo, desde, hasta);
    if (indice < 0 || distancia <= tolerancia) {
      continue;
    }
    conservar.add(indice);
    pendientes.push([desde, indice], [indice, hasta]);
  }
  const simplificado = anillo.filter((_, i) => conservar.has(i));
  return simplificado.length >= PUNTOS_MINIMOS ? simplificado : anillo;
}

export function codificar(anillo: Anillo, escala: number): number[] | null {
  const enteros: [number, number][] = [];
  for (const [longitud, latitud] of anillo) {
    const punto: [number, number] = [Math.round(longitud * escala), Math.round(latitud * escala)];
    const anterior = enteros.at(-1);
    if (!anterior || anterior[0] !== punto[0] || anterior[1] !== punto[1]) {
      enteros.push(punto);
    }
  }
  const [primero, ultimo] = [enteros[0], enteros.at(-1)];
  if (primero && ultimo && enteros.length > 1 && primero[0] === ultimo[0] && primero[1] === ultimo[1]) {
    enteros.pop();
  }
  if (enteros.length < PUNTOS_MINIMOS) {
    return null;
  }
  return enteros.flatMap(([longitud, latitud], i) => {
    const [longitudAnterior, latitudAnterior] = enteros[i - 1] ?? [0, 0];
    return [longitud - longitudAnterior, latitud - latitudAnterior];
  });
}

export function centroDeLaCaja(anillos: readonly Anillo[]): Punto {
  const puntos = anillos.flat();
  const longitudes = puntos.map(([longitud]) => longitud);
  const latitudes = puntos.map(([, latitud]) => latitud);
  const medio = (valores: readonly number[]) => {
    let menor = Number.POSITIVE_INFINITY;
    let mayor = Number.NEGATIVE_INFINITY;
    for (const valor of valores) {
      menor = Math.min(menor, valor);
      mayor = Math.max(mayor, valor);
    }
    return redondearAEscala((menor + mayor) / 2);
  };
  return [medio(longitudes), medio(latitudes)];
}
