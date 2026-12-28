import './aislar.ts';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { afterEach, type TestContext, test } from 'node:test';
import { cargarDiccionario } from '../../web/idiomas/cargar.js';
import {
  ErrorFaro,
  esCancelacion,
  esMotorQueNoCoincide,
  motivoDelFallo,
  sePuedeReintentar,
} from '../../web/scripts/recorrido/api/errores.js';
import { esTraducible, fijarIdioma, resolver, traducible } from '../../web/scripts/textos.js';
import { pagina } from './dom.ts';

const MOTOR_REAL = new URL('../../web/scripts/recorrido/motor.js', import.meta.url).href;
registerHooks({
  resolve(spec, contexto, siguiente) {
    const padre = contexto.parentURL ?? '';
    if (spec === './motor.js' && /\/web\/scripts\/recorrido\/(?:ocupacion-local|espera-del-motor)\.js$/.test(padre)) {
      return { url: MOTOR_REAL, shortCircuit: true };
    }
    return siguiente(spec, contexto);
  },
});

const MS_POR_SEGUNDO = 1000;
const MS_POR_MINUTO = 60_000;
const PLAZO_DEL_WORKER_MS = 120_000;
const ESPERA_DEL_ALMACEN_MS = 15_000;
const LIMITE_TOTAL_MS = 900_000;
const LATIDO_MS = 5000;
const PLAZO_SIN_AVANCE_MS = 30_000;
const DESCARGA_A_200_KBPS_MS = 1_000_000;
const FALLO_LENTO_MS = 110_000;
const DEJA_DE_CONTESTAR_MS = 780_000;
const LIMITE_DE_LA_COPIA_MS = 1_800_000;
const DESCARGA_QUE_NO_CUADRA_MS = 110_000;
const SEGUNDA_PETICION_MS = 70_000;
const SALIDA_DEL_PASO_MS = 10_000;
const PLAZO_DEL_RECORRIDO_MS = 60_000;
const FALLOS_DEL_MOTOR = 2;
const REINTENTOS_SEGUIDOS = 3;
const HORIZONTE_MS = 3_000_000;
const PASO_MS = MS_POR_SEGUNDO;
const MS_ENTRE_INTENTOS = 3000;
const CORRECTO = 200;

const PREGUNTA = {
  lectura: { sinComprension: false },
  paso: {
    tipo: 'pregunta',
    pregunta: { id: 'tarea:5131-1', tipo: 'tarea', texto: '¿Sirves comidas?', opciones: [{ id: 'si', texto: 'Sí' }] },
    numero: 1,
    maximo: 14,
  },
};

type ComoContesta = 'responde' | 'nada' | 'almacen-sin-respuesta' | 'lento';

class WorkerDePrueba {
  static creados: WorkerDePrueba[] = [];
  static contesta: ComoContesta = 'responde';
  static fallosRapidos = 0;
  propio: ComoContesta | null = null;
  oyentes: ((evento: { data: unknown }) => void)[] = [];
  peticiones = 0;
  terminado = false;
  constructor() {
    WorkerDePrueba.creados.push(this);
  }
  addEventListener(tipo: string, oyente: (evento: { data: unknown }) => void) {
    if (tipo === 'message') {
      this.oyentes.push(oyente);
    }
  }
  postMessage({ id }: { id: number }) {
    this.peticiones += 1;
    const contestar = (data: unknown) => {
      for (const oyente of this.oyentes) {
        oyente({ data });
      }
    };
    const contesta = this.propio ?? WorkerDePrueba.contesta;
    if (WorkerDePrueba.fallosRapidos > 0) {
      WorkerDePrueba.fallosRapidos -= 1;
      queueMicrotask(() => contestar({ id, fallo: true }));
    } else if (contesta === 'lento') {
      setTimeout(() => contestar({ id, fallo: true }), FALLO_LENTO_MS);
    } else if (contesta === 'responde') {
      queueMicrotask(() =>
        contestar({
          id,
          status: CORRECTO,
          headers: [['content-type', 'application/json']],
          body: JSON.stringify(PREGUNTA),
        }),
      );
    } else if (contesta === 'almacen-sin-respuesta') {
      setTimeout(() => contestar({ id, fallo: true, sinClave: true }), ESPERA_DEL_ALMACEN_MS);
    }
  }
  terminate() {
    this.terminado = true;
  }
}

