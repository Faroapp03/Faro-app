import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PRUEBAS_NAVEGADOR = new Set([
  'pruebas/navegadores/acceso-web-vista.test.mjs',
  'pruebas/navegadores/bandera-catalana.test.mjs',
  'pruebas/navegadores/fechas.test.mjs',
  'pruebas/navegadores/informe-impreso.test.mjs',
  'pruebas/navegadores/inicio-movil.test.mjs',
  'pruebas/navegadores/instalacion-cuota.test.mjs',
  'pruebas/navegadores/invitacion-portal.test.mjs',
  'pruebas/navegadores/panel.test.mjs',
  'pruebas/navegadores/paso-a-privada.test.mjs',
  'pruebas/navegadores/pensamiento-tarjeta.test.mjs',
  'pruebas/navegadores/portada-cuenta.test.mjs',
  'pruebas/navegadores/portada-publica.test.mjs',
  'pruebas/navegadores/portal-preferencias.test.mjs',
  'pruebas/navegadores/presupuesto-cache.test.mjs',
  'pruebas/navegadores/recorrido-en-la-copia.test.mjs',
  'pruebas/navegadores/recorrido-fragmento.test.mjs',
  'pruebas/navegadores/textos-entrada.test.mjs',
  'pruebas/navegadores/trabajador-de-cursos.test.mjs',
]);
const PRUEBAS_MJS_UNIDAD = new Set([
  'pruebas/herramientas/navegadores-imagen.test.mjs',
  'pruebas/navegadores/descargas-js-autenticacion.test.mjs',
  'pruebas/navegadores/portal-remoto-utilidades.test.mjs',
  'pruebas/navegadores/presupuesto-cifras.test.mjs',
  'pruebas/navegadores/presupuesto-descargas.test.mjs',
  'pruebas/navegadores/presupuesto-limpieza.test.mjs',
  'pruebas/navegadores/presupuesto-plazo.test.mjs',
  'pruebas/navegadores/presupuesto-proceso.test.mjs',
  'pruebas/navegadores/presupuesto-servidor-cortes.test.mjs',
  'pruebas/navegadores/presupuesto-worker-oficial.test.mjs',
  'pruebas/navegadores/remoto-ayudas.test.mjs',
  'pruebas/navegadores/remoto-unificado.test.mjs',
]);

const ENSAYOS_CON_ORDEN: ReadonlyMap<string, string> = new Map([
  ['pruebas/navegadores/arranque-bloqueado.test.mjs', 'probar:arranque-bloqueado'],
  ['pruebas/navegadores/instalacion-con-carga.test.mjs', 'probar:instalacion-con-carga'],
]);

export function ordenDelEnsayo(raiz: string, ruta: string): string | null {
  const orden = ENSAYOS_CON_ORDEN.get(ruta);
  if (!orden) {
    return null;
  }
  let paquete: { scripts?: Record<string, unknown> };
  try {
    paquete = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')) as { scripts?: Record<string, unknown> };
  } catch {
    return null;
  }
  const comando = paquete.scripts?.[orden];
  return typeof comando === 'string' && ordenQueEjecuta(comando, ruta) ? orden : null;
}

const ARGUMENTO_DEL_ENSAYO = /^[\w.,:=@/+-]+$/u;

function ordenQueEjecuta(comando: string, ruta: string): boolean {
  const [programa, archivo, ...argumentos] = comando.trim().split(/\s+/u);
  return (
    programa === 'node' && archivo === ruta && argumentos.every((argumento) => ARGUMENTO_DEL_ENSAYO.test(argumento))
  );
}

export function tipoPruebaMjs(
  ruta: string,
  carpetasDeExtensiones: readonly string[] = [],
): 'navegador' | 'unidad' | 'ensayo' | undefined {
  if (ENSAYOS_CON_ORDEN.has(ruta)) {
    return 'ensayo';
  }
  if (PRUEBAS_NAVEGADOR.has(ruta) || carpetasDeExtensiones.some((carpeta) => ruta.startsWith(`${carpeta}/`))) {
    return 'navegador';
  }
  if (PRUEBAS_MJS_UNIDAD.has(ruta)) {
    return 'unidad';
  }
  return undefined;
}

export function pruebasMjsAusentes(raiz: string): string[] {
  return [...PRUEBAS_NAVEGADOR, ...PRUEBAS_MJS_UNIDAD, ...ENSAYOS_CON_ORDEN.keys()].filter(
    (ruta) => !statSync(join(raiz, ruta), { throwIfNoEntry: false })?.isFile(),
  );
}

const ausentes = pruebasMjsAusentes(fileURLToPath(new URL('../', import.meta.url)));
if (ausentes.length) {
  throw new Error(`Prueba mjs clasificada que no existe: ${ausentes.join(', ')}`);
}
