import {
  type Atributos,
  CLASIFICADOR_EN_LA_PANTALLA,
  cargarDesdeContenedor,
  clasificadorDesdeContenedor,
  comprobarAtributos,
  prepararBuscador,
  usarClasificador,
  usarVectores,
  VECTORES_EN_LA_PANTALLA,
} from '../../../motores/ocupaciones/src/index.ts';
import atributosDelPaquete from '../../../motores/ocupaciones/src/recorrido/preguntas/atributos.json' with {
  type: 'json',
};
import { crearPeticionLocal, type PeticionLocal } from '../../api/cuerpo-local.ts';
import { inicioDelTramo, MEDIDAS, medirTramo } from '../../comun/marcas-de-tiempo.ts';
import type { DatosGlobales } from '../../datos-globales/datos.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';
import type { SecretoDeFirma } from '../../seguridad/firma.ts';
import { ARCHIVOS_EXTRA_DEL_PAQUETE, PARTES, PARTES_DEL_PRIMER_ANALISIS } from '../archivos-del-paquete.ts';
import { motorDeCursos } from '../motor-de-cursos.ts';
import { crearApiLocal } from './api-local.ts';
import { crearEsperaDeLosExtras, ESPERA_MAXIMA_DE_LOS_EXTRAS_MS } from './espera-de-los-extras.ts';
import { formacionAcreditada } from './formacion-acreditada.ts';
import { cargarPaquete, leerExtraDelPaquete } from './paquete.ts';
import { type CrearWorkerDeCursos, crearPuertaDeCursosWeb } from './puerta-de-cursos.ts';
import { RUTA_FORMACION, responderFormacionLocal } from './ruta-formacion.ts';
import { esPeticionDePaso, esPeticionLocal, responderLocal } from './ruta-local.ts';

export { cargarPaquete } from './paquete.ts';

export interface MotorLocal {
  readonly datos: Datos;
  readonly version: string;
  readonly responder: (peticion: PeticionLocal) => Promise<Response>;
  readonly necesitaElResto: (url: string) => boolean;
  readonly completar: () => Promise<void>;
}

const PARTES_DEL_RESTO = PARTES.filter((parte) => !PARTES_DEL_PRIMER_ANALISIS.includes(parte));

function bastaElPrimerAnalisis(url: string): boolean {
  return esPeticionLocal(url) || new URL(url).pathname === RUTA_FORMACION;
}

export interface OpcionesMotorLocal {
  readonly datosGlobales?: DatosGlobales | null;
  readonly secretoFirma?: SecretoDeFirma;
  readonly trabajadorDeCursos?: CrearWorkerDeCursos;
}

export async function crearMotorLocal(
  base: URL,
  { secretoFirma, datosGlobales, trabajadorDeCursos }: OpcionesMotorLocal = {},
): Promise<MotorLocal> {
  const { datos, version } = await cargarPaquete(base, { partes: PARTES_DEL_PRIMER_ANALISIS });
  const seleccionFormacion = formacionAcreditada(new URL('../../', base));
  const puertaDeCursos = trabajadorDeCursos === undefined ? motorDeCursos : crearPuertaDeCursosWeb(trabajadorDeCursos);
  prepararElIndice(datos);
  const resto = cargaDelResto(base, datos, version, () =>
    crearApiLocal({
      datos,
      ...(datosGlobales === undefined ? {} : { datosGlobales }),
      ...(secretoFirma === undefined ? {} : { secretoFirma }),
      motorDeCursos: puertaDeCursos,
    }),
  );
  let atributos: Atributos | null = null;
  const losAtributos = (): Atributos => {
    atributos ??= comprobarAtributos(atributosDelPaquete);
    return atributos;
  };
  const losExtras = cargarLosExtras(base);
  return {
    datos,
    version,
    necesitaElResto: (url) => !(resto.completo() || bastaElPrimerAnalisis(url)),
    completar: async () => {
      await resto.laApi();
    },
    responder: async (peticion) => {
      if (new URL(peticion.url).pathname === RUTA_FORMACION) {
        return responderFormacionLocal(peticion, seleccionFormacion);
      }
      if (esPeticionLocal(peticion.url)) {
        if (esPeticionDePaso(peticion.url) && !(await extrasMedidos(losExtras))) {
          console.warn(
            'Faro: la IA del recorrido aún no ha cargado; este paso sigue sin ella y lo dice en la pantalla.',
          );
        }
        return responderLocal(datos, losAtributos, peticion);
      }
      const responderApi = await resto.laApi();
      return responderApi(crearPeticionLocal(peticion));
    },
  };
}

function cargarLosExtras(base: URL): () => Promise<boolean> {
  const vectores = VECTORES_EN_LA_PANTALLA
    ? cargarExtra(base, ARCHIVOS_EXTRA_DEL_PAQUETE.vectoresMovil, cargarDesdeContenedor).then(usarVectores)
    : Promise.resolve();
  const clasificador = CLASIFICADOR_EN_LA_PANTALLA
    ? cargarExtra(base, ARCHIVOS_EXTRA_DEL_PAQUETE.clasificadorMovil, clasificadorDesdeContenedor).then(
        usarClasificador,
      )
    : Promise.resolve();
  return crearEsperaDeLosExtras([vectores, clasificador], ESPERA_MAXIMA_DE_LOS_EXTRAS_MS);
}

function prepararElIndice(datos: Datos): void {
  const inicio = inicioDelTramo();
  prepararBuscador(datos);
  medirTramo(MEDIDAS.inicializacion, inicio);
}

type ApiLocal = Awaited<ReturnType<typeof crearApiLocal>>;

function cargaDelResto(base: URL, datos: Datos, version: string, crearApi: () => Promise<ApiLocal>) {
  let api: Promise<ApiLocal> | null = null;
  let completo = false;
  const laApi = (): Promise<ApiLocal> => {
    api ??= cargarPaquete(base, { partes: PARTES_DEL_RESTO, en: datos })
      .then(async (cargado) => {
        if (cargado.version !== version) {
          throw new Error('El resto del paquete no es de la versión con que arrancó el motor');
        }
        const inicio = inicioDelTramo();
        const creada = await crearApi();
        medirTramo(MEDIDAS.inicializacion, inicio);
        completo = true;
        return creada;
      })
      .catch((error: unknown) => {
        api = null;
        throw error;
      });
    return api;
  };
  return { laApi, completo: () => completo };
}

async function extrasMedidos(losExtras: () => Promise<boolean>): Promise<boolean> {
  const inicio = inicioDelTramo();
  const terminados = await losExtras();
  medirTramo(MEDIDAS.esperaDeLosExtras, inicio);
  return terminados;
}

const SIN_EL_EXTRA = 'el recorrido sigue sin él y lo dice en la pantalla';

async function cargarExtra<T>(
  base: URL,
  archivo: string,
  cargar: (contenedor: unknown) => T | Promise<T>,
  sinEl = SIN_EL_EXTRA,
) {
  try {
    const contenedor = await leerExtraDelPaquete(base, archivo);
    if (contenedor !== null) {
      const inicio = inicioDelTramo();
      const cargado = await cargar(contenedor);
      medirTramo(MEDIDAS.prepararExtra, inicio, { archivo });
      return cargado;
    }
    console.warn(`Faro: el paquete no trae ${archivo}; ${sinEl}.`);
  } catch (error) {
    console.warn(`Faro: no se ha podido cargar ${archivo}; ${sinEl}.`, error);
  }
  return null;
}
