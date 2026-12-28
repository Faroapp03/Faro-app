import { ESTADO_HTTP } from '../comun/estados-http.ts';

export function cabecerasDeDesafio(estado: number, desafio = 'Bearer'): { readonly 'www-authenticate'?: string } {
  return estado === ESTADO_HTTP.noAutenticado ? { 'www-authenticate': desafio } : {};
}
