export { DENOMINACIONES_DE_DICCIONARIO } from './busqueda/denominaciones-de-diccionario.ts';
export type { BusquedaCompleta, Candidata } from './busqueda/ocupaciones.ts';
export {
  buscarConTodo,
  buscarEnElRelato,
  buscarOcupaciones,
  prepararBuscador,
  textoComoEnEsco,
} from './busqueda/ocupaciones.ts';
export { clasificadorDesdeContenedor } from './recorrido/fusion/clasificador-movil.ts';
export type { VectoresMovil } from './recorrido/fusion/vectores-movil.ts';
export { ARCHIVOS_DE_VECTORES, cargarDesdeContenedor, cargarVectores } from './recorrido/fusion/vectores-movil.ts';
export { avisoDeModeracion } from './recorrido/pantalla/moderacion.ts';
export {
  CLASIFICADOR_EN_LA_PANTALLA,
  estadoDeLaIa,
  usarClasificador,
  usarVectores,
  VECTORES_EN_LA_PANTALLA,
} from './recorrido/pantalla/previa-fusion.ts';
export {
  buscarAMano,
  enlazar,
  familias,
  gruposDeFamilia,
  pasoDePantalla,
  resultado,
  tareasDelGrupo,
} from './recorrido/pantalla/servicio.ts';
export { comprobarAtributos } from './recorrido/preguntas/atributos.ts';
export { MAX_RESPUESTAS_DEL_RECORRIDO } from './recorrido/preguntas/motor.ts';
export type { Atributos, Respuesta } from './recorrido/preguntas/tipos.ts';
