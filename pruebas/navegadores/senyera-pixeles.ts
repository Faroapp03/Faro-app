export interface ImagenRgba {
  readonly ancho: number;
  readonly alto: number;
  readonly datos: ArrayLike<number>;
}

export interface AnalisisSenyera {
  readonly valida: boolean;
  readonly franjas: string;
  readonly motivo: string;
}

type Clase = 'R' | 'A' | 'T' | 'X';

const COMPONENTES = 4;
const FRANJAS_ROJAS = 4;
const MAX_FILAS_DE_MEZCLA = 2;
const ROJO_MIN_R = 150;
const ROJO_MAX_G = 70;
const AMARILLO_MIN_R = 200;
const AMARILLO_MIN_G = 150;
const CALIDO_MAX_B = 90;

function clasificar(r: number, g: number, b: number): Clase {
  if (b >= CALIDO_MAX_B || r < ROJO_MIN_R) {
    return 'X';
  }
  if (g <= ROJO_MAX_G) {
    return 'R';
  }
  if (r >= AMARILLO_MIN_R && g >= AMARILLO_MIN_G) {
    return 'A';
  }
  return 'T';
}

function columnaCentral(imagen: ImagenRgba): Clase[] {
  const x = Math.floor(imagen.ancho / 2);
  return Array.from({ length: imagen.alto }, (_, y) => {
    const i = (y * imagen.ancho + x) * COMPONENTES;
    return clasificar(Number(imagen.datos[i]), Number(imagen.datos[i + 1]), Number(imagen.datos[i + 2]));
  });
}

function tramos(clases: readonly Clase[]): { clase: Clase; filas: number }[] {
  const resultado: { clase: Clase; filas: number }[] = [];
  for (const clase of clases) {
    const ultimo = resultado.at(-1);
    if (ultimo?.clase === clase) {
      ultimo.filas += 1;
    } else {
      resultado.push({ clase, filas: 1 });
    }
  }
  return resultado;
}

function rechazo(franjas: string, motivo: string): AnalisisSenyera {
  return { valida: false, franjas, motivo };
}

export function analizarSenyera(imagen: ImagenRgba): AnalisisSenyera {
  if (imagen.datos.length !== imagen.ancho * imagen.alto * COMPONENTES || imagen.alto === 0) {
    return rechazo('', 'los datos no corresponden a una imagen RGBA del tamaño indicado');
  }
  const clases = columnaCentral(imagen);
  const primera = clases.findIndex((clase) => clase !== 'X');
  const ultima = clases.findLastIndex((clase) => clase !== 'X');
  const interior = primera < 0 ? [] : clases.slice(primera, ultima + 1);
  if (interior.includes('X')) {
    return rechazo(interior.join(''), 'dentro de la bandera hay un color que no es rojo ni amarillo');
  }
  const lista = tramos(interior);
  const mezclaLarga = lista.find(({ clase, filas }) => clase === 'T' && filas > MAX_FILAS_DE_MEZCLA);
  if (mezclaLarga) {
    return rechazo(interior.join(''), `hay ${mezclaLarga.filas} filas seguidas de mezcla: no es suavizado`);
  }
  const franjaOculta = lista.some(
    ({ clase }, i) => clase === 'T' && i > 0 && i < lista.length - 1 && lista[i - 1]?.clase === lista[i + 1]?.clase,
  );
  if (franjaOculta) {
    return rechazo(interior.join(''), 'una mezcla separa dos franjas del mismo color: hay franjas de más');
  }
  const franjas = tramos(interior.filter((clase) => clase !== 'T'))
    .map(({ clase }) => clase)
    .join('');
  const rojas = franjas.replaceAll('A', '').length;
  const nucleo = franjas.replace(/^A/, '').replace(/A$/, '');
  if (rojas !== FRANJAS_ROJAS || nucleo !== 'RARARAR') {
    return rechazo(franjas, `se ven ${rojas} franjas rojas; la senyera tiene ${FRANJAS_ROJAS} separadas por amarillo`);
  }
  return { valida: true, franjas, motivo: '' };
}