const peticiones = () => WorkerDePrueba.creados.reduce((suma, worker) => suma + worker.peticiones, 0);
const vivos = () => WorkerDePrueba.creados.filter((worker) => !worker.terminado).length;

const servicio: { completa: boolean; incompletaTras: number | null; bajando: boolean } = {
  completa: true,
  incompletaTras: null,
  bajando: false,
};
const contenedor = new EventTarget();
const avisar = (data: unknown) => contenedor.dispatchEvent(new MessageEvent('message', { data }));
const latido = () => avisar({ type: 'PROGRESO_DEL_PAQUETE', version: 'p1' });
const copiaCompleta = () => avisar({ type: 'ESTADO_DEL_PAQUETE', version: 'p1', completo: true });
const registro = {
  active: {
    postMessage: () =>
      queueMicrotask(() => {
        if (servicio.incompletaTras !== null) {
          if (!servicio.bajando) {
            servicio.bajando = true;
            setTimeout(() => {
              servicio.bajando = false;
              avisar({ type: 'ESTADO_DEL_PAQUETE', version: 'p1', completo: false });
            }, servicio.incompletaTras);
          }
        } else if (servicio.completa) {
          copiaCompleta();
        }
      }),
  },
};
Object.assign(contenedor, {
  ready: Promise.resolve(registro),
  getRegistration: async () => registro,
  startMessages() {},
});
for (const [nombre, valor] of Object.entries({
  navigator: { serviceWorker: contenedor, onLine: true },
  Worker: WorkerDePrueba,
  location: { href: 'https://faro.example/recorrido.html' },
})) {
  Object.defineProperty(globalThis, nombre, { configurable: true, writable: true, value: valor });
}
Object.defineProperty(pagina, 'baseURI', { configurable: true, value: 'https://faro.example/recorrido.html' });
await cargarDiccionario('es');
const { pedirPasoLocal } = await import('../../web/scripts/recorrido/ocupacion-local.js');
const { MotorBloqueado, pedirAlMotorLocal } = await import('../../web/scripts/motor-local/cliente.js');

afterEach(() => {
  servicio.completa = true;
  servicio.incompletaTras = null;
  servicio.bajando = false;
  WorkerDePrueba.fallosRapidos = 0;
  copiaCompleta();
});

function seguir<T>(promesa: Promise<T>, reloj: { ms: number }) {
  const estado: { como: 'pendiente' | 'cumplida' | 'rechazada'; valor?: T; motivo?: unknown; alAcabarMs?: number } = {
    como: 'pendiente',
  };
  promesa.then(
    (valor) => Object.assign(estado, { como: 'cumplida', valor, alAcabarMs: reloj.ms }),
    (motivo: unknown) => Object.assign(estado, { como: 'rechazada', motivo, alAcabarMs: reloj.ms }),
  );
  return estado;
}

const vuelta = () => new Promise((listo) => setImmediate(listo));

async function correr(
  t: TestContext,
  estado: { como: string },
  reloj: { ms: number },
  { hasta, cadaSegundo = () => {} }: { hasta: number; cadaSegundo?: () => void },
) {
  await vuelta();
  while (estado.como === 'pendiente' && reloj.ms < hasta) {
    reloj.ms += PASO_MS;
    t.mock.timers.tick(PASO_MS);
    cadaSegundo();
    await vuelta();
    await vuelta();
  }
}

function claveDelFallo(motivo: unknown): string {
  assert.ok(motivo instanceof ErrorFaro, `falla con un ErrorFaro: ${String(motivo)}`);
  assert.ok(esTraducible(motivo.explicacion));
  return motivo.explicacion.clave;
}

function empezar(t: TestContext, contesta: ComoContesta) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const poner = globalThis.setTimeout;
  const quitar = globalThis.clearTimeout;
  const activos = new Set<unknown>();
  const contado = (funcion: () => void, ms?: number) => {
    const id = poner(() => {
      activos.delete(id);
      funcion();
    }, ms);
    activos.add(id);
    return id;
  };
  Object.assign(globalThis, {
    setTimeout: contado,
    clearTimeout: (id: Parameters<typeof clearTimeout>[0]) => {
      activos.delete(id);
      quitar(id);
    },
  });
  t.after(() => Object.assign(globalThis, { setTimeout: poner, clearTimeout: quitar }));
  WorkerDePrueba.contesta = contesta;
  servicio.completa = true;
  return { ms: 0, pendientes: () => activos.size };
}

