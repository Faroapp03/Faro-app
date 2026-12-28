import { spawnSync } from 'node:child_process';
import { ahora } from './presupuesto-servidor.mjs';

export const MARGEN_DE_CIERRE_MS = 30_000;
export const CIERRE_DEL_ESCENARIO_MS = MARGEN_DE_CIERRE_MS / 2;
export const CIERRE_DEL_NAVEGADOR_MS = MARGEN_DE_CIERRE_MS - CIERRE_DEL_ESCENARIO_MS;
export const ANTICIPACION_MS = 5000;
export const SALIDA_POR_CIERRE_FORZADO = 3;

export const ESTADO = Object.freeze({
  completa: 'completa',
  fueraDePlazo: 'no completada dentro del plazo',
  enCurso: 'en curso',
  fallo: 'fallo del arnés',
});

export function estadoDe(medida) {
  if (!medida) {
    return null;
  }
  if (medida.estado) {
    return medida.estado;
  }
  return medida.error || !medida.servidor ? ESTADO.fallo : ESTADO.completa;
}

export function crearPlazoTotal(
  limiteTotalMs,
  { anticipacionMs = ANTICIPACION_MS, margenDeCierreMs = CIERRE_DEL_ESCENARIO_MS } = {},
) {
  const inicio = ahora();
  const fin = inicio + limiteTotalMs;
  const corte = fin - anticipacionMs;
  let temporizador;
  const vencimiento = new Promise((ok) => {
    temporizador = setTimeout(ok, limiteTotalMs);
  });
  return {
    limiteTotalMs,
    anticipacionMs,
    margenDeCierreMs,
    inicio,
    fin,
    vencimiento,
    para: (techoMs) => Math.max(1, Math.min(techoMs, Math.ceil(corte - ahora()))),
    agotado: () => ahora() >= corte,
    usadoMs: () => ahora() - inicio,
    detener: () => clearTimeout(temporizador),
  };
}

export async function cerrarAcotado(recursos, margenMs) {
  const inicio = ahora();
  const cerrados = new Set();
  const errores = [];
  const cierres = recursos.map(async ([nombre, cerrar]) => {
    try {
      await cerrar();
    } catch (error) {
      errores.push({ recurso: nombre, error: String(error).split('\n')[0] });
    }
    cerrados.add(nombre);
  });
  let temporizador;
  const margen = new Promise((ok) => {
    temporizador = setTimeout(ok, margenMs);
  });
  await Promise.race([Promise.all(cierres), margen]);
  clearTimeout(temporizador);
  return {
    margenMs,
    ms: ahora() - inicio,
    sinCerrar: recursos.map(([nombre]) => nombre).filter((nombre) => !cerrados.has(nombre)),
    errores,
  };
}

export const PREPARACION_MS = 120_000;
export const ARRANQUE_MS = 60_000;
export const SALIDA_POR_LIMITE_DE_EJECUCION = 4;

export function limiteDeEjecucion(
  { construcciones, motores, limitesDeCondicion, escenarios },
  {
    preparacionMs = PREPARACION_MS,
    arranqueMs = ARRANQUE_MS,
    cierreDelEscenarioMs = CIERRE_DEL_ESCENARIO_MS,
    cierreDelNavegadorMs = CIERRE_DEL_NAVEGADOR_MS,
  } = {},
) {
  const porSesion = limitesDeCondicion.reduce(
    (suma, limite) => suma + arranqueMs + escenarios * (limite + cierreDelEscenarioMs) + cierreDelNavegadorMs,
    0,
  );
  return construcciones * (preparacionMs + motores * porSesion);
}

function tablaDeProcesos() {
  const ps = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8' });
  if (ps.status !== 0) {
    throw new Error(`No se pudo leer la tabla de procesos: ${ps.error ?? `salida ${ps.status}`}`);
  }
  const tabla = new Map();
  for (const linea of ps.stdout.split('\n')) {
    const encontrado = /^\s*(\d+)\s+(\d+)\s+(.*)$/u.exec(linea);
    if (encontrado && Number(encontrado[1]) !== ps.pid) {
      tabla.set(Number(encontrado[1]), { padre: Number(encontrado[2]), orden: encontrado[3] });
    }
  }
  return tabla;
}

export function descendientesConOrden(pid, tabla = tablaDeProcesos()) {
  const hijos = new Map();
  for (const [hijo, { padre }] of tabla) {
    hijos.set(padre, [...(hijos.get(padre) ?? []), hijo]);
  }
  const encontrados = [];
  const pendientes = [pid];
  while (pendientes.length > 0) {
    for (const hijo of hijos.get(pendientes.pop()) ?? []) {
      encontrados.push([hijo, tabla.get(hijo).orden]);
      pendientes.push(hijo);
    }
  }
  return encontrados;
}

export const descendientesDe = (pid) => descendientesConOrden(pid).map(([hijo]) => hijo);

function arbolVivo(pid, vistos, tabla) {
  const objetivo = new Map(descendientesConOrden(pid, tabla));
  for (const [visto, orden] of vistos) {
    const actual = tabla.get(visto);
    if (actual && actual.padre === 1 && actual.orden === orden) {
      objetivo.set(visto, orden);
      for (const [descendiente, suya] of descendientesConOrden(visto, tabla)) {
        objetivo.set(descendiente, suya);
      }
    }
  }
  return [...objetivo];
}

const VUELTAS_DEL_ARBOL = 10;

function enviar(proceso, senal) {
  try {
    process.kill(proceso, senal);
    return true;
  } catch {
    return false;
  }
}

export function matarArbol(pid = process.pid, conocidos = new Map()) {
  const congelados = new Map();
  try {
    for (let vuelta = 0; vuelta < VUELTAS_DEL_ARBOL; vuelta++) {
      const vistos = new Map([...conocidos, ...congelados]);
      const nuevos = arbolVivo(pid, vistos, tablaDeProcesos()).filter(([proceso]) => !congelados.has(proceso));
      if (nuevos.length === 0) {
        break;
      }
      for (const [proceso, orden] of nuevos) {
        if (enviar(proceso, 'SIGSTOP')) {
          congelados.set(proceso, orden);
        }
      }
    }
  } finally {
    for (const proceso of congelados.keys()) {
      if (!enviar(proceso, 'SIGKILL')) {
        congelados.delete(proceso);
      }
    }
  }
  return [...congelados.keys()];
}
