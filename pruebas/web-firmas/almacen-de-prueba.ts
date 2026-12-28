import type { TestContext } from 'node:test';

export type Modo =
  | 'contesta'
  | 'se-niega'
  | 'no-contesta'
  | 'nada-contesta'
  | 'no-abre'
  | 'lectura-falla'
  | 'confirmacion-falla';
type Peticion = { result?: unknown; error?: unknown; onsuccess?: () => void; onerror?: () => void };
type Clase = 'abrir' | 'leer' | 'escribir';
type Conexion = {
  onversionchange: (() => void) | null;
  close: () => void;
  transaction: (almacen: string, modo?: string) => TransaccionDePrueba;
};
type EnCola = { peticion: Peticion; contestar: () => void; retenida: boolean; soltada: boolean };

class TransaccionDePrueba {
  oncomplete: (() => void) | null = null;
  onabort: (() => void) | null = null;
  error: unknown = null;
  empezada = false;
  terminada = false;
  readonly cambios = new Map<string, unknown>();
  readonly fin: Promise<void>;
  private readonly cola: EnCola[] = [];
  private contestando = false;
  private terminar: () => void = () => {};
  private readonly almacen: AlmacenDePrueba;
  constructor(almacen: AlmacenDePrueba, espera: Promise<unknown>) {
    this.almacen = almacen;
    this.fin = new Promise((listo) => {
      this.terminar = listo;
    });
    espera.then(() => {
      this.empezada = true;
      this.avanzar();
      this.revisar();
    });
  }

  objectStore() {
    const leer = (clave: string) =>
      this.cambios.has(clave) ? this.cambios.get(clave) : this.almacen.valores.get(clave);
    return {
      get: (clave: string) => this.almacen.pedir('leer', () => leer(clave), this),
      put: (valor: unknown, clave: string) => {
        this.almacen.escrituras += 1;
        return this.almacen.pedir('escribir', () => this.cambios.set(clave, valor), this);
      },
    };
  }

  encolar(enCola: EnCola) {
    this.cola.push(enCola);
    this.avanzar();
  }

  avanzar() {
    const primera = this.cola[0];
    if (!this.empezada || this.terminada || this.contestando || !primera || (primera.retenida && !primera.soltada)) {
      return;
    }
    this.contestando = true;
    const contestar = () => {
      this.contestando = false;
      if (this.terminada) {
        return;
      }
      this.cola.shift();
      primera.contestar();
      this.avanzar();
      this.revisar();
    };
    if (primera.retenida) {
      contestar();
    } else {
      queueMicrotask(contestar);
    }
  }

  revisar() {
    if (!this.empezada || this.terminada || this.cola.length > 0) {
      return;
    }
    setImmediate(() => {
      if (this.terminada || this.cola.length > 0) {
        return;
      }
      if (this.almacen.modo === 'confirmacion-falla' && this.cambios.size > 0) {
        this.abortar(new DOMException('cuota de prueba al confirmar', 'QuotaExceededError'));
        return;
      }
      this.terminada = true;
      this.terminar();
      for (const [clave, valor] of this.cambios) {
        this.almacen.valores.set(clave, valor);
      }
      this.almacen.confirmadas += 1;
      this.oncomplete?.();
    });
  }

  abortar(error: unknown) {
    if (this.terminada) {
      return;
    }
    this.terminada = true;
    const restantes = this.cola.splice(0);
    setImmediate(() => {
      for (const { peticion } of restantes) {
        peticion.error = new DOMException('transacción abortada', 'AbortError');
        peticion.onerror?.();
      }
      this.error = error;
      this.almacen.abortadas += 1;
      this.terminar();
      this.onabort?.();
    });
  }
}

