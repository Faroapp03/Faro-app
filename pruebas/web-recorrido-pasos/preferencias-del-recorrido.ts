import assert from 'node:assert/strict';
import type { Nodo } from './dom.ts';

export function entradaDe(formulario: Nodo, coincide: (entrada: Nodo) => boolean): Nodo {
  const entrada = (formulario.querySelectorAll('input') as Nodo[]).find(coincide);
  assert.ok(entrada, formulario.textContent);
  return entrada;
}

export function avanzar(formulario: Nodo): void {
  formulario.dispatchEvent(new Event('submit'));
}

export function marcar(entrada: Nodo): void {
  entrada.checked = true;
  entrada.dispatchEvent(new Event('change'));
}

export function preferenciasHastaLaDisponibilidad(formulario: Nodo): void {
  marcar(entradaDe(formulario, (i) => i.name.endsWith('-etapa') && i.value === 'inicial'));
  avanzar(formulario);
  marcar(entradaDe(formulario, (i) => i.name.endsWith('-agenda.nivel-digital') && i.value === 'intermedio'));
  avanzar(formulario);
  avanzar(formulario);
  marcar(entradaDe(formulario, (i) => i.id.startsWith('idioma-') && i.id.endsWith('-ca')));
  avanzar(formulario);
  avanzar(formulario);
}

export function preferenciasHastaElInicio(formulario: Nodo): void {
  preferenciasHastaLaDisponibilidad(formulario);
  marcar(entradaDe(formulario, (i) => i.id.startsWith('dia-') && i.id.endsWith('-1')));
  avanzar(formulario);
  marcar(entradaDe(formulario, (i) => i.name.startsWith('tiempo-formacion-') && i.value === '45'));
  avanzar(formulario);
}

export function terminarPreferencias(formulario: Nodo, desde: string): void {
  entradaDe(formulario, (i) => i.id.startsWith('inicio-')).value = desde;
  avanzar(formulario);
}