function copiaAMedias() {
  WorkerDePrueba.fallosRapidos = 1;
  servicio.completa = false;
}

test('cinco segundos sin bytes devuelven el control y un reintento supera el fallo de la descarga anterior', async (t) => {
  const reloj = empezar(t, 'responde');
  copiaAMedias();
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  const primerAvance = 5000;
  const siguienteAvance = 9000;
  const primerTotalRecibido = 50;
  const siguienteTotalRecibido = 60;
  const esperaSinBytes = 5000;
  await correr(t, paso, reloj, {
    hasta: MS_POR_MINUTO,
    cadaSegundo: () => {
      if (reloj.ms >= primerAvance) {
        avisar({
          type: 'PROGRESO_DEL_PAQUETE',
          version: 'p1',
          archivos: 4,
          guardados: 1,
          primerAnalisis: {
            archivos: 3,
            guardados: 1,
            bytes: 40,
            bytesTotales: 100,
            bytesRecibidos: reloj.ms >= siguienteAvance ? siguienteTotalRecibido : primerTotalRecibido,
          },
        });
      }
    },
  });
  assert.equal(paso.alAcabarMs, siguienteAvance + esperaSinBytes);
  assert.equal(claveDelFallo(paso.motivo), 'recorrido.error.sin-datos');
  assert.equal(sePuedeReintentar(paso.motivo), true);

  const reintento = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await vuelta();
  assert.equal(reintento.como, 'pendiente');
  servicio.completa = true;
  avisar({ type: 'ESTADO_DEL_PAQUETE', version: 'p1', completo: false });
  await correr(t, reintento, reloj, { hasta: reloj.ms + MS_POR_MINUTO });
  assert.equal(reintento.como, 'cumplida');
});

test('descarga muy lenta con progreso, a 200 kbps: termina bien tras 1.000 s, más que el límite total', async (t) => {
  const reloj = empezar(t, 'responde');
  copiaAMedias();
  const antes = peticiones();
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, paso, reloj, {
    hasta: DESCARGA_A_200_KBPS_MS,
    cadaSegundo: () => reloj.ms % LATIDO_MS === 0 && latido(),
  });
  assert.equal(paso.como, 'pendiente', 'mientras la descarga avisa de que sigue, se espera, aunque pase de 15 min');
  const fallidasAntes = 1 - WorkerDePrueba.fallosRapidos;
  servicio.completa = true;
  WorkerDePrueba.fallosRapidos = FALLOS_DEL_MOTOR;
  copiaCompleta();
  await correr(t, paso, reloj, { hasta: HORIZONTE_MS });
  assert.equal(paso.como, 'cumplida');
  assert.equal(paso.alAcabarMs, DESCARGA_A_200_KBPS_MS + FALLOS_DEL_MOTOR * MS_ENTRE_INTENTOS);
  assert.ok((paso.alAcabarMs ?? 0) > LIMITE_TOTAL_MS, 'las esperas de la copia no cuentan para el límite');
  assert.equal(peticiones() - antes - fallidasAntes, FALLOS_DEL_MOTOR + 1, 'dos fallos del motor y la respuesta');
  assert.ok(vivos() <= 1);
  assert.equal(reloj.pendientes(), 0, 'no queda ningún temporizador pendiente');
});

test('descarga que se para: sin avisos, termina a los 30 s, no a los 15 min', async (t) => {
  const reloj = empezar(t, 'responde');
  copiaAMedias();
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, paso, reloj, { hasta: HORIZONTE_MS });
  assert.equal(paso.como, 'rechazada');
  assert.equal(paso.alAcabarMs, MS_ENTRE_INTENTOS + PLAZO_SIN_AVANCE_MS, 'tras el reintento, 30 s sin avisos');
  assert.equal(claveDelFallo(paso.motivo), 'recorrido.error.sin-datos');
});

