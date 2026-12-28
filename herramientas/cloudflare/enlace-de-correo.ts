const NOMBRE_DEL_ENLACE = 'AVISOS_CORREO';

function soloElNombre(valor: unknown): boolean {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return false;
  }
  const entradas = Object.entries(valor);
  return entradas.length === 1 && entradas[0]?.[0] === 'name' && entradas[0]?.[1] === NOMBRE_DEL_ENLACE;
}

export function enlaceDeCorreoAdmitido(enlaces: unknown): boolean {
  return enlaces === undefined || (Array.isArray(enlaces) && enlaces.length === 1 && soloElNombre(enlaces[0]));
}
