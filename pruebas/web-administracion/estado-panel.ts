import assert from 'node:assert/strict';
import type { EstadoClientePanel } from '../../web/administracion/cliente.js';

export function activa(estado: EstadoClientePanel) {
  assert.ok(estado.estado === 'activa');
  return estado;
}
