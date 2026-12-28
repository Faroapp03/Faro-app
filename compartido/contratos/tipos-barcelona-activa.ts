export interface ActividadCibernarium {
  id: string;
  titulo: string;
  inicio: string;
  fin: string;
  modalidad: 'en-linea' | 'presencial';
  edicion?: EdicionCibernarium;
}

export interface DatosBarcelonaActiva {
  cita: string;
  consulta: string;
  url_ficha: string;
  url_actividad: string;
  ocupaciones: Record<string, string>;
  cibernarium: ActividadCibernarium[];
}

export interface FormacionCibernarium {
  titulo: string;
  enlace: string;
  inicio: string;
  fin: string;
  modalidad: ActividadCibernarium['modalidad'];
  edicion?: EdicionCibernarium;
}

export interface CibernariumDelInforme {
  formaciones: FormacionCibernarium[];
  fuente: string;
  consulta: string;
}

export interface EdicionCibernarium {
  idFuente: string | null;
  identidadInterna: string;
  vinculacion: 'id-edicion-publicado';
  modalidad: 'en-linea' | 'presencial' | 'mixta' | null;
  sincronia: 'a-tu-ritmo' | 'horario-fijo' | null;
  horas: number | null;
  duracionPublicada: string | null;
  idioma: string | null;
  disponibilidad: { desde: string; hasta: string } | null;
  sesiones: { fecha: string; inicioLocal: string | null; finLocal: string | null }[];
  inscripcion: {
    continuaDeclarada: boolean | null;
    apertura: { fecha: string; horaLocal: string | null } | null;
    botonVisible: boolean | null;
    estado: 'abierta' | 'apertura-futura' | null;
  };
  plazas: 'sin-plazas' | null;
  evidencia: {
    url: string;
    observadoUTC: string;
    origenFechaObservacion: 'consulta-http' | 'mtime-captura-previa';
    sha256Captura: string;
    normalizacionFechas: 'intervalo-publicado' | 'ano-del-registro-original';
    localizador: string;
    revisionSha256?: string;
  };
}
