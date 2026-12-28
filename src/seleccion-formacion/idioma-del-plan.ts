import type { EntregaCatalogo, OfertaCatalogo } from '../catalogo-cursos/contrato.ts';
import { orientadorDelCatalogo } from '../catalogo-cursos/idioma-cibernarium.ts';
import { type IdiomaConOrigen, idiomaConOrigen } from '../catalogo-cursos/proyeccion-listado.ts';

const ORIENTACIONES_DE_FARO: ReadonlySet<IdiomaConOrigen['origen']> = new Set(['faro', 'historial-cibernarium']);

export type IdiomaDeOferta = (oferta: OfertaCatalogo) => IdiomaConOrigen;

export function idiomasDeLaEntrega(catalogo: EntregaCatalogo): IdiomaDeOferta {
  const orientar = orientadorDelCatalogo(catalogo);
  const decididos = new Map<OfertaCatalogo, IdiomaConOrigen>();
  return (oferta) => {
    const anterior = decididos.get(oferta);
    if (anterior) {
      return anterior;
    }
    const idioma = idiomaConOrigen(oferta, orientar);
    decididos.set(oferta, idioma);
    return idioma;
  };
}

function idiomaDesconocido(idioma: IdiomaConOrigen): boolean {
  return idioma.origen === null;
}

export function idiomaPorConfirmar(idioma: IdiomaConOrigen): boolean {
  return idiomaDesconocido(idioma) || ORIENTACIONES_DE_FARO.has(idioma.origen);
}

export function idiomaAceptado(idioma: IdiomaConOrigen, preferencias: readonly string[]): boolean {
  return idiomaDesconocido(idioma) || idioma.idiomas.some((codigo) => preferencias.includes(codigo));
}
