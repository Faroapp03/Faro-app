import './no-coincide.js';
import { COPIA, HUELLAS_DE_LA_COPIA, urlDe } from './catalogo.js';
import { NO_COINCIDEN } from './comprobado.js';
import {
  anotarEscrituraEnLaCopia,
  enTandas,
  escriturasEnLaCopia,
  HuellaQueNoCoincide,
  imprescindiblesDeEstaVersion,
  PETICIONES_A_LA_VEZ,
  reponerLaEntradaDelRecorrido,
  respuestaParaLaCopia,
} from './copia.js';
import { COPIA_DEL_ESTADO, dejarConstancia } from './no-coincide.js';
import { cuadraLaEntradaGuardada, LATIDO_MS } from './paquete.js';

const REPARAR_COPIA = 'REPARAR_COPIA';
const COPIA_REPARADA = 'COPIA_REPARADA';
const PROGRESO_DE_LA_REPARACION = 'PROGRESO_DE_LA_REPARACION';
const SUFIJO_DE_LA_REPARACION = ':reparacion';
const PROVISIONAL_DE_LA_REPARACION = `${COPIA}${SUFIJO_DE_LA_REPARACION}`;

const reparacionesPedidas = /** @type {Map<string, Promise<void>>} */ (new Map());
const reparacionesQueEsperan = /** @type {Map<string, () => void>} */ (new Map());
const reparacionesTerminadas = /** @type {Map<string, { clave: string, respuesta: object }>} */ (new Map());
const reparaciones = { enCurso: false, buenas: 0 };

/**
 * @param {unknown} id
 * @param {() => void} avisar
 * @returns {Promise<{ type: string, id: unknown, ok: boolean, motivo?: string }>}
 */
async function repararCopia(id, avisar) {
  const provisional = PROVISIONAL_DE_LA_REPARACION;
  /** @type {{ type: string, id: unknown, ok: boolean, motivo?: string }} */
  let respuesta = { type: COPIA_REPARADA, id, ok: true };
  let descargada = false;
  try {
    const aReponer = await imprescindiblesDeEstaVersion();
    const enCurso = await caches.open(provisional);
    const yaEstan = await Promise.all(aReponer.map((archivo) => enCurso.match(urlDe(archivo))));
    let avisadoEn = 0;
    const contar = () => {
      avisadoEn = Date.now();
      avisar();
    };
    const sigue = () => Date.now() - avisadoEn >= LATIDO_MS && contar();
    contar();
    const faltan = aReponer.filter((_, indice) => !yaEstan[indice]);
    await enTandas(faltan, PETICIONES_A_LA_VEZ, async (archivo) => {
      await enCurso.put(urlDe(archivo), await respuestaParaLaCopia(archivo, sigue));
      contar();
    });
    descargada = true;
    const copia = await caches.open(COPIA);
    await enTandas(aReponer, PETICIONES_A_LA_VEZ, async (archivo) => {
      await copia.put(urlDe(archivo), /** @type {Response} */ (await enCurso.match(urlDe(archivo))));
    });
    await caches.delete(COPIA_DEL_ESTADO);
    NO_COINCIDEN.clear();
    await reponerLaEntradaDelRecorrido(sigue);
  } catch (error) {
    const noCoincide = error instanceof HuellaQueNoCoincide;
    respuesta = { type: COPIA_REPARADA, id, ok: false, motivo: noCoincide ? 'no-coincide' : 'sin-completar' };
    if (noCoincide) {
      await dejarConstancia(error.archivo);
    }
    console.warn(
      'Faro: no se ha podido reparar la copia sin conexión; lo que no se ha repuesto sigue como estaba.',
      error,
    );
  } finally {
    anotarEscrituraEnLaCopia();
    if (descargada) {
      await caches.delete(provisional);
    }
  }
  return respuesta;
}

/**
 * @param {ExtendableMessageEvent['source']} cliente
 * @param {unknown} id
 * @returns {Promise<void>}
 */
function repararCopiaEnSuTurno(cliente, id) {
  const pagina = cliente && 'id' in cliente ? cliente.id : null;
  const clave = pagina === null ? null : JSON.stringify([pagina, id]);
  const pedida = clave && reparacionesPedidas.get(clave);
  if (pedida) {
    return pedida;
  }
  const terminada = pagina === null ? undefined : reparacionesTerminadas.get(pagina);
  if (terminada && terminada.clave === clave) {
    cliente?.postMessage(terminada.respuesta);
    return Promise.resolve();
  }
  const avisar = () => cliente?.postMessage({ type: PROGRESO_DE_LA_REPARACION, id });
  if (reparaciones.enCurso || reparacionesQueEsperan.size > 0) {
    avisar();
  }
  const buenasAlPedir = reparaciones.buenas;
  const avisarATodas = () => {
    for (const aviso of [avisar, ...reparacionesQueEsperan.values()]) {
      aviso();
    }
  };
  const turno = async () => {
    reparacionesQueEsperan.delete(String(clave));
    reparaciones.enCurso = true;
    try {
      const respuesta =
        reparaciones.buenas > buenasAlPedir
          ? { type: COPIA_REPARADA, id, ok: true }
          : await repararCopia(id, avisarATodas);
      reparaciones.buenas += respuesta.ok ? 1 : 0;
      if (pagina !== null && clave !== null) {
        reparacionesTerminadas.set(pagina, { clave, respuesta });
      }
      cliente?.postMessage(respuesta);
    } finally {
      reparaciones.enCurso = false;
    }
  };
  if (clave) {
    reparacionesQueEsperan.set(clave, avisar);
  }
  const intento = navigator.locks.request(PROVISIONAL_DE_LA_REPARACION, turno);
  if (clave) {
    reparacionesPedidas.set(clave, intento);
    const olvidar = () => reparacionesPedidas.delete(clave);
    void intento.then(olvidar, olvidar);
  }
  return intento;
}

const copiaQueNoEstaEntera = { clave: '' };

async function copiaEnteraYDeEstaVersion() {
  const escrituras = escriturasEnLaCopia.cuenta;
  const imprescindibles = await imprescindiblesDeEstaVersion();
  const clave = JSON.stringify([COPIA, escrituras, imprescindibles]);
  if (copiaQueNoEstaEntera.clave === clave) {
    return false;
  }
  const copia = await caches.open(COPIA);
  for (const archivo of imprescindibles) {
    const guardada = await copia.match(urlDe(archivo));
    const huella = HUELLAS_DE_LA_COPIA.get(urlDe(archivo));
    if (!guardada || (huella && !(await cuadraLaEntradaGuardada(guardada, huella)))) {
      copiaQueNoEstaEntera.clave = clave;
      return false;
    }
  }
  return true;
}

async function borrarLaProvisionalSinUso() {
  try {
    await navigator.locks.request(PROVISIONAL_DE_LA_REPARACION, { ifAvailable: true }, async (cerrojo) => {
      if (cerrojo && (await caches.has(PROVISIONAL_DE_LA_REPARACION)) && (await copiaEnteraYDeEstaVersion())) {
        await caches.delete(PROVISIONAL_DE_LA_REPARACION);
      }
    });
  } catch {}
}

export { borrarLaProvisionalSinUso, REPARAR_COPIA, repararCopiaEnSuTurno };
