import { buscarOcupaciones, type Candidata } from '../../../motores/ocupaciones/src/index.ts';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { IDIOMA_POR_DEFECTO } from '../../comun/idioma.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';
import { MAX_BUSQUEDA, MAX_RELATO } from '../../seguridad/limites.ts';
import { textoParaBuscar } from '../../seguridad/texto-para-buscar.ts';
import { type ContextoApi, responder, responderUnProblema } from '../contexto-api.ts';
import { fichaOcupacionTraducida } from '../datos-traducidos.ts';
import { conTareasTipicas, fichaOcupacion } from '../fichas.ts';
import { idiomaDeLaConsulta, problema, SolicitudInvalida } from '../http.ts';

const MAX_COINCIDENCIAS = 600;

function gruposDe(datos: Datos, candidatas: readonly Candidata[]): Record<string, string> {
  const grupos: Record<string, string> = {};
  for (const { isco08 } of candidatas) {
    for (let cifras = 1; cifras <= isco08.length; cifras += 1) {
      const codigo = isco08.slice(0, cifras);
      const titulo = datos.clasificaciones.isco08_es[codigo];
      if (titulo) {
        grupos[codigo] = titulo;
      }
    }
  }
  return grupos;
}

export async function buscar(contexto: ContextoApi, peticion: Request, url: URL): Promise<Response> {
  const texto = url.searchParams.get('q') ?? '';
  if (texto.length > MAX_RELATO) {
    throw new SolicitudInvalida('la consulta es demasiado larga');
  }
  const consulta = textoParaBuscar(texto).slice(0, MAX_BUSQUEDA);
  const todas = url.searchParams.get('todas');
  if (todas !== null && todas !== '1') {
    throw new SolicitudInvalida('todas solo admite el valor 1');
  }
  if (todas === null) {
    return responder(contexto, peticion, ESTADO_HTTP.correcto, {
      candidatas: conTareasTipicas(contexto.datos, buscarOcupaciones(contexto.datos, consulta)),
    });
  }
  const candidatas = buscarOcupaciones(contexto.datos, consulta, MAX_COINCIDENCIAS);
  return responder(contexto, peticion, ESTADO_HTTP.correcto, {
    total: candidatas.length,
    candidatas: conTareasTipicas(contexto.datos, candidatas),
    grupos: gruposDe(contexto.datos, candidatas),
  });
}

export async function ficha(contexto: ContextoApi, peticion: Request, url: URL, [esco]: string[]): Promise<Response> {
  const idioma = idiomaDeLaConsulta(url);
  const encontrada = fichaOcupacion(contexto.datos, esco ?? '');
  if (!encontrada) {
    const detalle = 'No hay ninguna ocupación de ESCO con ese código.';
    const desconocida = problema(ESTADO_HTTP.noEncontrado, 'ocupacion_desconocida', detalle, {
      error: 'ocupación desconocida',
    });
    return responderUnProblema(contexto, peticion, desconocida);
  }
  const enIdioma =
    idioma === IDIOMA_POR_DEFECTO ? encontrada : fichaOcupacionTraducida(contexto.datos, encontrada, idioma);
  return responder(contexto, peticion, ESTADO_HTTP.correcto, enIdioma);
}
