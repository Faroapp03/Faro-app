import type { TestContext } from 'node:test';
import { base, documento, entorno, nodo } from './dom.ts';

export async function avisoDePreparacion(t: TestContext, atributos: Record<string, string> = {}) {
  const { baseURI } = document;
  entorno(t);
  Object.defineProperty(documento, 'baseURI', { configurable: true, value: baseURI });
  documento.documentElement.dataset = atributos;
  base();
  const { empezarAPensar, mostrarEspera, quitarEspera, textoDeLaEspera } = await import(
    '../../web/scripts/recorrido/conversacion.js'
  );
  const { mostrarLaPreparacion } = await import('../../web/scripts/recorrido/preparacion.js');
  quitarEspera();
  t.after(quitarEspera);
  mostrarEspera('Pensando…');
  const pensamiento = empezarAPensar('Analizo', { animarPrimerPaso: false });
  Object.defineProperty(textoDeLaEspera(), 'isConnected', { value: true });
  const contenido = nodo('div');
  t.mock.method(pensamiento, 'querySelector', () => contenido);
  mostrarLaPreparacion(pensamiento);
  return () => contenido.querySelector('.rc-preparacion') !== null;
}