export class AlmacenDePrueba {
  valores = new Map<string, unknown>();
  modo: Modo = 'contesta';
  escrituras = 0;
  private readonly avisoDeEscritura = Promise.withResolvers<void>();
  readonly primeraEscritura = this.avisoDeEscritura.promise;
  aperturas = 0;
  abiertas = 0;
  transaccionesDeEscritura = 0;
  confirmadas = 0;
  abortadas = 0;
  trasLaPrimeraLectura: (() => void) | null = null;
  private retenidas: { enCola: EnCola; transaccion: TransaccionDePrueba | undefined }[] = [];
  private readonly finDeLasEscrituras: Promise<void>[] = [];
  private readonly finDeTodas: Promise<void>[] = [];
  private readonly conexiones = new Set<Conexion>();

  soltar() {
    for (const { enCola, transaccion } of this.retenidas.splice(0)) {
      enCola.soltada = true;
      if (transaccion) {
        transaccion.avanzar();
      } else {
        enCola.contestar();
      }
    }
  }

  private falla(clase: Clase) {
    return (
      (clase === 'escribir' && this.modo === 'se-niega') ||
      (clase === 'abrir' && this.modo === 'no-abre') ||
      (clase === 'leer' && this.modo === 'lectura-falla')
    );
  }

  pedir(clase: Clase, hacer: () => unknown, transaccion?: TransaccionDePrueba): Peticion {
    if (clase === 'escribir') {
      this.avisoDeEscritura.resolve();
    }
    const peticion: Peticion = {};
    const contestar = () => {
      if (this.falla(clase)) {
        peticion.error = new DOMException('denegado', 'QuotaExceededError');
        peticion.onerror?.();
        transaccion?.abortar(peticion.error);
        return;
      }
      peticion.result = hacer();
      peticion.onsuccess?.();
      if (clase === 'leer' && this.trasLaPrimeraLectura) {
        const cambiar = this.trasLaPrimeraLectura;
        this.trasLaPrimeraLectura = null;
        cambiar();
      }
    };
    const retenida = this.modo === 'nada-contesta' || (clase === 'escribir' && this.modo === 'no-contesta');
    const enCola: EnCola = { peticion, contestar, retenida, soltada: false };
    if (retenida) {
      this.retenidas.push({ enCola, transaccion });
    }
    if (transaccion) {
      transaccion.encolar(enCola);
    } else if (!retenida) {
      queueMicrotask(contestar);
    }
    return peticion;
  }

  private nuevaTransaccion(modo: string) {
    const escribe = modo === 'readwrite';
    const espera = Promise.all(escribe ? this.finDeTodas : this.finDeLasEscrituras);
    const transaccion = new TransaccionDePrueba(this, espera);
    const quitar = (lista: Promise<void>[]) => lista.splice(lista.indexOf(transaccion.fin), 1);
    this.finDeTodas.push(transaccion.fin);
    if (escribe) {
      this.transaccionesDeEscritura += 1;
      this.finDeLasEscrituras.push(transaccion.fin);
    }
    transaccion.fin.then(() => {
      quitar(this.finDeTodas);
      if (escribe) {
        quitar(this.finDeLasEscrituras);
      }
    });
    return transaccion;
  }

  borrarDesdeOtraPestana() {
    for (const conexion of [...this.conexiones]) {
      conexion.onversionchange?.();
    }
    this.valores.clear();
  }

  open() {
    this.aperturas += 1;
    const conexion: Conexion = {
      onversionchange: null,
      close: () => {
        if (this.conexiones.delete(conexion)) {
          this.abiertas -= 1;
        }
      },
      transaction: (_almacen: string, modo = 'readonly') => {
        if (!this.conexiones.has(conexion)) {
          throw new DOMException('la conexión está cerrada', 'InvalidStateError');
        }
        return this.nuevaTransaccion(modo);
      },
    };
    return this.pedir('abrir', () => {
      this.abiertas += 1;
      this.conexiones.add(conexion);
      return conexion;
    });
  }
}

export function usarAlmacen(t: TestContext, almacen: AlmacenDePrueba) {
  const anterior = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: almacen });
  t.after(() => {
    if (anterior) {
      Object.defineProperty(globalThis, 'indexedDB', anterior);
    } else {
      Reflect.deleteProperty(globalThis, 'indexedDB');
    }
  });
}
