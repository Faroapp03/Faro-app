import { type Lectura, type Registro, RegistroInvalido, TIPOS } from './registro.ts';

const IDENTIFICADOR = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const FUENTE_PROPIA = 'Equipo Faro';

export function esPropia(lectura: Pick<Lectura, 'enlace'>): boolean {
  return lectura.enlace === null || !lectura.enlace.startsWith('https://');
}

function enlaceAdmitido(enlace: string, delEquipo: boolean): boolean {
  if (enlace.startsWith('https://')) {
    try {
      return new URL(enlace).protocol === 'https:';
    } catch {
      return false;
    }
  }
  return /^fichas\/[a-z0-9._-]+\.pdf$/.test(enlace) || (delEquipo && /^[a-z0-9-]+\.html(?:#[a-z0-9-]+)?$/.test(enlace));
}

function enlaceNoAdmitido(lectura: Lectura): string | undefined {
  const delEquipo = lectura.fuente === FUENTE_PROPIA;
  return [lectura.enlace, lectura.enlace_ca].find(
    (enlace): enlace is string => enlace !== null && enlace !== undefined && !enlaceAdmitido(enlace, delEquipo),
  );
}

function referenciaRota(lectura: Lectura, registro: Registro): string | null {
  if (lectura.enlace === null && lectura.fuente !== FUENTE_PROPIA) {
    return `${lectura.id}: falta el enlace de la lectura`;
  }
  if (lectura.tema !== undefined && !Object.hasOwn(registro.temas, lectura.tema)) {
    return `${lectura.id}: el tema «${lectura.tema}» no está en «temas»`;
  }
  return null;
}

function segmentoIncompleto(registro: Registro): string | null {
  for (const { tipo, segmento } of TIPOS) {
    const falta = [`biblioteca.tipo.${tipo}`, `biblioteca.tipos.${tipo}`].find(
      (clave) => !Object.hasOwn(registro.textos, clave),
    );
    if (falta !== undefined) {
      return `falta el texto «${falta}»`;
    }
    if (!registro.lecturas.some((lectura) => lectura.tipo === tipo)) {
      return `el segmento «${segmento}» no tiene lecturas`;
    }
  }
  return null;
}

export function comprobarReferencias(registro: Registro): void {
  const rechazo = (que: string): RegistroInvalido => new RegistroInvalido(`datos/lecturas.json: ${que}`);
  const ids = registro.lecturas.map(({ id }) => id);
  const repetido = ids.find((id, posicion) => ids.indexOf(id) !== posicion);
  if (repetido !== undefined) {
    throw rechazo(`el id «${repetido}» está repetido`);
  }
  for (const lectura of registro.lecturas) {
    const enlace = enlaceNoAdmitido(lectura);
    if (enlace !== undefined) {
      throw rechazo(`${lectura.id}: enlace no admitido «${enlace}»`);
    }
    const rota = referenciaRota(lectura, registro);
    if (rota !== null) {
      throw rechazo(rota);
    }
  }
  const segmento = segmentoIncompleto(registro);
  if (segmento !== null) {
    throw rechazo(segmento);
  }
  const identificadores = [...Object.keys(registro.temas), ...registro.lecturas.flatMap(({ id, tema }) => [id, tema])];
  const mal = identificadores.find((valor) => valor !== undefined && !IDENTIFICADOR.test(valor));
  if (mal !== undefined) {
    throw rechazo(`«${mal}» no es un identificador (letras minúsculas, cifras y guiones)`);
  }
}
