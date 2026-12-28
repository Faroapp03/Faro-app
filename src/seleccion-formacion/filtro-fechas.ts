import { diaActual, esCalendario } from '../catalogo-cursos/calendarios.ts';
import type { OfertaCatalogo } from '../catalogo-cursos/contrato.ts';

const LONGITUD_DIA = 10;

function diaDe(valor: string | null) {
  if (!valor) {
    return undefined;
  }
  if (/(?:Z|[+-]\d\d:\d\d)$/u.test(valor) && !valor.endsWith('-00:00')) {
    return diaActual(Date.parse(valor));
  }
  return valor.slice(0, LONGITUD_DIA);
}

export function quedaAntesDe(oferta: OfertaCatalogo, desde: string): boolean {
  const hechos = [oferta.hechos.calendario_formacion, oferta.hechos.calendario_aula];
  if (hechos.some((hecho) => hecho?.motivo === 'declaraciones_contradictorias')) {
    return false;
  }
  return hechos.some((hecho) => {
    if (hecho?.motivo !== 'conocido' || !esCalendario(hecho.valor)) {
      return false;
    }
    const calendario = hecho.valor;
    if (calendario.tipo === 'sesiones') {
      return calendario.sesiones.some((sesion) => (diaDe(sesion.inicio) ?? desde) < desde);
    }
    return (diaDe(calendario.fin) ?? desde) < desde;
  });
}