test('los reintentos tardíos no dan otro límite; el límite cancela la petición en curso y el Worker mudo se termina', async (t) => {
  const reloj = empezar(t, 'lento');
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, paso, reloj, {
    hasta: HORIZONTE_MS,
    cadaSegundo: () => {
      if (reloj.ms === DEJA_DE_CONTESTAR_MS) {
        WorkerDePrueba.contesta = 'nada';
      }
    },
  });
  assert.equal(paso.como, 'rechazada');
  assert.equal(
    paso.alAcabarMs,
    LIMITE_TOTAL_MS,
    'el límite cuenta desde el primer intento: los reintentos no lo alargan',
  );
  assert.equal(claveDelFallo(paso.motivo), 'recorrido.error.sin-datos');
  const worker = WorkerDePrueba.creados.at(-1);
  assert.equal(worker?.terminado, false, 'al vencer el límite, el Worker aún está en su plazo');
  await correr(t, { como: 'pendiente' }, reloj, { hasta: LIMITE_TOTAL_MS + PLAZO_DEL_WORKER_MS });
  assert.equal(worker?.terminado, true);
  assert.equal(vivos(), 0);
  assert.equal(reloj.pendientes(), 0, 'ningún temporizador pendiente');
});

test('clave que no se puede guardar a tiempo: cada intento acaba a los 15 s y el mismo Worker se recupera', async (t) => {
  const reloj = empezar(t, 'almacen-sin-respuesta');
  const antes = peticiones();
  for (let vez = 1; vez <= REINTENTOS_SEGUIDOS; vez += 1) {
    const inicio = reloj.ms;
    const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
    await correr(t, paso, reloj, { hasta: HORIZONTE_MS });
    assert.equal(paso.como, 'rechazada');
    assert.equal((paso.alAcabarMs ?? 0) - inicio, ESPERA_DEL_ALMACEN_MS);
    assert.equal(claveDelFallo(paso.motivo), 'recorrido.error.bloqueo');
    assert.equal(peticiones() - antes, vez, 'una sola petición por intento: no se repite en el acto');
    assert.equal(vivos(), 1, 'un solo Worker vivo');
    assert.equal(reloj.pendientes(), 0, 'ningún temporizador pendiente entre reintentos');
  }
  const worker = WorkerDePrueba.creados.at(-1);
  WorkerDePrueba.contesta = 'responde';
  const otra = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, otra, reloj, { hasta: reloj.ms + MS_POR_MINUTO });
  assert.equal(otra.como, 'cumplida');
  assert.equal(WorkerDePrueba.creados.at(-1), worker, 'se recupera con el mismo Worker');
  assert.equal(vivos(), 1);
  assert.equal(reloj.pendientes(), 0);
});

test('clave sin respuesta más allá del plazo del Worker: el siguiente «Volver a intentarlo» lo termina y arranca otro', async (t) => {
  const reloj = empezar(t, 'responde');
  const previo = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, previo, reloj, { hasta: reloj.ms + MS_POR_MINUTO });
  const viejo = WorkerDePrueba.creados.at(-1);
  assert.ok(viejo);
  viejo.propio = 'almacen-sin-respuesta';
  const enviadasAntes = viejo.peticiones;
  const primero = reloj.ms;
  const intentos: string[] = [];
  for (let vez = 1; vez <= 2 * REINTENTOS_SEGUIDOS * REINTENTOS_SEGUIDOS; vez += 1) {
    const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
    await correr(t, paso, reloj, { hasta: HORIZONTE_MS });
    intentos.push(paso.como);
    assert.ok(vivos() <= 1, 'nunca más de un Worker vivo');
    if (paso.como === 'cumplida') {
      break;
    }
    assert.equal(claveDelFallo(paso.motivo), 'recorrido.error.bloqueo');
  }
  assert.equal(intentos.at(-1), 'cumplida', 'se recupera');
  assert.equal(viejo.terminado, true, 'el Worker bloqueado se termina');
  assert.notEqual(WorkerDePrueba.creados.at(-1), viejo, 'responde un Worker nuevo');
  assert.equal(viejo.peticiones - enviadasAntes, intentos.length - 1, 'cada intento fallido fue al Worker bloqueado');
  assert.ok(reloj.ms - primero >= PLAZO_DEL_WORKER_MS, 'no antes de su plazo de 120 s');
  assert.ok(reloj.ms - primero < PLAZO_DEL_WORKER_MS + 2 * ESPERA_DEL_ALMACEN_MS, 'y en el primer intento después');
  assert.equal(reloj.pendientes(), 0);
});

