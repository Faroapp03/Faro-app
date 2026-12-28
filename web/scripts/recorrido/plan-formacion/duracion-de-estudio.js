const MINUTOS_POR_HORA = 60;

/**
 * @param {number} minutos
 */
export function duracionDeEstudio(minutos) {
  const total = Math.round(minutos);
  const horas = Math.floor(total / MINUTOS_POR_HORA);
  const resto = total % MINUTOS_POR_HORA;
  return [horas ? `${horas} h` : '', resto ? `${resto} min` : ''].filter(Boolean).join(' ') || '0 min';
}
