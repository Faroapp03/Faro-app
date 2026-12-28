const MS_POR_DIA = 86_400_000;
const DIA_ISO = /^\d{4}-\d{2}-\d{2}$/u;
const LONGITUD_DIA_ISO = 10;

function instanteDelDia(fecha: string): number {
  if (!DIA_ISO.test(fecha)) {
    return Number.NaN;
  }
  const instante = Date.parse(fecha);
  if (!Number.isFinite(instante) || new Date(instante).toISOString().slice(0, LONGITUD_DIA_ISO) !== fecha) {
    return Number.NaN;
  }
  return instante;
}

export function diasEntreFechas(desde: string, hasta: string): number {
  return (instanteDelDia(hasta) - instanteDelDia(desde)) / MS_POR_DIA;
}
