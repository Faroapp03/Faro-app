import { bolsaDeCursos } from '../../motores/cursos/src/bolsa-de-cursos.ts';
import type { Datos } from '../../src/dominio/tipos-paquete.ts';
import type { DatoFotografiado, UnidadFotografiada } from './foto-cursos.ts';

export type PaqueteDelSoc = Required<Pick<Datos, 'formacion' | 'enlaces'>>;

const FUERA_DE_LA_BOLSA: DatoFotografiado = { valor: null, origen: 'fuera-de-la-bolsa', estado: 'por-confirmar' };

function idiomaDeLaBolsa(idioma: string | null | undefined): DatoFotografiado {
  return idioma
    ? { valor: [idioma], origen: 'fuente', estado: 'fuente' }
    : { valor: [], origen: null, estado: 'por-confirmar' };
}

function nivelDeLaBolsa(nivel: number | null): DatoFotografiado {
  return nivel === null
    ? { valor: null, origen: null, estado: 'por-confirmar' }
    : { valor: nivel, origen: 'especialidad-sepe', estado: 'fuente' };
}

export function fotoDelSoc(paquete: PaqueteDelSoc): UnidadFotografiada[] {
  const { formacion } = paquete;
  const bolsa = new Map(
    bolsaDeCursos(paquete as Datos, formacion.fecha_cursos)
      .filter((curso) => curso.fuente === 'soc')
      .map((curso) => [curso.id, curso]),
  );
  return formacion.cursos.map((curso) => {
    const clave = `soc:${curso.id}`;
    const enLaBolsa = bolsa.get(clave);
    return {
      clave,
      fuente: 'soc',
      titulo: curso.nombre,
      datos: enLaBolsa
        ? { idioma: idiomaDeLaBolsa(enLaBolsa.idioma), nivel: nivelDeLaBolsa(enLaBolsa.nivel) }
        : { idioma: FUERA_DE_LA_BOLSA, nivel: FUERA_DE_LA_BOLSA },
    };
  });
}
