import { catalogoDeCursos as catalogoReal } from '../../motores/cursos/src/index.ts';

export * from '../../motores/cursos/src/index.ts';

const VUELTA_MS = 1000;
const CODIGO_DE_SALIDA = 3;

function calcular(ms: number): number {
  const fin = performance.now() + ms;
  let vueltas = 0;
  while (performance.now() < fin) {
    vueltas += 1;
  }
  return vueltas;
}

export function catalogoDeCursos(...argumentos: Parameters<typeof catalogoReal>): ReturnType<typeof catalogoReal> {
  const texto = argumentos[1].filtros?.texto ?? '';
  const ms = /^calcula-(\d+)$/u.exec(texto)?.[1];
  if (ms !== undefined) {
    calcular(Number(ms));
  } else if (texto === 'bucle') {
    for (;;) {
      calcular(VUELTA_MS);
    }
  } else if (texto === 'lanza') {
    throw new Error('fallo de prueba dentro del trabajador');
  } else if (texto === 'muere') {
    process.exit(CODIGO_DE_SALIDA);
  }
  return catalogoReal(...argumentos);
}