test('Worker que no responde con los datos listos: cada intento acaba a los 120 s, con un solo Worker vivo, y se recupera', async (t) => {
  const reloj = empezar(t, 'nada');
  const antes = peticiones();
  const atascados: (WorkerDePrueba | undefined)[] = [];
  for (let vez = 1; vez <= REINTENTOS_SEGUIDOS; vez += 1) {
    const inicio = reloj.ms;
    const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
    await correr(t, paso, reloj, { hasta: HORIZONTE_MS });
    assert.equal(paso.como, 'rechazada', `el intento ${vez} termina`);
    assert.equal((paso.alAcabarMs ?? 0) - inicio, PLAZO_DEL_WORKER_MS, 'sin reintentos ciegos tras el bloqueo');
    assert.equal(claveDelFallo(paso.motivo), 'recorrido.error.bloqueo');
    assert.equal(peticiones() - antes, vez, 'un solo intento cada vez');
    atascados.push(WorkerDePrueba.creados.at(-1));
    assert.equal(atascados.at(-1)?.terminado, true, 'el Worker atascado se termina');
    assert.equal(vivos(), 0, 'no queda ningún Worker vivo');
    assert.equal(reloj.pendientes(), 0, 'ningún temporizador pendiente entre reintentos');
  }
  assert.equal(new Set(atascados).size, REINTENTOS_SEGUIDOS, 'cada reintento usa un Worker nuevo');
  WorkerDePrueba.contesta = 'responde';
  const otra = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, otra, reloj, { hasta: reloj.ms + MS_POR_MINUTO });
  assert.equal(otra.como, 'cumplida');
  assert.equal(vivos(), 1);
  assert.equal(reloj.pendientes(), 0);
});

test('una petición cancelada a los 60 s, como las del transporte, no deja vivo un Worker que no contesta', async (t) => {
  const reloj = empezar(t, 'nada');
  const plazo = new AbortController();
  setTimeout(() => plazo.abort(new DOMException('Plazo del recorrido', 'TimeoutError')), PLAZO_DEL_RECORRIDO_MS);
  const peticion = seguir(pedirAlMotorLocal('/api/grupos', { signal: plazo.signal }), reloj);
  await correr(t, peticion, reloj, { hasta: HORIZONTE_MS });
  assert.equal(peticion.como, 'rechazada');
  assert.equal(peticion.alAcabarMs, PLAZO_DEL_RECORRIDO_MS, 'quien pide deja de esperar a su plazo');
  const worker = WorkerDePrueba.creados.at(-1);
  assert.equal(worker?.terminado, false);
  await correr(t, { como: 'pendiente' }, reloj, { hasta: PLAZO_DEL_WORKER_MS });
  assert.equal(worker?.terminado, true, 'el Worker que no ha contestado se termina a los 120 s');
  assert.equal(reloj.pendientes(), 0);
});

test('goteo de bytes: la descarga que no termina corta a los 30 min de espera de la copia, y se puede reintentar', async (t) => {
  const reloj = empezar(t, 'responde');
  copiaAMedias();
  const antes = peticiones();
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, paso, reloj, { hasta: HORIZONTE_MS, cadaSegundo: () => reloj.ms % LATIDO_MS === 0 && latido() });
  const fallidasAntes = 1 - WorkerDePrueba.fallosRapidos;
  assert.equal(paso.como, 'rechazada');
  assert.equal(paso.alAcabarMs, fallidasAntes * MS_ENTRE_INTENTOS + LIMITE_DE_LA_COPIA_MS, 'la cota de la copia');
  assert.equal(claveDelFallo(paso.motivo), 'recorrido.error.sin-datos');
  assert.equal(sePuedeReintentar(paso.motivo), true, 'con «Volver a intentarlo»');
  assert.equal(peticiones() - antes, fallidasAntes, 'sin la copia, no se llega a pedir nada al motor');
});

