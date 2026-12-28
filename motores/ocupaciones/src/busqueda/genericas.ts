import { formaComun, palabrasDe } from './palabras.ts';

const FACTOR_GENERICA = 0.4;

const GENERICAS: ReadonlyMap<string, string> = new Map(
  (
    [
      ['tecnico', ['tecnico', 'tecnica', 'tecnicos', 'tecnicas', 'tecnic', 'tecnics']],
      ['auxiliar', ['auxiliar', 'auxiliares', 'auxiliars']],
      ['ayudante', ['ayudante', 'ayudantes', 'ajudant', 'ajudanta', 'ajudants']],
      ['responsable', ['responsable', 'responsables']],
      ['empleado', ['empleado', 'empleada', 'empleados', 'empleadas', 'empleat', 'empleats']],
      ['operario', ['operario', 'operaria', 'operarios', 'operarias', 'operari', 'operaris']],
      ['especialista', ['especialista', 'especialistas', 'especialistes']],
      ['asistente', ['asistente', 'asistentes', 'assistent', 'assistenta', 'assistents']],
      ['trabajador', ['trabajador', 'trabajadora', 'trabajadores', 'treballador', 'treballadora', 'treballadors']],
      ['profesional', ['profesional', 'profesionales', 'professional', 'professionals']],
      ['encargado', ['encargado', 'encargada', 'encargados', 'encarregat', 'encarregada']],
      ['oficial', ['oficial', 'oficiales', 'oficials']],
      ['agente', ['agente', 'agentes', 'agent', 'agents']],
      ['gestor', ['gestor', 'gestora', 'gestores', 'gestors']],
      ['gerente', ['gerente', 'gerentes', 'gerent', 'gerents']],
      ['director', ['director', 'directora', 'directores', 'directoras', 'directors']],
      ['jefe', ['jefe', 'jefa', 'jefes', 'jefas', 'cap', 'caps']],
      ['coordinador', ['coordinador', 'coordinadora', 'coordinadores', 'coordinadoras', 'coordinadors']],
      ['supervisor', ['supervisor', 'supervisora', 'supervisores', 'supervisoras', 'supervisors']],
      [
        'cientifico',
        ['cientifico', 'cientifica', 'cientificos', 'cientificas', 'cientific', 'cientifics', 'cientifiques'],
      ],
      ['investigador', ['investigador', 'investigadora', 'investigadores', 'investigadoras', 'investigadors']],
      ['ingeniero', ['ingeniero', 'ingeniera', 'ingenieros', 'ingenieras', 'enginyer', 'enginyera', 'enginyers']],
    ] as const
  ).flatMap(([clave, formas]) => formas.map((forma) => [formaComun(forma), clave] as const)),
);

export function esGenerica(forma: string): boolean {
  return GENERICAS.has(forma);
}

export function rarezaAjustada(forma: string, rareza: number): number {
  return esGenerica(forma) ? rareza * FACTOR_GENERICA : rareza;
}

export function precisionQueFalta(texto: string): string | undefined {
  const palabras = [...new Set(palabrasDe(texto).map(formaComun))];
  return palabras.length === 1 ? GENERICAS.get(palabras[0] as string) : undefined;
}
