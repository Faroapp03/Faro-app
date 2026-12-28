import { HERRAMIENTAS } from '../../api/mcp/definiciones.ts';
import { RUTA_DE_AVISOS } from '../cabeceras-web.ts';

const rutas = new Map<string, ReadonlySet<string>>([
  ['/api/socios/v1/invitacion/consultar', new Set(['POST'])],
  ['/api/socios/v1/invitacion/activar', new Set(['POST'])],
  ['/api/socios/v1/token', new Set(['POST'])],
  ['/api/socios/v1/revocar', new Set(['POST'])],
  ['/api/socios/v1/introspeccion', new Set(['POST'])],
  ['/.well-known/oauth-authorization-server/api/socios/v1', new Set(['GET'])],
  ['/mantenimiento/inicio', new Set(['POST'])],
  ['/mantenimiento/reserva', new Set(['POST'])],
  ['/mantenimiento/resultado', new Set(['POST'])],
  ['/mantenimiento/activacion', new Set(['POST'])],
  ['/mantenimiento/construccion', new Set(['GET'])],
  ['/mcp', new Set(['POST', 'OPTIONS'])],
  ['/a2a', new Set(['POST', 'OPTIONS'])],
  ['/.well-known/agent-card.json', new Set(['GET', 'HEAD'])],
  ['/llms.txt', new Set(['GET', 'HEAD'])],
  ...HERRAMIENTAS.map((herramienta): [string, ReadonlySet<string>] => [
    `/api/socios/v1/consultas/${herramienta.name}`,
    new Set(['GET']),
  ]),
]);

export function esCanalDeMaquina(peticion: Request, ruta = new URL(peticion.url).pathname): boolean {
  return rutas.get(ruta)?.has(peticion.method) ?? false;
}

export function esEnvioDeAvisos(peticion: Request): boolean {
  return peticion.method === 'POST' && new URL(peticion.url).pathname === RUTA_DE_AVISOS;
}
