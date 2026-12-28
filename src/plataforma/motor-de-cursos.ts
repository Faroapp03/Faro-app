import type * as Motor from '../../motores/cursos/src/index.ts';
import { ColaDeOperaciones } from './cola-de-operaciones.ts';
import {
  type ArgumentosDe,
  aplicarOperacion,
  esGuardado,
  esOrigen,
  type MensajeAlTrabajador,
  type MensajeDelTrabajador,
  type NombreDeOperacion,
  OPERACIONES_DE_CURSOS,
  type ValorDe,
} from './operaciones-de-cursos.ts';

export type MotorDeCursos = typeof Motor;

export type MotivoSinMotor = 'ausente' | 'averiado' | 'bloqueado';

export interface SinMotor {
  readonly disponible: false;
  readonly motivo: MotivoSinMotor;
  readonly detalle: string;
}

export type EstadoDelMotor<M = MotorDeCursos> = { readonly disponible: true; readonly motor: M } | SinMotor;

export type ResultadoDelMotor<Valor> = { readonly disponible: true; readonly valor: Valor } | SinMotor;

export interface OpcionesDeLaOperacion {
  readonly datos?: object;
  readonly limiteMs?: number;
  readonly senal?: AbortSignal;
}

export interface PuertaDelMotor {
  readonly enSuTrabajador: boolean;
  operar<N extends NombreDeOperacion>(
    nombre: N,
    argumentos: ArgumentosDe<N>,
    opciones?: OpcionesDeLaOperacion,
  ): Promise<ResultadoDelMotor<ValorDe<N>>>;
}

export interface PuertaConTrabajador extends PuertaDelMotor {
  cerrar(): void;
}

export interface PuertaEnEsteHilo<M = MotorDeCursos> extends PuertaDelMotor {
  cargar(): Promise<EstadoDelMotor<M>>;
  ejecutar<Valor>(
    operacion: (motor: M) => Valor | Promise<Valor>,
    limiteMs?: number,
  ): Promise<ResultadoDelMotor<Valor>>;
}

export interface TiemposDeLaPuerta {
  readonly limiteCargaMs?: number;
  readonly limiteOperacionMs?: number;
}

export interface OpcionesDeLaPuerta<M> extends TiemposDeLaPuerta {
  readonly importar?: () => Promise<M>;
}

export const LIMITE_CARGA_MS = 10_000;

export const LIMITE_OPERACION_MS = 10_000;

const EXPORTACIONES_DEL_MOTOR = Object.keys(OPERACIONES_DE_CURSOS);

const LISTAS_DEL_MOTOR = ['FUENTES_DE_CURSOS', 'OPCIONES_DE_CURSOS'];

const CODIGOS_DE_AUSENCIA = new Set(['ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND', 'ERR_UNSUPPORTED_DIR_IMPORT']);

const MENSAJES_DE_AUSENCIA =
  /cannot find module|failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed/iu;

function importarElMotor(): Promise<MotorDeCursos> {
  return import('../../motores/cursos/src/index.ts');
}

export function mensajeDe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

export function esAusencia(error: unknown): boolean {
  const codigo = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return (typeof codigo === 'string' && CODIGOS_DE_AUSENCIA.has(codigo)) || MENSAJES_DE_AUSENCIA.test(mensajeDe(error));
}

export class FalloDelMotor extends Error {
  readonly motivo: MotivoSinMotor;
  constructor(motivo: MotivoSinMotor, detalle: string) {
    super(detalle);
    this.motivo = motivo;
  }
}