test('una descarga que termina incompleta devuelve el control y una petición nueva se recupera', async (t) => {
  const reloj = empezar(t, 'responde');
  copiaAMedias();
  servicio.incompletaTras = DESCARGA_QUE_NO_CUADRA_MS;
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, paso, reloj, { hasta: HORIZONTE_MS, cadaSegundo: () => reloj.ms % LATIDO_MS === 0 && latido() });
  assert.equal(paso.como, 'rechazada');
  assert.ok(paso.alAcabarMs !== undefined);
  assert.ok(
    paso.alAcabarMs >= DESCARGA_QUE_NO_CUADRA_MS && paso.alAcabarMs <= DESCARGA_QUE_NO_CUADRA_MS + MS_ENTRE_INTENTOS,
  );
  assert.equal(claveDelFallo(paso.motivo), 'recorrido.error.sin-datos');
  assert.equal(sePuedeReintentar(paso.motivo), true);
  servicio.incompletaTras = null;
  servicio.completa = true;
  const reintento = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, reintento, reloj, { hasta: reloj.ms + MS_POR_MINUTO });
  assert.equal(reintento.como, 'cumplida');
});

test('dos peticiones al mismo Worker mudo, la primera cancelada a los 60 s: ninguna recibe el fallo que pide recargar', async (t) => {
  const reloj = empezar(t, 'nada');
  const plazo = new AbortController();
  setTimeout(() => plazo.abort(new DOMException('Plazo del recorrido', 'TimeoutError')), PLAZO_DEL_RECORRIDO_MS);
  const primera = seguir(pedirAlMotorLocal('/api/grupos', { signal: plazo.signal }), reloj);
  let segunda: ReturnType<typeof seguir> | null = null;
  await correr(t, { como: 'pendiente' }, reloj, {
    hasta: PLAZO_DEL_WORKER_MS + MS_POR_SEGUNDO,
    cadaSegundo: () => {
      if (reloj.ms === SEGUNDA_PETICION_MS) {
        segunda = seguir(pedirAlMotorLocal('/api/grupos', {}), reloj);
      }
    },
  });
  assert.equal(primera.como, 'rechazada');
  assert.equal(primera.alAcabarMs, PLAZO_DEL_RECORRIDO_MS);
  assert.ok(primera.motivo instanceof DOMException, 'la primera acaba con el plazo de quien pedía');
  const vista = segunda as ReturnType<typeof seguir> | null;
  assert.equal(vista?.como, 'rechazada');
  assert.equal(vista?.alAcabarMs, PLAZO_DEL_WORKER_MS, 'cae con el Worker, a los 120 s de la primera');
  assert.ok(
    vista?.motivo instanceof MotorBloqueado,
    `un arranque bloqueado, no un fallo general: ${String(vista?.motivo)}`,
  );
  assert.equal(vivos(), 0);
  assert.equal(reloj.pendientes(), 0);
});

test('al salir del paso, los reintentos se detienen en el acto, sin que Faro diga nada', async (t) => {
  const reloj = empezar(t, 'responde');
  WorkerDePrueba.fallosRapidos = Number.POSITIVE_INFINITY;
  const conversacion = new AbortController();
  const antes = peticiones();
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }, { senal: conversacion.signal }), reloj);
  await correr(t, paso, reloj, {
    hasta: HORIZONTE_MS,
    cadaSegundo: () => reloj.ms === SALIDA_DEL_PASO_MS && conversacion.abort(),
  });
  assert.equal(paso.como, 'rechazada');
  assert.equal(paso.alAcabarMs, SALIDA_DEL_PASO_MS, 'también si estaba en la pausa entre intentos');
  assert.equal(esCancelacion(paso.motivo), true, 'una cancelación: no se cuenta a la persona');
  const hechas = peticiones() - antes;
  await correr(t, { como: 'pendiente' }, reloj, { hasta: reloj.ms + MS_POR_MINUTO });
  assert.equal(peticiones() - antes, hechas, 'no hay más intentos después');
  assert.equal(reloj.pendientes(), 0);
});

