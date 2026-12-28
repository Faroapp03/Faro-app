import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { VERSION_FARO } from '../../comun/version.ts';
import { UMBRALES } from '../../dominio/franjas.ts';
import { HERRAMIENTAS } from './definiciones.ts';
import { ALCANCE, LICENCIAS } from './procedencia.ts';
import { CODIGO, ErrorMcp } from './protocolo.ts';

interface Recurso {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
  texto: () => string;
}

export type DescripcionDeRecurso = Omit<Recurso, 'texto'>;

export interface ContenidoDeRecurso {
  contents: { uri: string; mimeType: string; text: string }[];
}

const ACERCA = `# Faro: datos comprobados sobre el trabajo y la IA

Faro ayuda a las personas trabajadoras de Cataluña a entender cómo puede cambiar su trabajo con la IA generativa y
qué formación oficial tienen a su alcance. Ofrece ocho consultas factuales sin llamadas a modelos durante
la consulta: ${HERRAMIENTAS.map(({ name }) => `\`${name}\``).join(', ')}.
El recorrido reconoce la ocupación con la IA local del dispositivo; la persona confirma sus elecciones.

- La ocupación se ancla en un grupo de 4 cifras de la CIUO-08 (ISCO-08); una ocupación ESCO del grupo solo afina.
- La nota de cada tarea (0 a 1) es la exposición a la IA generativa según la OIT (Working Paper 140, 2025). Mide
  cuánto de la tarea podría hacer o ayudar a hacer la IA, no si un empleo desaparece.
- Franjas de Faro: alta con nota ≥ ${UMBRALES.alta}, media desde ${UMBRALES.media} y baja por debajo.
- Cada respuesta de las ocho consultas lleva \`procedencia\`: las fuentes con su cita, su fecha y su licencia, qué es dato oficial y qué ha
  hecho Faro (traducciones, orden, franjas).
- ${ALCANCE}
- Antes de buscar, Faro retira los datos personales que reconoce su filtro. No envíes datos personales en las consultas.

Versión de Faro: ${VERSION_FARO}.
`;

const RECURSOS: readonly Recurso[] = [
  {
    uri: 'faro://acerca',
    name: 'acerca',
    title: 'Qué es Faro y cómo leer sus datos',
    description: 'Qué ofrece Faro, cómo se leen la nota de la OIT y las franjas, y qué no es una respuesta de Faro.',
    mimeType: 'text/markdown',
    texto: () => ACERCA,
  },
  {
    uri: 'faro://fuentes',
    name: 'fuentes',
    title: 'Fuentes y licencias',
    description: 'La licencia o las condiciones de reutilización de cada fuente que cita Faro.',
    mimeType: 'application/json',
    texto: () => JSON.stringify({ faro: VERSION_FARO, licencias: LICENCIAS }, null, 2),
  },
];

export function listaDeRecursos(): DescripcionDeRecurso[] {
  return RECURSOS.map(({ uri, name, title, description, mimeType }) => ({ uri, name, title, description, mimeType }));
}

export function leerRecurso(parametros: Record<string, unknown>): ContenidoDeRecurso {
  const recurso = RECURSOS.find((uno) => uno.uri === parametros.uri);
  if (!recurso) {
    throw new ErrorMcp(CODIGO.parametros, 'Recurso no encontrado', ESTADO_HTTP.correcto);
  }
  return { contents: [{ uri: recurso.uri, mimeType: recurso.mimeType, text: recurso.texto() }] };
}
