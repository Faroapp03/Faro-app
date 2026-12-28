import { crear } from '../scripts/dom.js';
import { texto } from '../scripts/textos.js';
import { descargar, lineaCsv, textoPregunta, textoValor } from './archivos-piloto.js';
import { confirmarCambio } from './confirmacion-cambios.js';
import { detalleRecuento } from './vista-encuesta-resultados.js';

/** @typedef {import('./cliente-encuesta.js').RecuentoTipo} RecuentoTipo */
/** @typedef {ReturnType<typeof import('./cliente.js').crearClientePanel>} ClientePanel */
const t = (/** @type {string} */ clave) => texto(`panel.piloto.abierta.${clave}`);

/** @param {RecuentoTipo} recuento */
export function csvDeEncuestaAbierta(recuento) {
  const filas = [
    ['pregunta', 'opcion', t('pregunta'), t('opcion'), t('recuento'), t('base')],
    ['total', '', t('total'), '', recuento.respuestas, ''],
  ];
  for (const [pregunta, dato] of Object.entries(recuento.preguntas)) {
    for (const [valor, cantidad] of Object.entries(dato.valores)) {
      filas.push([pregunta, valor, textoPregunta(pregunta), textoValor(pregunta, valor), cantidad, dato.denominador]);
    }
  }
  return `\uFEFF${filas.map(lineaCsv).join('\r\n')}\r\n`;
}

/** @param {HTMLElement} contenedor */
function elementos(contenedor) {
  const titulo = crear('h3', { id: 'titulo-encuesta-abierta' });
  const intro = crear('p');
  const consultar = crear('button', { type: 'button', className: 'secundario' });
  const csv = crear('button', { type: 'button', hidden: true });
  const interruptor = crear('input', { type: 'checkbox', id: 'encuesta-abierta-visible', disabled: true });
  const etiqueta = crear('span');
  const estadoWeb = crear('p', { id: 'encuesta-abierta-estado', className: 'ayuda' });
  interruptor.setAttribute('aria-describedby', estadoWeb.id);
  const reiniciar = crear('button', { type: 'button', className: 'secundario', disabled: true });
  const aviso = crear('p');
  aviso.setAttribute('role', 'status');
  const detalle = crear('div');
  const raiz = crear(
    'section',
    { className: 'tarjeta', hidden: true },
    titulo,
    intro,
    crear('label', { className: 'interruptor', htmlFor: interruptor.id }, etiqueta, interruptor),
    estadoWeb,
    crear('div', { className: 'acciones' }, consultar, csv, reiniciar),
    aviso,
    detalle,
  );
  raiz.setAttribute('aria-labelledby', titulo.id);
  contenedor.parentElement?.append(raiz);
  return { titulo, intro, consultar, csv, aviso, detalle, raiz, interruptor, etiqueta, estadoWeb, reiniciar };
}

class VistaEncuestaAbierta {
  #v;
  #cliente;
  #disponible = false;
  #ocupada = false;
  #revision = 0;
  /** @type {RecuentoTipo|null} */
  #recuento = null;
  /** @type {import('../../src/encuesta/contrato-abierta.ts').ControlAbierta|null} */
  #control = null;
  /** @type {'cargando'|'error'|'conflicto'|'reiniciada'|null} */
  #estado = null;

