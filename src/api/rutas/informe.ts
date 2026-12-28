import type { FormacionDelInforme } from '../../../motores/cursos/src/index.ts';
import { ESTADO_HTTP } from '../../comun/estados-http.ts';
import { IDIOMA_POR_DEFECTO, type Idioma } from '../../comun/idioma.ts';
import { CAMPO_FIRMAS_NO_VALIDAS } from '../../comun/protocolo-web.ts';
import { RelojAtrasado } from '../../comun/reloj-atrasado.ts';
import { esDiaReal } from '../../comun/tiempo.ts';
import { primerDiaPosibleDelDispositivo } from '../../dominio/fecha-de-los-datos.ts';
import {
  comprobarEntradaInforme,
  construirInforme,
  type OpcionesInforme,
  peticionDeFormacion,
} from '../../dominio/informe.ts';
import { construirInformeBreve } from '../../dominio/informe-breve.ts';
import { resolverOcupacion } from '../../dominio/ocupacion-confirmada.ts';
import { comprobarReferenciaOit, prepararEstimacionesParaInforme } from '../../dominio/tareas.ts';
import type { Entrada } from '../../dominio/tipos-entrada.ts';
import type { Informe } from '../../dominio/tipos-informe.ts';
import type { InformeBreve } from '../../dominio/tipos-informe-breve.ts';
import type { Datos } from '../../dominio/tipos-paquete.ts';
import type { PuertaDelMotor } from '../../plataforma/motor-de-cursos.ts';
import { renderizarInformeBreve } from '../../presentacion/informe-breve.ts';
import { type ContextoApi, type ManejadorRuta, responder, responderUnProblema } from '../contexto-api.ts';
import { ESQUEMA_INFORME } from '../esquemas.ts';
import { ambitoDe, contenidoFirmado } from '../estimacion-firmada.ts';
import { leerCuerpoJson, problema, SolicitudInvalida } from '../http.ts';
import { type LoQueSeCita, loQueSeCita } from '../textos-de-la-persona.ts';

const FIRMA_NO_VALIDA = 'una estimación no la ha emitido Faro para esta tarea, o ha caducado: vuelve a pedirla';

function exigirFechaNoAnteriorALosDatos(fecha: string, datos: Datos): void {
  const primerDia = primerDiaPosibleDelDispositivo(datos);
  if (primerDia !== null && fecha < primerDia) {
    throw new RelojAtrasado('La fecha del informe es anterior a la de los datos');
  }
}

async function tareasConFirmaNoValida(contexto: ContextoApi, entrada: Entrada): Promise<string[]> {
  const ambito = ambitoDe(resolverOcupacion(contexto.datos, entrada));
  const conEstimacion = entrada.tareas.filter((tarea) => tarea.estimacion);
  const validas = await Promise.all(
    conEstimacion.map((tarea) =>
      tarea.estimacion
        ? contexto.firmador.comprobar(contenidoFirmado(ambito, tarea.texto, tarea.estimacion), tarea.estimacion.firma)
        : true,
    ),
  );
  return conEstimacion.filter((_, posicion) => !validas[posicion]).map((tarea) => tarea.id);
}

async function citarEntrada(
  contexto: ContextoApi,
  { entrada, idioma }: { entrada: Entrada; idioma: Idioma },
): Promise<LoQueSeCita> {
  const ocupacion = comprobarEntradaInforme(entrada, contexto.datos);
  for (const tarea of entrada.tareas) {
    if (tarea.referencia) {
      comprobarReferenciaOit({ datos: contexto.datos, ocupacion }, tarea, tarea.referencia);
    }
  }
  return loQueSeCita(entrada, idioma);
}

function enSuFormato(
  resultado: Informe,
  datos: Datos,
  formato: string | null,
): { breve?: InformeBreve; html?: string } {
  if (formato === 'html' || formato === 'breve') {
    const breve = construirInformeBreve(resultado, datos);
    const html = renderizarInformeBreve(breve, resultado, { incrustado: true, conMarca: formato === 'html' });
    return formato === 'breve' ? { breve, html } : { html };
  }
  return {};
}

