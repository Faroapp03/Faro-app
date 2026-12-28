import { esCargaDePagina, type PeticionLeida } from './navegacion.ts';

export const PAGINA_NO_EXISTE = '/no-existe.html';

export function seSirveLaPaginaNoExiste(peticion: PeticionLeida, ruta: string, existe: boolean): boolean {
  return esCargaDePagina(peticion) && (!existe || ruta === PAGINA_NO_EXISTE);
}