async function comoMucho<Valor>(promesa: Promise<Valor>, ms: number, que: string): Promise<Valor> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const vencida = new Promise<never>((_, falla) => {
    reloj = setTimeout(() => falla(new FalloDelMotor('bloqueado', `${que} no ha terminado en ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promesa, vencida]);
  } finally {
    clearTimeout(reloj);
  }
}

function sinMotor(error: unknown, motivoPorDefecto: MotivoSinMotor): SinMotor {
  if (error instanceof FalloDelMotor) {
    return { disponible: false, motivo: error.motivo, detalle: error.message };
  }
  return { disponible: false, motivo: motivoPorDefecto, detalle: mensajeDe(error) };
}

export function comprobarMotor<M>(modulo: M): M {
  const exportado = (nombre: string): unknown =>
    typeof modulo === 'object' && modulo !== null ? (modulo as Record<string, unknown>)[nombre] : undefined;
  const faltan = [
    ...EXPORTACIONES_DEL_MOTOR.filter((nombre) => typeof exportado(nombre) !== 'function'),
    ...LISTAS_DEL_MOTOR.filter((nombre) => typeof exportado(nombre) !== 'object' || exportado(nombre) === null),
  ];
  if (faltan.length > 0) {
    throw new FalloDelMotor('averiado', `al motor le faltan ${faltan.join(', ')}`);
  }
  return modulo;
}

function iniciarCarga<M>(importar: () => Promise<M>): Promise<M> {
  return Promise.resolve()
    .then(importar)
    .then(comprobarMotor, (error: unknown) => {
      throw error instanceof FalloDelMotor
        ? error
        : new FalloDelMotor(esAusencia(error) ? 'ausente' : 'averiado', mensajeDe(error));
    });
}

function operadorEnEsteHilo<M>(ejecutar: PuertaEnEsteHilo<M>['ejecutar']): PuertaDelMotor['operar'] {
  return (nombre, argumentos, { datos, limiteMs } = {}) =>
    ejecutar(async (motor) => {
      const lista = argumentos as readonly unknown[];
      if (lista.some(esOrigen) || lista.some(esGuardado)) {
        throw new Error('Las consultas factuales no aceptan referencias de recursos o archivos');
      }
      return (await aplicarOperacion(motor as object, nombre, datos, lista)) as ValorDe<typeof nombre>;
    }, limiteMs);
}

export function crearPuertaDelMotor<M = MotorDeCursos>(opciones: OpcionesDeLaPuerta<M> = {}): PuertaEnEsteHilo<M> {
  const importar = opciones.importar ?? (importarElMotor as unknown as () => Promise<M>);
  const limiteCargaMs = opciones.limiteCargaMs ?? LIMITE_CARGA_MS;
  const limiteOperacionMs = opciones.limiteOperacionMs ?? LIMITE_OPERACION_MS;
  let cargado: M | null = null;
  let enCurso: Promise<M> | null = null;

  async function cargar(): Promise<EstadoDelMotor<M>> {
    if (cargado !== null) {
      return { disponible: true, motor: cargado };
    }
    if (enCurso === null) {
      const intento = iniciarCarga(importar);
      enCurso = intento;
      intento.then(
        (motor) => {
          cargado = motor;
        },
        () => {
          if (enCurso === intento) {
            enCurso = null;
          }
        },
      );
    }
    try {
      const motor = await comoMucho(enCurso, limiteCargaMs, 'la carga del motor de cursos');
      return { disponible: true, motor };
    } catch (error) {
      return sinMotor(error, 'averiado');
    }
  }

  async function ejecutar<Valor>(
    operacion: (motor: M) => Valor | Promise<Valor>,
    limiteMs = limiteOperacionMs,
  ): Promise<ResultadoDelMotor<Valor>> {
    const estado = await cargar();
    if (!estado.disponible) {
      return estado;
    }
    try {
      const valor = await comoMucho(
        Promise.resolve().then(() => operacion(estado.motor)),
        limiteMs,
        'una operación del motor de cursos',
      );
      return { disponible: true, valor };
    } catch (error) {
      return sinMotor(error, 'averiado');
    }
  }

  return { enSuTrabajador: false, cargar, operar: operadorEnEsteHilo(ejecutar), ejecutar };
}

export interface TrabajadorEnMarcha {
  enviar(mensaje: MensajeAlTrabajador): void;
  terminar(): void;
}

export interface AvisosDelTrabajador {
  mensaje(mensaje: MensajeDelTrabajador): void;
  caido(detalle: string): void;
}

export type LanzarTrabajador = (avisos: AvisosDelTrabajador) => TrabajadorEnMarcha;

type Pedido = Omit<Extract<MensajeAlTrabajador, { tipo: 'operacion' }>, 'id'>;

class Instancia {
  readonly listo: Promise<void>;
  readonly enviados = new Set<string>();
  private readonly pendientes = new Map<number, (respuesta: MensajeDelTrabajador | FalloDelMotor) => void>();
  private readonly trabajador: TrabajadorEnMarcha;
  private avisarListo: (fallo?: FalloDelMotor) => void = () => {};
  private readonly alRetirarse: (instancia: Instancia) => void;
  private siguiente = 0;
  private terminado = false;

  constructor(lanzar: LanzarTrabajador, alRetirarse: (instancia: Instancia) => void) {
    this.alRetirarse = alRetirarse;
    this.listo = new Promise<void>((resolver, rechazar) => {
      this.avisarListo = (fallo) => (fallo ? rechazar(fallo) : resolver());
    });
    this.listo.catch(() => {});
    this.trabajador = lanzar({
      mensaje: (mensaje) => this.recibir(mensaje),
      caido: (detalle) =>
        this.retirar(new FalloDelMotor('averiado', `el trabajador de cursos se ha caído: ${detalle}`)),
    });
  }

  private recibir(mensaje: MensajeDelTrabajador): void {
    if (mensaje.tipo === 'listo') {
      this.avisarListo();
    } else if (mensaje.tipo === 'sin-motor') {
      this.retirar(new FalloDelMotor(mensaje.motivo, mensaje.detalle));
    } else {
      const avisar = this.pendientes.get(mensaje.id);
      this.pendientes.delete(mensaje.id);
      avisar?.(mensaje);
    }
  }

  retirar(fallo: FalloDelMotor): void {
    this.avisarListo(fallo);
    this.alRetirarse(this);
    if (!this.terminado) {
      this.terminado = true;
      try {
        this.trabajador.terminar();
      } catch {}
    }
    for (const avisar of this.pendientes.values()) {
      avisar(fallo);
    }
    this.pendientes.clear();
  }

  private exigirVigente(): void {
    if (this.terminado) {
      throw new FalloDelMotor('averiado', 'el trabajador del motor de cursos se ha retirado');
    }
  }

  guardar(clave: string, valor: unknown): void {
    this.exigirVigente();
    if (!this.enviados.has(clave)) {
      this.enviados.add(clave);
      this.trabajador.enviar({ tipo: 'guardar', clave, valor });
    }
  }

  pedir(pedido: Pedido): Promise<unknown> {
    this.exigirVigente();
    this.siguiente += 1;
    const id = this.siguiente;
    return new Promise((resolver, rechazar) => {
      this.pendientes.set(id, (respuesta) => {
        if (respuesta instanceof FalloDelMotor) {
          rechazar(respuesta);
        } else if (respuesta.tipo === 'hecho') {
          resolver(respuesta.valor);
        } else if (respuesta.tipo === 'fallo') {
          rechazar(new FalloDelMotor('averiado', respuesta.detalle));
        }
      });
      this.trabajador.enviar({ ...pedido, id });
    });
  }
}

class PuertaEnTrabajador {
  private actual: Instancia | null = null;
  private cerrada = false;
  private readonly cola = new ColaDeOperaciones();
  private readonly claves = new WeakMap<object, string>();
  private ultimaClave = 0;
  private readonly lanzar: LanzarTrabajador;
  private readonly limiteCargaMs: number;
  private readonly limiteOperacionMs: number;

  constructor(lanzar: LanzarTrabajador, limiteCargaMs: number, limiteOperacionMs: number) {
    this.lanzar = lanzar;
    this.limiteCargaMs = limiteCargaMs;
    this.limiteOperacionMs = limiteOperacionMs;
  }

  private claveNueva(prefijo: string): string {
    this.ultimaClave += 1;
    return `${prefijo}${this.ultimaClave}`;
  }

  private claveDe(datos: object): string {
    const clave = this.claves.get(datos) ?? this.claveNueva('d');
    this.claves.set(datos, clave);
    return clave;
  }

  private exigirAbierta(): void {
    if (this.cerrada) {
      throw new FalloDelMotor('averiado', 'la puerta del motor de cursos se ha cerrado');
    }
  }

  readonly cerrar = (): void => {
    this.cerrada = true;
    this.actual?.retirar(new FalloDelMotor('averiado', 'la puerta del motor de cursos se ha cerrado'));
  };

  private async listo(): Promise<Instancia> {
    this.exigirAbierta();
    const en =
      this.actual ??
      new Instancia(this.lanzar, (retirada) => {
        if (this.actual === retirada) {
          this.actual = null;
        }
      });
    this.actual = en;
    try {
      await comoMucho(en.listo, this.limiteCargaMs, 'la carga del motor de cursos en su trabajador');
      this.exigirAbierta();
    } catch (error) {
      if (error instanceof FalloDelMotor && error.motivo === 'bloqueado') {
        en.retirar(error);
      }
      throw error;
    }
    return en;
  }

  private async enLaInstancia(
    en: Instancia,
    nombre: NombreDeOperacion,
    argumentos: readonly unknown[],
    { datos, limiteMs = this.limiteOperacionMs, senal }: OpcionesDeLaOperacion,
  ): Promise<unknown> {
    senal?.throwIfAborted();
    try {
      if (argumentos.some(esOrigen) || argumentos.some(esGuardado)) {
        throw new Error('Las consultas factuales no aceptan referencias de recursos o archivos');
      }
      this.exigirAbierta();
      const forma = OPERACIONES_DE_CURSOS[nombre];
      const claveDeDatos = forma.datos && datos !== undefined ? this.claveDe(datos) : null;
      if (claveDeDatos !== null) {
        en.guardar(claveDeDatos, datos);
      }
      const pedido = en.pedir({
        tipo: 'operacion',
        nombre,
        datos: claveDeDatos,
        argumentos,
      });
      return await comoMucho(pedido, limiteMs, `la operación ${nombre} del motor de cursos`);
    } catch (error) {
      if (error instanceof FalloDelMotor && error.motivo === 'bloqueado') {
        en.retirar(error);
      }
      throw error;
    }
  }

  private async enElTrabajador(
    nombre: NombreDeOperacion,
    argumentos: readonly unknown[],
    opciones: OpcionesDeLaOperacion,
  ): Promise<unknown> {
    const { senal } = opciones;
    senal?.throwIfAborted();
    const retirar = () => this.actual?.retirar(new FalloDelMotor('bloqueado', 'consulta de cursos retirada'));
    senal?.addEventListener('abort', retirar, { once: true });
    try {
      return await this.enLaInstancia(await this.listo(), nombre, argumentos, opciones);
    } finally {
      senal?.removeEventListener('abort', retirar);
    }
  }

  readonly operar: PuertaDelMotor['operar'] = (nombre, argumentos, opciones = {}) =>
    this.cola.agregar(async (): Promise<ResultadoDelMotor<ValorDe<typeof nombre>>> => {
      try {
        const valor = await this.enElTrabajador(nombre, argumentos, opciones);
        return { disponible: true, valor: valor as ValorDe<typeof nombre> };
      } catch (error) {
        opciones.senal?.throwIfAborted();
        return sinMotor(error, 'averiado');
      }
    }, opciones.senal);
}

export function crearPuertaEnTrabajador(
  lanzar: LanzarTrabajador,
  opciones: TiemposDeLaPuerta = {},
): PuertaConTrabajador {
  const enTrabajador = new PuertaEnTrabajador(
    lanzar,
    opciones.limiteCargaMs ?? LIMITE_CARGA_MS,
    opciones.limiteOperacionMs ?? LIMITE_OPERACION_MS,
  );
  return { enSuTrabajador: true, operar: enTrabajador.operar, cerrar: enTrabajador.cerrar };
}

export const motorDeCursos: PuertaEnEsteHilo = crearPuertaDelMotor();

const DATOS_DE_CURSOS_AVERIADOS = new WeakMap<object, string>();

export function anotarDatosDeCursosAveriados(datos: object, detalle: string): void {
  DATOS_DE_CURSOS_AVERIADOS.set(datos, detalle);
}

export function puertaConSusDatos<P extends PuertaDelMotor>(puerta: P, datos: object): P {
  const detalle = DATOS_DE_CURSOS_AVERIADOS.get(datos);
  if (detalle === undefined) {
    return puerta;
  }
  const averiado: SinMotor = { disponible: false, motivo: 'averiado', detalle };
  const siempreAveriado = async (): Promise<SinMotor> => averiado;
  const enEsteHilo = 'cargar' in puerta ? { cargar: siempreAveriado, ejecutar: siempreAveriado } : {};
  return { ...puerta, operar: siempreAveriado, ...enEsteHilo } as P;
}