test('al salir del paso mientras se espera la copia, la espera se cancela en el acto y no se pide nada más al motor', async (t) => {
  const reloj = empezar(t, 'responde');
  copiaAMedias();
  const conversacion = new AbortController();
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }, { senal: conversacion.signal }), reloj);
  await correr(t, paso, reloj, {
    hasta: HORIZONTE_MS,
    cadaSegundo: () => {
      if (reloj.ms % LATIDO_MS === 0) {
        latido();
      }
      if (reloj.ms === SALIDA_DEL_PASO_MS) {
        conversacion.abort();
      }
    },
  });
  assert.equal(paso.como, 'rechazada');
  assert.equal(paso.alAcabarMs, SALIDA_DEL_PASO_MS, 'la espera de la copia no la retiene');
  assert.equal(esCancelacion(paso.motivo), true);
  const hechas = peticiones();
  await correr(t, { como: 'pendiente' }, reloj, {
    hasta: reloj.ms + MS_POR_MINUTO,
    cadaSegundo: () => reloj.ms % LATIDO_MS === 0 && latido(),
  });
  assert.equal(peticiones(), hechas, 'ningún intento más');
  assert.equal(reloj.pendientes(), 2, 'solo el seguimiento de la copia');
  copiaCompleta();
  await vuelta();
  assert.equal(reloj.pendientes(), 0, 'y acaba con la copia');
});

test('al salir del paso con una petición dentro del Worker, solo queda su plazo de 120 s, y la petición nueva se recupera', async (t) => {
  const reloj = empezar(t, 'nada');
  const conversacion = new AbortController();
  const paso = seguir(pedirPasoLocal({ texto: 'camarero' }, { senal: conversacion.signal }), reloj);
  await correr(t, paso, reloj, {
    hasta: HORIZONTE_MS,
    cadaSegundo: () => reloj.ms === SALIDA_DEL_PASO_MS && conversacion.abort(),
  });
  assert.equal(paso.como, 'rechazada');
  assert.equal(paso.alAcabarMs, SALIDA_DEL_PASO_MS);
  assert.equal(esCancelacion(paso.motivo), true);
  assert.equal(reloj.pendientes(), 1, 'solo el plazo propio de la petición ya enviada');
  const worker = WorkerDePrueba.creados.at(-1);
  await correr(t, { como: 'pendiente' }, reloj, { hasta: PLAZO_DEL_WORKER_MS });
  assert.equal(worker?.terminado, true, 'el Worker que no contesta se termina a sus 120 s');
  assert.equal(reloj.pendientes(), 0);
  WorkerDePrueba.contesta = 'responde';
  const otra = seguir(pedirPasoLocal({ texto: 'camarero' }), reloj);
  await correr(t, otra, reloj, { hasta: reloj.ms + MS_POR_MINUTO });
  assert.equal(otra.como, 'cumplida', 'la petición nueva responde con otro Worker');
  assert.equal(vivos(), 1);
  assert.equal(reloj.pendientes(), 0);
});

const TEXTOS_APROBADOS = {
  es: {
    'recorrido.error.sin-datos':
      'Faro no ha podido preparar el análisis en este dispositivo. Puedes volver a intentarlo sin perder lo que has escrito.',
    'recorrido.error.bloqueo': 'Faro no ha podido prepararse. Vuelve a intentarlo.',
  },
  ca: {
    'recorrido.error.sin-datos':
      'Faro no ha pogut preparar l’anàlisi en aquest dispositiu. Pots tornar-ho a provar sense perdre el que has escrit.',
    'recorrido.error.bloqueo': 'Faro no ha pogut preparar-se. Torna-ho a provar.',
  },
} as const;

test('Faro dice exactamente los textos aprobados de la preparación, en castellano y en catalán', async () => {
  for (const idioma of ['es', 'ca'] as const) {
    await cargarDiccionario(idioma);
    fijarIdioma(idioma);
    for (const [clave, texto] of Object.entries(TEXTOS_APROBADOS[idioma])) {
      assert.equal(resolver(traducible(clave)), texto, `${idioma}: ${clave}`);
      assert.equal(new ErrorFaro(traducible(clave), 0, {}).message, texto, `${idioma}: lo que se muestra`);
    }
  }
  fijarIdioma('es');
});

test('el arranque bloqueado y los datos sin preparar se clasifican como fallo del motor, no de la conexión', () => {
  for (const clave of ['recorrido.error.sin-datos', 'recorrido.error.bloqueo']) {
    const fallo = new ErrorFaro(traducible(clave), 0, {});
    assert.equal(motivoDelFallo(fallo), 'otro', clave);
    assert.equal(sePuedeReintentar(fallo), true, `${clave}: se ofrece volver a intentarlo`);
    assert.equal(esMotorQueNoCoincide(fallo), false, `${clave}: no es un cambio de versión del motor`);
  }
});
