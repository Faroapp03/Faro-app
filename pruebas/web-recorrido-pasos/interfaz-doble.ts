import type { Parte } from '../../web/scripts/textos.js';
import { buscar, Nodo, pagina } from './dom.ts';

interface Modo {
  alEnviar: (texto: string) => void | Promise<void>;
  limite: number;
}
export interface Sugerencia {
  texto: Parte;
  accion?: () => void;
  volver?: number;
  clase?: string;
  conservar?: boolean;
}
export const MAX_LETRAS_MENSAJE = 4000;
export const PASO_OCUPACION = 2;
export const PASO_RELATO = 1;
export const PASO_TAREAS = 3;
export const PASO_INFORME = 4;
export const observadas = {
  mensajes: [] as Parte[],
  nodos: [] as Nodo[],
  avisos: [] as unknown[],
  modo: null as Modo | null,
  paso: 0,
  escrito: '',
  sugerencias: [] as Sugerencia[],
  opcionesDeEleccion: [] as Sugerencia[],
  compositorVisible: true,
  pensamientos: [] as Parte[][],
  pensamientosEmpezados: [] as Parte[],
  nodosEmpezados: [] as Nodo[],
  espera: null as Nodo | null,
  pensamientosSeguidos: [] as (Nodo | null)[],
};
export function reiniciarInterfaz() {
  observadas.mensajes = [];
  observadas.nodos = [];
  observadas.avisos = [];
  observadas.modo = null;
  observadas.escrito = '';
  observadas.sugerencias = [];
  observadas.opcionesDeEleccion = [];
  observadas.compositorVisible = true;
  observadas.pensamientos = [];
  observadas.pensamientosEmpezados = [];
  observadas.nodosEmpezados = [];
  observadas.espera = null;
  observadas.pensamientosSeguidos = [];
}
export function cambiarModo(modo: Modo) {
  observadas.modo = modo;
}
export function enviar(texto: string) {
  if (!observadas.modo) {
    throw new Error('El paso no ha configurado el compositor');
  }
  return observadas.modo.alEnviar(texto);
}
export function barraLlena(letras: number) {
  return letras <= 0;
}
export function enfocarCompositor() {
  mostrarCompositor(true);
}
export function mostrarCompositor(visible: boolean) {
  observadas.compositorVisible = visible;
  buscar('compositor').hidden = !visible;
}
export function ponerTexto(texto: string) {
  observadas.escrito = texto;
}
export function decirFaro(partes: Parte | Nodo | (Parte | Nodo)[], opciones?: { conservarEspera?: boolean }) {
  if (!opciones?.conservarEspera) {
    observadas.espera = null;
  }
  const mensaje = new Nodo('p');
  for (const parte of Array.isArray(partes) ? partes : [partes]) {
    if (parte instanceof Nodo) {
      observadas.nodos.push(parte);
      mensaje.append(parte);
    } else {
      observadas.mensajes.push(parte);
    }
  }
  pagina.body.append(mensaje);
  return mensaje;
}
export function empezarAPensar(primerPaso: Parte) {
  observadas.pensamientosEmpezados.push(primerPaso);
  const nodo = new Nodo('div');
  nodo.className = 'rc-pensamiento';
  nodo.dataset.estado = 'pensando';
  observadas.nodosEmpezados.push(nodo);
  observadas.espera?.append(nodo);
  return nodo;
}
export function crearPensamientoEnCurso(
  pasos: Parte[],
  opciones?: { alAparecer?: () => void; empezado?: Nodo | null },
) {
  observadas.pensamientos.push(pasos);
  observadas.pensamientosSeguidos.push(opciones?.empezado ?? null);
  const sigue = opciones?.empezado?.dataset.estado === 'pensando' ? opciones.empezado : null;
  const nodo = sigue ?? new Nodo('div');
  nodo.className = 'rc-pensamiento';
  nodo.dataset.estado = 'hecho';
  return nodo;
}
export const EVENTO_PENSANDO = 'faro-pensando';
export function faroEstaPensando() {
  return false;
}
export function decirPersona(_parte: Parte) {
  observadas.sugerencias = [];
  observadas.opcionesDeEleccion = [];
  const mensaje = new Nodo('p');
  pagina.body.append(mensaje);
  return mensaje;
}
export function decirAvisos(avisos: unknown[], _idioma?: string) {
  observadas.avisos.push(...avisos);
}
export function hayAvisoDeAyuda(avisos: { tipo: string }[]) {
  return avisos.some(({ tipo }) => tipo === 'ayuda');
}
let primeraEnPantalla: (Nodo & { isConnected?: boolean }) | null = null;
export function ofrecerSugerencias(sugerencias: Sugerencia[]) {
  observadas.sugerencias = [...sugerencias];
  observadas.opcionesDeEleccion = [];
  if (primeraEnPantalla) {
    primeraEnPantalla.isConnected = false;
  }
  primeraEnPantalla = Object.assign(new Nodo('button'), { isConnected: true });
  return primeraEnPantalla;
}
export function ofrecerEleccionDeOcupacion(opciones: Sugerencia[], alternativas: Sugerencia[]) {
  ofrecerSugerencias(alternativas);
  observadas.opcionesDeEleccion = [...opciones];
  return new Nodo('input');
}
export function llevarALaVista(_nodo: unknown, _posicion?: string) {}
export function mostrarEspera(_parte: Parte) {
  if (!observadas.espera) {
    observadas.espera = new Nodo('div');
    observadas.espera.dataset.tipo = 'espera';
  }
}
export function quitarEspera() {
  observadas.espera = null;
}
export function actualizarEspera(_parte: Parte) {}
export function textoDeLaEspera() {
  return null;
}
export function irA(paso: number) {
  observadas.paso = paso;
}
export function saludar() {}
export async function completarDatosEnIdioma() {}
