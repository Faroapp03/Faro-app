import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { IDIOMA_POR_DEFECTO, type Idioma } from '../../comun/idioma.ts';
import { esGrupoValido, hijosParaExplorar, tituloIsco } from '../../dominio/grupos.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';
import { type ContextoApi, responder, responderUnProblema } from '../contexto-api.ts';
import { fichaGrupoTraducida, tituloIscoTraducido } from '../datos-traducidos.ts';
import { fichaGrupo } from '../fichas.ts';
import { idiomaDeLaConsulta, problema, SolicitudInvalida } from '../http.ts';

const PADRE = /^\d{0,3}$/;
const GRUPO_DESCONOCIDO = problema(
  ESTADO_HTTP.noEncontrado,
  'grupo_desconocido',
  'No hay ningún grupo de la CIUO-08 con ese código.',
  {
    error: 'grupo desconocido',
  },
);

function grupoConTitulo<Grupo extends { isco08: string }>(datos: Datos, grupo: Grupo, idioma: Idioma) {
  if (idioma === IDIOMA_POR_DEFECTO) {
    return grupo;
  }
  return { ...grupo, titulo_ca: tituloIscoTraducido(datos, grupo.isco08, idioma) };
}

export async function hijos(contexto: ContextoApi, peticion: Request, url: URL): Promise<Response> {
  const { datos } = contexto;
  const padre = url.searchParams.get('padre') ?? '';
  if (!PADRE.test(padre)) {
    throw new SolicitudInvalida('el grupo padre tiene de 0 a 3 cifras');
  }
  const idioma = idiomaDeLaConsulta(url);
  const encontrados = hijosParaExplorar(datos, padre);
  if (!encontrados) {
    return responderUnProblema(contexto, peticion, GRUPO_DESCONOCIDO);
  }
  const delPadre = padre ? grupoConTitulo(datos, { isco08: padre, titulo: tituloIsco(datos, padre) }, idioma) : null;
  const hijosDelPadre = encontrados.map((hijo) => grupoConTitulo(datos, hijo, idioma));
  return responder(contexto, peticion, ESTADO_HTTP.correcto, { padre: delPadre, hijos: hijosDelPadre });
}

export async function grupo(contexto: ContextoApi, peticion: Request, url: URL, [isco]: string[]): Promise<Response> {
  const codigo = isco ?? '';
  const idioma = idiomaDeLaConsulta(url);
  if (!esGrupoValido(contexto.datos, codigo)) {
    return responderUnProblema(contexto, peticion, GRUPO_DESCONOCIDO);
  }
  const ficha = fichaGrupo(contexto.datos, codigo, contexto.politica);
  const enIdioma = idioma === IDIOMA_POR_DEFECTO ? ficha : fichaGrupoTraducida(contexto.datos, ficha, idioma);
  return responder(contexto, peticion, ESTADO_HTTP.correcto, enIdioma);
}
