import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { type TestContext, test } from 'node:test';
import type { ErrorFaro } from '../../web/scripts/recorrido/api/errores.js';

registerHooks({
  resolve(spec, contexto, siguiente) {
    if (contexto.parentURL?.endsWith('/recorrido/reparar.js') && ['./conversacion.js', './pagina.js'].includes(spec)) {
      return { url: new URL('./conversacion-doble.ts', import.meta.url).href, shortCircuit: true };
    }
    return siguiente(spec, contexto);
  },
});
const { ERROR_REPARAR_SIN_COMPLETAR, repararLaCopia } = await import('../../web/scripts/recorrido/reparar.js');

const IDLE_MS = 30_000;
const EXTENDIDO_MS = 30_000;
const ARCHIVOS = 9;
const ARCHIVO_MS = 20_000;
const AVISO_DEL_SERVICIO_MS = 5000;
const SEGUNDO = 1000;
const HASTA_MS = 600_000;
const vuelta = () => new Promise((listo) => setImmediate(listo));

function estadoInicial() {
  return {
    ahora: 0,
    ultimoEvento: 0,
    enMarcha: false,
    guardados: 0,
    bajado: 0,
    detenciones: 0,
    arranques: 0,
    ids: [] as unknown[],
    averiado: false,
  };
}
type EstadoDelServicio = ReturnType<typeof estadoInicial>;
type Avisar = (data: unknown) => void;

function alRecibirUnaPeticion(estado: EstadoDelServicio, avisar: Avisar, { type, id }: { type: string; id: unknown }) {
  assert.equal(type, 'REPARAR_COPIA');
  estado.ids.push(id);
  if (estado.averiado) {
    return;
  }
  estado.ultimoEvento = estado.ahora;
  if (!estado.enMarcha) {
    estado.enMarcha = true;
    estado.arranques += 1;
    avisar({ type: 'PROGRESO_DE_LA_REPARACION', id });
  }
}

function seguirReparando(estado: EstadoDelServicio, avisar: Avisar) {
  if (estado.ahora - estado.ultimoEvento > IDLE_MS + EXTENDIDO_MS) {
    estado.enMarcha = false;
    estado.bajado = 0;
    estado.detenciones += 1;
    return;
  }
  estado.bajado += SEGUNDO;
  const id = estado.ids.at(-1);
  if (estado.bajado >= ARCHIVO_MS) {
    estado.bajado = 0;
    estado.guardados += 1;
    avisar({ type: 'PROGRESO_DE_LA_REPARACION', id });
  } else if (estado.bajado % AVISO_DEL_SERVICIO_MS === 0) {
    avisar({ type: 'PROGRESO_DE_LA_REPARACION', id });
  }
  if (estado.guardados === ARCHIVOS) {
    estado.enMarcha = false;
    avisar({ type: 'COPIA_REPARADA', id, ok: true });
  }
}

function pagina(contenedor: unknown) {
  const pasos: string[] = [];
  const entorno = {
    contenedor,
    raiz: { dataset: {} as Record<string, string> },
    recargar: () => pasos.push('recargar'),
    conversacion: {
      reparando: () => pasos.push('reparando'),
      reparado: () => pasos.push('reparado'),
      fallo: (error: ErrorFaro) => pasos.push(`fallo ${(error.explicacion as { clave: string }).clave}`),
    },
  };
  return { pasos, entorno: entorno as unknown as Parameters<typeof repararLaCopia>[0] };
}

function servicioComoEnFirefox(t: TestContext) {
  const oyentes = new EventTarget();
  const estado = estadoInicial();
  const avisar: Avisar = (data) => oyentes.dispatchEvent(new MessageEvent('message', { data }));
  const contenedor = {
    controller: {
      postMessage: (mensaje: { type: string; id: unknown }) => alRecibirUnaPeticion(estado, avisar, mensaje),
    },
    addEventListener: (tipo: string, oyente: EventListener) => oyentes.addEventListener(tipo, oyente),
    removeEventListener: (tipo: string, oyente: EventListener) => oyentes.removeEventListener(tipo, oyente),
  };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pasar = async () => {
    estado.ahora += SEGUNDO;
    t.mock.timers.tick(SEGUNDO);
    if (estado.enMarcha) {
      seguirReparando(estado, avisar);
    }
    await vuelta();
  };
  return { estado, pasar, ...pagina(contenedor) };
}

test('una reparación de 3 min por 3G termina bien: la página mantiene vivo al service worker', async (t) => {
  const sw = servicioComoEnFirefox(t);
  let acabada = false;
  void repararLaCopia(sw.entorno).then(() => {
    acabada = true;
  });
  await vuelta();
  while (!acabada && sw.estado.ahora < HASTA_MS) {
    await sw.pasar();
  }
  assert.deepEqual(sw.pasos, ['reparando', 'reparado', 'recargar'], `a los ${sw.estado.ahora} ms`);
  assert.equal(sw.estado.detenciones, 0, 'el navegador no lo detiene');
  assert.equal(sw.estado.arranques, 1, 'un solo intento');
  assert.equal(new Set(sw.estado.ids).size, 1, 'el latido repite la petición con el mismo número');
  assert.ok(sw.estado.ids.length > 1, 'la página repite la petición mientras espera');
});

test('si el navegador lo detiene a mitad, la siguiente petición lo pone en marcha y sigue donde lo dejó', async (t) => {
  const sw = servicioComoEnFirefox(t);
  let acabada = false;
  void repararLaCopia(sw.entorno).then(() => {
    acabada = true;
  });
  await vuelta();
  const detenidoA = 70_000;
  while (!acabada && sw.estado.ahora < HASTA_MS) {
    await sw.pasar();
    if (sw.estado.ahora === detenidoA) {
      sw.estado.enMarcha = false;
      sw.estado.bajado = 0;
      sw.estado.detenciones += 1;
    }
  }
  assert.deepEqual(sw.pasos, ['reparando', 'reparado', 'recargar']);
  assert.equal(sw.estado.arranques, 2, 'vuelve a ponerse en marcha una vez');
  assert.equal(new Set(sw.estado.ids).size, 1);
});

test('un service worker que deja de avisar: la reparación queda sin completar tras el plazo sin avisos', async (t) => {
  const sw = servicioComoEnFirefox(t);
  let acabada = false;
  void repararLaCopia(sw.entorno).then(() => {
    acabada = true;
  });
  await vuelta();
  while (!acabada && sw.estado.ahora < HASTA_MS) {
    await sw.pasar();
    if (sw.estado.ahora === IDLE_MS) {
      sw.estado.enMarcha = false;
      sw.estado.averiado = true;
    }
  }
  assert.deepEqual(sw.pasos, ['reparando', `fallo ${ERROR_REPARAR_SIN_COMPLETAR}`]);
  assert.ok(sw.estado.ahora < IDLE_MS + 2 * IDLE_MS + 2 * SEGUNDO, `deja de esperar a los ${sw.estado.ahora} ms`);
});
