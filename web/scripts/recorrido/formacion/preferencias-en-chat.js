import { crear } from '../../dom.js';
import { escribir } from '../../idioma.js';
import { lista } from '../../lista.js';
import { idiomaActual, resolver, traducible } from '../../textos.js';
import { decirFaro, decirPersona, llevarALaVista } from '../conversacion.js';
import { enfocar } from '../pagina.js';
import { inicioDeAgendaVigente, leerFecha, leerMinutos, respuestaFecha } from './agenda.js';
import { t, tarjetaPreferencia } from './controles-preferencias.js';

/** @import { Parte } from '../../textos.js' */
/** @typedef {{clave:string, vista:HTMLElement, responder:() => Parte|null, falta:string, validar?:() => string|null}} Pregunta */
/** @typedef {Campos['etapa']} Campo */

/** @param {Campo} campo @param {string} falta @returns {Pregunta} */
function elegir(campo, falta) {
  const { id, clave, opciones } = campo;
  const botones = opciones.map(({ rotulo, valor }) => {
    const input = crear('input', { type: 'radio', name: id, value: valor, checked: campo.valor === valor });
    input.addEventListener('change', () => {
      if (input.checked) {
        campo.valor = valor;
      }
    });
    return tarjetaPreferencia(input, rotulo);
  });
  const vista = crear(
    'fieldset',
    { className: 'rc-hoja-grupo' },
    escribir(crear('legend', { className: 'solo-lectores' }), t(clave)),
    crear('div', { className: 'rc-opciones' }, ...botones),
  );
  return { clave, vista, falta, responder: () => opciones.find((o) => o.valor === campo.valor)?.rotulo ?? null };
}

/** @param {{rotulo:Parte,input:HTMLInputElement}[]} opciones */
function enumerarRespuesta(opciones) {
  const elegidas = opciones.filter((opcion) => opcion.input.checked).map((opcion) => resolver(opcion.rotulo));
  return elegidas.length ? lista(elegidas, idiomaActual()) : null;
}

/** @typedef {ReturnType<typeof import('./campos-preferencias.js').camposPreferencias>} Campos */
/** @param {Campos} campos @returns {Pregunta[]} */
function preguntas({ etapa, digital, tareas, modalidad, idiomas, lenguas, requisitos, condiciones, agenda }) {
  const { dias, minutos, fecha } = agenda.vistas;
  return [
    elegir(etapa, 'agenda.falta-preferencias'),
    elegir(digital, 'agenda.falta-preferencias'),
    elegir(tareas, 'tarea'),
    { clave: 'idiomas', vista: lenguas, responder: () => enumerarRespuesta(idiomas), falta: 'idioma.falta' },
    elegir(modalidad, 'modalidad'),
    {
      clave: 'agenda.dias',
      vista: dias,
      responder: () =>
        agenda.dias.every(({ input }) => input.checked) ? t('agenda.todos-los-dias') : enumerarRespuesta(agenda.dias),
      falta: 'agenda.falta-dias',
    },
    {
      clave: 'agenda.minutos',
      vista: minutos,
      responder: () => {
        const numero = leerMinutos(agenda);
        return numero === null ? null : traducible('formacion.agenda.tiempo-elegido', { numero: String(numero) });
      },
      falta: 'agenda.faltan-minutos',
    },
    ...preguntaDeRequisitos(requisitos, condiciones),
    {
      clave: 'agenda.inicio',
      vista: fecha,
      responder: () => respuestaFecha(agenda),
      falta: 'agenda.falta-fecha',
      validar: () => {
        const inicio = leerFecha(agenda);
        return inicio && !inicioDeAgendaVigente({ inicio }, new Date().toISOString()) ? 'agenda.fecha-pasada' : null;
      },
    },
  ];
}

/** @param {Campos['requisitos']} requisitos @param {HTMLElement|null} condiciones @returns {Pregunta[]} */
function preguntaDeRequisitos(requisitos, condiciones) {
  if (!condiciones) {
    return [];
  }
  return [
    {
      clave: 'requisitos',
      vista: condiciones,
      responder: () => enumerarRespuesta(requisitos) ?? t('requisitos.ninguno'),
      falta: 'requisitos',
    },
  ];
}

/** @typedef {(aviso:HTMLElement, boton:HTMLButtonElement, alValidar:()=>void) => void} Enviar */

/** @param {Campos} campos @param {Enviar} alEnviar @param {AbortSignal} signal */
export function preferenciasEnChat(campos, alEnviar, signal) {
  return new PreferenciasEnChat(preguntas(campos), alEnviar, signal).formulario;
}

class PreferenciasEnChat {
  formulario = crear('form', { className: 'rc-hoja-pregunta rc-formacion-chat' });
  aviso = crear('p', { role: 'status' });
  continuar = crear('button', { type: 'submit', className: 'rc-boton-principal' });
  volver = escribir(
    crear('button', { type: 'button', className: 'rc-boton-secundario' }),
    traducible('recorrido.volver'),
  );
  acciones = crear('div', { className: 'rc-acciones' }, this.volver, this.continuar);
  /** @type {{pregunta:HTMLElement,respuesta:HTMLElement}[]} */
  historial = [];
  indice = 0;
  /** @type {HTMLElement|null} */
  ultimaRespuesta = null;

  /** @param {Pregunta[]} pasos @param {Enviar} alEnviar @param {AbortSignal} signal */
  constructor(pasos, alEnviar, signal) {
    this.pasos = pasos;
    this.alEnviar = alEnviar;
    this.mensaje = this.presentar();
    this.formulario.addEventListener(
      'submit',
      (evento) => {
        evento.preventDefault();
        this.responder();
      },
      { signal },
    );
    this.volver.addEventListener('click', () => this.retroceder(), { signal });
  }

  get paso() {
    return /** @type {Pregunta} */ (this.pasos[this.indice]);
  }

  get ultimaPregunta() {
    return this.indice === this.pasos.length - 1;
  }

  presentar() {
    const { clave, vista } = this.paso;
    this.volver.hidden = this.indice === 0;
    this.aviso.textContent = '';
    escribir(this.continuar, this.ultimaPregunta ? t('preparar') : traducible('recorrido.continuar'));
    this.formulario.replaceChildren(vista, this.aviso, this.acciones);
    const turno = decirFaro([t(clave), this.formulario]);
    llevarALaVista(turno, 'start');
    enfocar(/** @type {HTMLElement|null} */ (vista.querySelector('input:checked') ?? vista.querySelector('input')));
    return turno;
  }

  responder() {
    if (this.continuar.disabled) {
      return;
    }
    const respuesta = this.paso.responder();
    const error = this.paso.validar?.();
    if (!respuesta || error) {
      escribir(this.aviso, t(error ?? this.paso.falta));
      return;
    }
    if (this.ultimaPregunta) {
      this.alEnviar(this.aviso, this.continuar, () => {
        this.ultimaRespuesta?.remove();
        this.ultimaRespuesta = decirPersona(respuesta);
      });
      return;
    }
    this.formulario.remove();
    this.historial.push({ pregunta: this.mensaje, respuesta: decirPersona(respuesta) });
    this.indice++;
    this.mensaje = this.presentar();
  }

  retroceder() {
    if (this.continuar.disabled) {
      return;
    }
    const anterior = this.historial.pop();
    if (!anterior) {
      return;
    }
    this.ultimaRespuesta?.remove();
    this.ultimaRespuesta = null;
    this.mensaje.remove();
    anterior.respuesta.remove();
    anterior.pregunta.remove();
    this.indice--;
    this.mensaje = this.presentar();
  }
}