  /** @param {() => ClientePanel} cliente @param {HTMLElement} contenedor */
  constructor(cliente, contenedor) {
    this.#cliente = cliente;
    this.#v = elementos(contenedor);
    this.#v.consultar.addEventListener('click', () => void this.#operar());
    this.#v.interruptor.addEventListener('change', () => {
      void this.#operar(this.#v.interruptor.checked ? 'reanudar' : 'pausar');
    });
    this.#v.reiniciar.addEventListener('click', () => {
      if (confirmarCambio(t('confirmar-reinicio'))) {
        void this.#operar('reiniciar');
      }
    });
    this.#v.csv.addEventListener('click', () => {
      if (this.#disponible && this.#recuento?.respuestas) {
        descargar(csvDeEncuestaAbierta(this.#recuento), 'faro-encuesta-abierta.csv', 'text/csv;charset=utf-8');
      }
    });
  }

  traducir() {
    const { titulo, intro, consultar, csv, aviso, detalle } = this.#v;
    const recuento = this.#recuento;
    const estado = this.#estado ?? (recuento?.respuestas === 0 ? 'sin-grupo' : null);
    titulo.textContent = t('titulo');
    intro.textContent = t('intro');
    consultar.textContent = t('consultar');
    consultar.disabled = !this.#disponible || this.#ocupada;
    csv.textContent = t('csv');
    csv.hidden = !recuento?.respuestas;
    csv.disabled = consultar.disabled;
    aviso.textContent = estado ? t(estado) : '';
    this.#pintarControles();
    detalle.replaceChildren(
      ...(recuento?.respuestas
        ? [
            crear('p', { textContent: texto('panel.piloto.respuestas', { n: recuento.respuestas }) }),
            ...detalleRecuento('participante', recuento),
          ]
        : []),
    );
  }

  #pintarControles() {
    const { interruptor, etiqueta, estadoWeb, reiniciar } = this.#v;
    const control = this.#control;
    const bloqueados = !this.#disponible || this.#ocupada || control === null;
    etiqueta.textContent = t('interruptor');
    interruptor.checked = control?.habilitada === true;
    interruptor.disabled = bloqueados;
    reiniciar.textContent = t('reiniciar');
    reiniciar.disabled = bloqueados;
    let estado = control?.habilitada ? 'visible' : 'oculta';
    if (this.#recuento === null) {
      estado = control ? 'anterior' : 'sin-estado';
    }
    estadoWeb.textContent = t(estado);
  }

  /** @param {import('../../src/encuesta/contrato-abierta.ts').CambioAbierta['accion']} [accion] */
  async #operar(accion) {
    if (!this.#disponible || this.#ocupada || (accion && !this.#control)) {
      return;
    }
    const revision = ++this.#revision;
    const control = this.#control;
    this.#ocupada = true;
    this.#estado = 'cargando';
    this.traducir();
    const leido =
      accion && control
        ? await this.#cliente().cambiarEncuestaAbierta({ accion, revisionEsperada: control.revision })
        : await this.#cliente().consultarEncuestaAbierta();
    if (revision !== this.#revision) {
      return;
    }
    this.#ocupada = false;
    this.#recibir(leido, accion);
    this.traducir();
  }

  /**
   * @param {Awaited<ReturnType<ClientePanel['consultarEncuestaAbierta']>>} leido
   * @param {import('../../src/encuesta/contrato-abierta.ts').CambioAbierta['accion']} [accion]
   */
  #recibir(leido, accion) {
    if (!leido || !('abierta' in leido)) {
      this.#estado = 'error';
      return;
    }
    this.#recuento = leido.abierta;
    this.#control = leido.control;
    this.#estado = accion === 'reiniciar' ? 'reiniciada' : null;
    if (leido.estado === 'conflicto') {
      this.#estado = 'conflicto';
    }
  }

  retirar() {
    this.#revision += 1;
    this.#disponible = false;
    this.#ocupada = false;
    this.#estado = null;
    this.#recuento = null;
    this.#control = null;
    this.#v.raiz.hidden = true;
    this.traducir();
  }

  /** @param {import('./cliente.js').EstadoClientePanel} sesion @param {boolean} sinConexion */
  mostrar(sesion, sinConexion) {
    if (sesion.estado !== 'activa') {
      this.retirar();
      return;
    }
    this.#disponible = !sinConexion;
    this.#v.raiz.hidden = false;
    this.traducir();
  }
}

/** @param {() => ClientePanel} cliente @param {HTMLElement} contenedor */
export function crearVistaEncuestaAbierta(cliente, contenedor) {
  return new VistaEncuestaAbierta(cliente, contenedor);
}
