import type { AlmacenAccesos } from '../../administracion/accesos.ts';
import { registrarFalloMantenimiento } from '../../api/errores.ts';
import { PLAZO_CLIENTE_MS } from './durable-limites.ts';
import type { AlmacenSesionPortalSqlite } from './sesion-portal-sqlite.ts';
import type { AlmacenSesionRecorridoSqlite } from './sesion-recorrido-sqlite.ts';
import type { SqlAccesoPublico } from './sqlite.ts';

const REINTENTO_MS = 3_600_000;
const MAX_PENDIENTES = 32;
const MAX_INSTANTE_DATE = 8_640_000_000_000_000;
const MILISEGUNDOS = 1000;
const PLAZO_OPERACION_MS = PLAZO_CLIENTE_MS;
export interface AlarmasRegistroDurable {
  getAlarm(): Promise<number | null>;
  setAlarm(fecha: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}
export interface TareaAlarmaDurable {
  readonly operacion: 'registro-conectividad' | 'retirada-sesiones' | 'retirada-intentos';
  vencimiento(): Promise<number | null>;
  ejecutar(): Promise<void>;
}
export type CubrirVencimiento = <T>(fecha: number, escribir: () => T) => Promise<T>;
interface OperacionCola {
  readonly vence: Promise<never>;
  vencida: boolean;
  readonly avisos: number;
  leida?: { readonly fecha: number | null };
}
function instante(valor: unknown): valor is number {
  return Number.isSafeInteger(valor) && (valor as number) >= 0 && (valor as number) <= MAX_INSTANTE_DATE;
}
function sinRespuesta(): Error {
  return new Error('Alarma del objeto durable sin respuesta');
}
export class ProgramadorAlarmaDurable {
  private cola: Promise<void> = Promise.resolve();
  private pendientes = 0;
  private avisos = 0;
  private comprobados = -1;
  private readonly reintentos = new Map<TareaAlarmaDurable, number>();
  private readonly alarmas: AlarmasRegistroDurable;
  private readonly tareas: readonly TareaAlarmaDurable[];
  private readonly ahora: () => number;
  constructor(alarmas: AlarmasRegistroDurable, tareas: readonly TareaAlarmaDurable[], ahora: () => number = Date.now) {
    this.alarmas = alarmas;
    this.tareas = tareas;
    this.ahora = ahora;
  }
  private enSerie<T>(accion: (operacion: OperacionCola) => Promise<T>): Promise<T> {
    if (this.pendientes >= MAX_PENDIENTES) {
      return Promise.reject(new Error('Mantenimiento del objeto durable ocupado'));
    }
    this.pendientes++;
    const respuesta = this.cola.then(() => this.conPlazo(accion));
    this.cola = respuesta.then(
      () => undefined,
      () => undefined,
    );
    return respuesta.finally(() => {
      this.pendientes--;
    });
  }
  private async conPlazo<T>(accion: (operacion: OperacionCola) => Promise<T>): Promise<T> {
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const operacion: OperacionCola = {
      avisos: this.avisos,
      vencida: false,
      vence: new Promise<never>((_resolver, rechazar) => {
        reloj = setTimeout(() => {
          operacion.vencida = true;
          rechazar(sinRespuesta());
        }, PLAZO_OPERACION_MS);
      }),
    };
    operacion.vence.catch(() => undefined);
    try {
      return await accion(operacion);
    } finally {
      clearTimeout(reloj);
    }
  }
  private async llamar<T>(operacion: OperacionCola, llamada: () => Promise<T>): Promise<T> {
    if (operacion.vencida) {
      throw sinRespuesta();
    }
    const curso = llamada();
    let terminada = false;
    const seguida = curso.finally(() => {
      terminada = true;
    });
    try {
      return await Promise.race([seguida, operacion.vence]);
    } catch (error) {
      if (!terminada) {
        this.avisos++;
        const comprobar = () => {
          this.avisos++;
          void this.arranque().catch(() => undefined);
        };
        curso.then(comprobar, comprobar);
      }
      throw error;
    }
  }
  private leerAlarma(operacion: OperacionCola): Promise<number | null> {
    return this.llamar(operacion, () => this.alarmas.getAlarm());
  }
  private programar(operacion: OperacionCola, fecha: number): Promise<void> {
    return this.llamar(operacion, () => this.alarmas.setAlarm(fecha));
  }
  private retirar(operacion: OperacionCola): Promise<void> {
    return this.llamar(operacion, () => this.alarmas.deleteAlarm());
  }
  private hoy(): number {
    const hoy = this.ahora();
    if (!instante(hoy) || hoy > MAX_INSTANTE_DATE - REINTENTO_MS) {
      throw new Error('Reloj de mantenimiento no válido');
    }
    return hoy;
  }
  private async alarmaActual(operacion: OperacionCola): Promise<number | null> {
    const actual = await this.leerAlarma(operacion);
    if (actual !== null && !instante(actual)) {
      throw new Error('Alarma de mantenimiento no válida');
    }
    if (!operacion.leida) {
      operacion.leida = { fecha: actual };
    }
    return actual;
  }
  private async adelantar(operacion: OperacionCola, fecha: number): Promise<void> {
    if (!instante(fecha)) {
      throw new Error('Vencimiento de mantenimiento no válido');
    }
    const actual = await this.alarmaActual(operacion);
    if (actual === null || fecha < actual) {
      await this.programar(operacion, fecha);
    }
  }
  private async vencimientoDe(tarea: TareaAlarmaDurable, hoy: number): Promise<number | null> {
    let propia: number | null;
    try {
      propia = await tarea.vencimiento();
      if (propia !== null && !instante(propia)) {
        throw new Error('Vencimiento de mantenimiento no válido');
      }
    } catch (error) {
      const pendiente = this.reintentos.get(tarea);
      if (pendiente !== undefined && pendiente > hoy) {
        return pendiente;
      }
      registrarFalloMantenimiento(tarea.operacion, error);
      propia = hoy + REINTENTO_MS;
      this.reintentos.set(tarea, propia);
    }
    if (propia === null) {
      this.reintentos.delete(tarea);
      return null;
    }
    return Math.max(propia, this.reintentos.get(tarea) ?? propia);
  }
  private async objetivo(hoy: number): Promise<number | null> {
    let fecha: number | null = null;
    for (const tarea of this.tareas) {
      const propia = await this.vencimientoDe(tarea, hoy);
      if (propia !== null && (fecha === null || propia < fecha)) {
        fecha = propia;
      }
    }
    return fecha;
  }
  private async fijar(operacion: OperacionCola, hoy: number, tope: number | null): Promise<void> {
    const objetivo = await this.objetivo(hoy);
    const fecha = objetivo === null || tope === null ? (objetivo ?? tope) : Math.min(objetivo, tope);
    if (fecha === null) {
      await this.retirar(operacion);
    } else {
      await this.programar(operacion, fecha);
    }
    this.comprobados = operacion.avisos;
  }
  private async arrancar(operacion: OperacionCola): Promise<void> {
    if (this.comprobados === this.avisos) {
      return;
    }
    const fecha = await this.objetivo(this.hoy());
    if (fecha !== null) {
      await this.adelantar(operacion, fecha);
    }
    this.comprobados = operacion.avisos;
  }
  arranque(): Promise<void> {
    return this.comprobados === this.avisos ? Promise.resolve() : this.enSerie((operacion) => this.arrancar(operacion));
  }
  readonly cubrir: CubrirVencimiento = (fecha, escribir) =>
    this.enSerie(async (operacion) => {
      await this.arrancar(operacion);
      await this.adelantar(operacion, fecha);
      return escribir();
    });
  reprogramando<T>(
    accion: () => Promise<T>,
    reintento: boolean,
    fijarTras: (resultado: T) => boolean = () => true,
  ): Promise<T> {
    return this.enSerie(async (operacion) => {
      await this.arrancar(operacion);
      const hoy = this.hoy();
      if (reintento) {
        await this.adelantar(operacion, hoy + REINTENTO_MS);
      }
      const resultado = await accion();
      if (fijarTras(resultado)) {
        const previa = operacion.leida ? operacion.leida.fecha : await this.alarmaActual(operacion);
        await this.fijar(operacion, hoy, previa);
      }
      return resultado;
    });
  }
  async alarm(): Promise<void> {
    try {
      await this.enSerie(async (operacion) => {
        const hoy = this.hoy();
        await this.programar(operacion, hoy + REINTENTO_MS);
        for (const tarea of this.tareas) {
          try {
            await tarea.ejecutar();
            this.reintentos.delete(tarea);
          } catch (error) {
            registrarFalloMantenimiento(tarea.operacion, error);
            this.reintentos.set(tarea, hoy + REINTENTO_MS);
          }
        }
        await this.fijar(operacion, hoy, null);
      });
    } catch {
      this.avisos++;
      throw new Error('Mantenimiento del objeto durable no disponible');
    }
  }
}

function accesosPreparados(sql: SqlAccesoPublico): boolean {
  return Object.hasOwn(sql.filas('SELECT * FROM publico_estado WHERE id=1')[0] ?? {}, 'accesos_version');
}
export function programadorDelObjetoDurable(
  storage: Partial<AlarmasRegistroDurable>,
  sql: SqlAccesoPublico,
  sesion: AlmacenSesionRecorridoSqlite,
  portal: AlmacenSesionPortalSqlite,
): ProgramadorAlarmaDurable {
  return new ProgramadorAlarmaDurable(alarmasDelStorage(storage), [
    {
      operacion: 'registro-conectividad',
      vencimiento: async () => (accesosPreparados(sql) ? sesion.siguienteVencimientoAccesos() : null),
      ejecutar: async () => {
        if (accesosPreparados(sql)) {
          await sesion.depurarAccesos();
        }
      },
    },
    {
      operacion: 'retirada-sesiones',
      vencimiento: async () => portal.vencimiento(),
      ejecutar: async () => portal.retirarCaducadas(Math.floor(Date.now() / MILISEGUNDOS)),
    },
    {
      operacion: 'retirada-intentos',
      vencimiento: async () => sesion.vencimientoLimites(),
      ejecutar: async () => sesion.retirarLimitesVencidos(Date.now()),
    },
  ]);
}
export function accesosConAlarma(almacen: AlmacenAccesos, programador: ProgramadorAlarmaDurable): AlmacenAccesos {
  return {
    prepararAccesos: () => programador.reprogramando(() => almacen.prepararAccesos(), false),
    registrarAcceso: (uso) => programador.reprogramando(() => almacen.registrarAcceso(uso), true),
    depurarAccesos: () => programador.reprogramando(() => almacen.depurarAccesos(), true),
    leerAccesosDeSesion: (acceso, pagina) =>
      programador.reprogramando(
        () => almacen.leerAccesosDeSesion(acceso, pagina),
        false,
        (resultado) => resultado.estado === 'activa',
      ),
  };
}

export function alarmasDelStorage(storage: Partial<AlarmasRegistroDurable>): AlarmasRegistroDurable {
  return {
    getAlarm: async () => {
      const leer = storage.getAlarm;
      if (typeof leer !== 'function') {
        throw new Error('Alarmas del registro operativo no disponibles');
      }
      return leer.call(storage);
    },
    setAlarm: async (fecha) => {
      const programar = storage.setAlarm;
      if (typeof programar !== 'function') {
        throw new Error('Alarmas del registro operativo no disponibles');
      }
      await programar.call(storage, fecha);
    },
    deleteAlarm: async () => {
      const retirar = storage.deleteAlarm;
      if (typeof retirar !== 'function') {
        throw new Error('Alarmas del registro operativo no disponibles');
      }
      await retirar.call(storage);
    },
  };
}