function avisarSinMotor(motivo: string): void {
  console.warn(`Faro: el informe sale sin formación; el motor de cursos no está disponible (${motivo}).`);
}

async function formacionPorLaPuerta(
  puerta: PuertaDelMotor,
  datos: Datos,
  peticion: ReturnType<typeof peticionDeFormacion>,
): Promise<FormacionDelInforme | null> {
  const resultado = await puerta.operar('formacionDelInforme', [peticion], { datos });
  if (!resultado.disponible) {
    avisarSinMotor(resultado.motivo);
    return null;
  }
  return resultado.valor;
}

async function informeConSuFormacion(
  puerta: PuertaDelMotor,
  datos: Datos,
  entrada: Entrada,
  opciones: OpcionesInforme,
): Promise<Informe> {
  const formacion = await formacionPorLaPuerta(puerta, datos, peticionDeFormacion(entrada, datos, opciones));
  return construirInforme(entrada, datos, { ...opciones, formacion });
}

async function informeConLaPuerta(
  puerta: PuertaDelMotor,
  contexto: ContextoApi,
  peticion: Request,
  { formato, comprobarReloj }: { formato: string | null; comprobarReloj: boolean },
): Promise<Response> {
  const { idioma = IDIOMA_POR_DEFECTO, ...leida } = await leerCuerpoJson(
    peticion,
    ESQUEMA_INFORME,
    'los datos del informe no tienen el formato esperado',
  );
  const entrada = contexto.caminoAMano ? leida : { ...leida, sinIa: undefined };
  if (!esDiaReal(entrada.fecha)) {
    throw new SolicitudInvalida('la fecha no es válida');
  }
  if (comprobarReloj) {
    exigirFechaNoAnteriorALosDatos(entrada.fecha, contexto.datos);
  }
  const sinFirmaValida = await tareasConFirmaNoValida(contexto, entrada);
  if (sinFirmaValida.length) {
    return responderUnProblema(
      contexto,
      peticion,
      problema(ESTADO_HTTP.solicitudIncorrecta, 'firma_no_valida', FIRMA_NO_VALIDA, {
        error: FIRMA_NO_VALIDA,
        [CAMPO_FIRMAS_NO_VALIDAS]: sinFirmaValida,
      }),
    );
  }
  const { entrada: citada, avisos } = await citarEntrada(contexto, { entrada, idioma });
  const { entrada: preparada, tareasSinEstimacion } = prepararEstimacionesParaInforme(citada);
  const { politica, oferta } = contexto;
  const opciones: OpcionesInforme = { idioma, politica, oferta, tareasSinEstimacion };
  const resultado =
    formato === 'breve'
      ? construirInforme(preparada, contexto.datos, { ...opciones, formacion: null })
      : await informeConSuFormacion(puerta, contexto.datos, preparada, opciones);
  return responder(contexto, peticion, ESTADO_HTTP.correcto, {
    informe: resultado,
    ...enSuFormato(resultado, contexto.datos, formato),
    avisos,
  });
}

export const informe: ManejadorRuta = async (contexto, peticion, url) => {
  const formato = url.searchParams.get('formato');
  if (formato !== null && formato !== 'html' && formato !== 'breve') {
    throw new SolicitudInvalida('formato solo admite los valores html y breve');
  }
  const reloj = url.searchParams.get('reloj');
  if (reloj !== null && reloj !== 'dispositivo') {
    throw new SolicitudInvalida('reloj solo admite el valor dispositivo');
  }
  const comprobarReloj = formato !== 'breve' || reloj === 'dispositivo';
  return informeConLaPuerta(contexto.motorDeCursos, contexto, peticion, { formato, comprobarReloj });
};
