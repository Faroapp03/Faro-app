import { RUTA_A2A, RUTA_TARJETA } from '../api/a2a/tarjeta.ts';
import { problema, TIPO_PROBLEMA } from '../api/http.ts';
import { RUTA_MCP } from '../api/mcp/servidor-mcp.ts';
import { RUTA_SOCIOS } from '../api/socios/servidor-socios.ts';
import { ESTADO_HTTP } from '../comun/estados-http.ts';
import { ENLACE_AL_CATALOGO, RUTA_CATALOGO_DE_APIS } from './cabeceras-web.ts';

const PERFIL_DEL_CATALOGO = 'https://www.rfc-editor.org/info/rfc9727';
export const TIPO_DEL_CATALOGO = `application/linkset+json; profile="${PERFIL_DEL_CATALOGO}"`;
const RUTA_OPENAPI = '/openapi.json';
const RUTA_SALUD = '/api/salud';
const RUTA_PARA_AGENTES = '/llms.txt';
const METODOS_DEL_CATALOGO: readonly string[] = ['GET', 'HEAD'];
const CACHE_DEL_CATALOGO = 'public, max-age=3600';
interface DestinoDelEnlace {
  href: string;
  type?: string;
  title?: string;
  hreflang?: readonly string[];
}

interface ContextoDelEnlace {
  anchor: string;
  [relacion: string]: string | readonly DestinoDelEnlace[];
}

export interface Catalogo {
  linkset: readonly ContextoDelEnlace[];
}

export interface AgentesPublicados {
  readonly mcp: boolean;
  readonly a2a: boolean;
  readonly socios: boolean;
}

function contextosDeLosAgentes(origen: string, agentes: AgentesPublicados): ContextoDelEnlace[] {
  const explicacion: DestinoDelEnlace = { href: `${origen}${RUTA_PARA_AGENTES}`, type: 'text/plain', hreflang: ['es'] };
  const contextos: ContextoDelEnlace[] = [];
  if (agentes.mcp) {
    contextos.push({ anchor: `${origen}${RUTA_MCP}`, 'service-doc': [explicacion] });
  }
  if (agentes.a2a) {
    contextos.push({
      anchor: `${origen}${RUTA_A2A}`,
      'service-desc': [{ href: `${origen}${RUTA_TARJETA}`, type: 'application/json' }],
      'service-doc': [explicacion],
    });
  }
  if (agentes.socios) {
    contextos.push({
      anchor: `${origen}${RUTA_SOCIOS}/`,
      'service-desc': [{ href: `${origen}${RUTA_OPENAPI}`, type: 'application/json' }],
    });
  }
  return contextos;
}

export function catalogoDeApis(origen: string, agentes: AgentesPublicados): Catalogo {
  const api = `${origen}/api/`;
  const elementos: DestinoDelEnlace[] = [
    { href: api, title: 'API REST de Faro' },
    ...(agentes.mcp ? [{ href: `${origen}${RUTA_MCP}`, title: 'Servidor MCP de Faro, de solo lectura' }] : []),
    ...(agentes.a2a ? [{ href: `${origen}${RUTA_A2A}`, title: 'Agente A2A de Faro, de solo lectura' }] : []),
    ...(agentes.socios ? [{ href: `${origen}${RUTA_SOCIOS}/`, title: 'API para socios de Faro (OAuth 2.0)' }] : []),
  ];
  return {
    linkset: [
      { anchor: `${origen}${RUTA_CATALOGO_DE_APIS}`, item: elementos },
      {
        anchor: api,
        'service-desc': [{ href: `${origen}${RUTA_OPENAPI}`, type: 'application/json' }],
        status: [{ href: `${origen}${RUTA_SALUD}`, type: 'application/json' }],
      },
      ...contextosDeLosAgentes(origen, agentes),
    ],
  };
}

export function respuestaDelCatalogo(
  metodo: string,
  origen: string,
  agentes: AgentesPublicados = { mcp: false, a2a: false, socios: false },
): Response {
  if (!METODOS_DEL_CATALOGO.includes(metodo)) {
    const admitidos = METODOS_DEL_CATALOGO.join(', ');
    const cuerpo = problema(
      ESTADO_HTTP.metodoNoAdmitido,
      'metodo_no_admitido',
      `El catálogo de las API admite ${admitidos}.`,
    );
    return new Response(JSON.stringify(cuerpo), {
      status: cuerpo.status,
      headers: { allow: admitidos, 'content-type': `${TIPO_PROBLEMA}; charset=utf-8` },
    });
  }
  const cuerpo = metodo === 'GET' ? JSON.stringify(catalogoDeApis(origen, agentes)) : null;
  return new Response(cuerpo, {
    headers: { 'content-type': TIPO_DEL_CATALOGO, 'cache-control': CACHE_DEL_CATALOGO, link: ENLACE_AL_CATALOGO },
  });
}
