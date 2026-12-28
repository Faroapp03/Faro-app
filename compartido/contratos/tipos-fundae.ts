export type ColectivoFundae =
  | 'asalariados'
  | 'autonomos'
  | 'economia-social'
  | 'administracion-publica'
  | 'desempleados'
  | 'erte';

export interface EdicionFundae {
  id: string;
  especialidad: string;
  nombre: string;
  horas: number;
  nivel_digital: string | null;
  entidad: string;
  preinscripcion: { inicio: string; fin: string };
  colectivos: ColectivoFundae[];
  sector: string;
  programa: string;
}

export interface DatosFundae {
  cita: string;
  consulta: string;
  buscador: string;
  condiciones: string;
  ediciones: EdicionFundae[];
}
