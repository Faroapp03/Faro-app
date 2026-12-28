import { cargarDatos, liberarRecursos } from './recursos.mjs';

async function iniciarHilo() {
  const datos = await cargarDatos();
  const { iniciar } = await import('./algoritmo.mjs');
  const buscar = iniciar(datos);
  liberarRecursos();
  self.onmessage = ({ data: { id, texto, idioma } }) => {
    try {
      self.postMessage({ id, resultados: buscar(texto, idioma) });
    } catch {
      self.postMessage({ id, error: true });
    }
  };
  self.postMessage({ listo: true });
}

iniciarHilo().catch(() => self.postMessage({ error: true }));
