import type { Datos } from './tipos-paquete.ts';

const CIFRAS_DE3 = 3;
const CIFRAS_DE2 = 2;

export interface CifrasPorNivel<Cifras> {
  readonly de3: Readonly<Record<string, Cifras>>;
  readonly de2: Readonly<Record<string, Cifras>>;
  readonly vale: (cifras: Cifras) => boolean;
}

export interface GrupoPublicado<Cifras> {
  codigo: string;
  amplio: boolean;
  cifras: Cifras;
}

export function grupoDe2(datos: Pick<Datos, 'clasificaciones'>, codigo: string): string {
  return datos.clasificaciones.cno11[codigo.slice(0, CIFRAS_DE3)]?.padre ?? codigo.slice(0, CIFRAS_DE2);
}

function grupoPublicado<Cifras>(
  datos: Pick<Datos, 'clasificaciones'>,
  cno: string,
  cifras: CifrasPorNivel<Cifras>,
): GrupoPublicado<Cifras> | null {
  const de3 = cno.slice(0, CIFRAS_DE3);
  const cifrasDe3 = cifras.de3[de3];
  if (cifrasDe3 !== undefined && cifras.vale(cifrasDe3)) {
    return { codigo: de3, amplio: false, cifras: cifrasDe3 };
  }
  const de2 = grupoDe2(datos, cno);
  const cifrasDe2 = cifras.de2[de2];
  if (cifrasDe2 !== undefined && cifras.vale(cifrasDe2)) {
    return { codigo: de2, amplio: true, cifras: cifrasDe2 };
  }
  return null;
}

export function gruposPublicados<Cifras>(
  datos: Pick<Datos, 'clasificaciones'>,
  cnos: readonly string[],
  cifras: CifrasPorNivel<Cifras>,
): GrupoPublicado<Cifras>[] {
  const porCodigo = new Map<string, GrupoPublicado<Cifras>>();
  for (const cno of cnos) {
    const grupo = grupoPublicado(datos, cno, cifras);
    if (grupo && !porCodigo.has(grupo.codigo)) {
      porCodigo.set(grupo.codigo, grupo);
    }
  }
  const grupos = [...porCodigo.values()];
  return grupos.filter(({ codigo, amplio }) => amplio || !porCodigo.has(grupoDe2(datos, codigo)));
}
