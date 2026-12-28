import type { ResultadosEncuesta } from './contrato.ts';
import type { TipoDeCodigo } from './cuestionario.ts';

const MINIMO = { participante: 10, profesional: 3 } as const;

function umbral(datos: ResultadosEncuesta, tipo: TipoDeCodigo): number {
  const grupos = new Map<string, number>();
  let sinNombre = 0;
  for (const lote of datos.lotes) {
    if (lote.tipo !== tipo || !lote.consumidos) {
      continue;
    }
    const nombre = lote.nombre?.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
    if (!nombre) {
      sinNombre += lote.consumidos;
      continue;
    }
    grupos.set(nombre, (grupos.get(nombre) ?? 0) + lote.consumidos);
  }
  return Math.max(MINIMO[tipo], Math.max(0, ...grupos.values()) + sinNombre + 1);
}

export function paraPanel(datos: ResultadosEncuesta) {
  const { recuentos } = datos;
  if (datos.abierta || !recuentos) {
    return { ...datos, recuentos: null };
  }
  const completos = recuentos;
  function agregado(tipo: TipoDeCodigo) {
    const minimo = umbral(datos, tipo);
    const { respuestas, preguntas } = completos[tipo];
    const filtradas = Object.entries(preguntas).map(([nombre, dato]) => {
      const base = dato.meta?.criterio === 'proporcion' ? dato.meta.base : dato.denominador;
      return [nombre, base >= minimo && base <= respuestas ? dato : null] as const;
    });
    return { respuestas, preguntas: Object.fromEntries(filtradas) };
  }
  return { ...datos, recuentos: { participante: agregado('participante'), profesional: agregado('profesional') } };
}
