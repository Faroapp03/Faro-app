import { crear, porId } from '../dom.js';
import { escribir } from '../idioma.js';
import { traducible } from '../textos.js';
import { crearPensamientoEnCurso, decirFaro, decirPersona, llevarALaVista } from './conversacion.js';
import { propuestaEnElChat } from './ocupacion-local.js';
import { enfocar, enfocarAlMostrar, hayPeticionEnCurso } from './pagina.js';

/** @import { Parte } from '../textos.js' */
/** @import { Propuesta } from './ocupacion-local.js' */

/** @typedef {ReturnType<typeof propuestaEnElChat>} PropuestaEnElChat */
/**
 * @typedef {{
 *   responder: (id: string, dicho: Parte, volver?: () => void) => void,
 *   contar: () => void,
 *   buscar: () => void,
 *   prepararVuelta: (recuperar: () => void) => () => void,
 * }} Acciones
 */

/** @type {PropuestaEnElChat['controles']} */
let controlesVigentes = [];

/** @param {boolean} conMarca */
export function retirarPropuesta(conMarca = false) {
  for (const control of controlesVigentes) {
    control.disabled = true;
    if (!conMarca && control instanceof HTMLInputElement && control.type === 'radio') {
      control.checked = false;
    }
  }
  controlesVigentes = [];
}

/** @param {HTMLElement} mensaje @param {PropuestaEnElChat} propuesta */
function activarPropuesta(mensaje, { controles, foco }) {
  controlesVigentes = controles;
  llevarALaVista(mensaje, 'start');
  enfocarAlMostrar(foco);
}

/** @param {HTMLElement} mensaje @param {PropuestaEnElChat} propuesta */
function recuperarPropuesta(mensaje, propuesta) {
  while (mensaje.nextElementSibling) {
    mensaje.nextElementSibling.remove();
  }
  for (const control of propuesta.controles) {
    control.disabled = false;
  }
  activarPropuesta(mensaje, propuesta);
}

/** @typedef {{ texto: Parte, accion: () => void }} Ruta */

/** @param {Ruta[]} rutas @param {() => void} volver */
function crearPanelDeAfinacion(rutas, volver) {
  const leyenda = escribir(
    crear('legend', { className: 'solo-lectores' }),
    traducible('recorrido.ocupacion.otras-respuestas'),
  );
  const grupo = crear('fieldset', { className: 'rc-grupo rc-opciones' }, leyenda);
  const radios = rutas.map(({ texto }) => {
    const radio = crear('input', { type: 'radio', name: 'afinar-ocupacion' });
    grupo.append(crear('label', { className: 'rc-opcion' }, radio, escribir(crear('strong'), texto)));
    return radio;
  });
  const continuar = escribir(
    crear('button', { type: 'submit', className: 'rc-boton-principal', disabled: true }),
    traducible('recorrido.continuar'),
  );
  const atras = escribir(
    crear('button', { type: 'button', className: 'rc-boton-secundario' }),
    traducible('recorrido.volver'),
  );
  atras.addEventListener('click', volver);
  grupo.addEventListener('change', () => {
    continuar.disabled = !radios.some((radio) => radio.checked);
  });
  const panel = crear(
    'form',
    { className: 'rc-tarjeta rc-panel-afinacion', autocomplete: 'off' },
    escribir(crear('h3'), traducible('recorrido.ocupacion.como-seguir')),
    grupo,
    crear('div', { className: 'rc-acciones' }, atras, continuar),
  );
  panel.addEventListener('submit', (evento) => {
    evento.preventDefault();
    rutas[radios.findIndex((radio) => radio.checked)]?.accion();
  });
  return { panel, foco: radios[0] };
}

/** @param {Ruta[]} rutas @param {() => void} volver */
function presentarAfinacion(rutas, volver) {
  const { panel, foco } = crearPanelDeAfinacion(rutas, volver);
  retirarPropuesta();
  decirPersona(traducible('recorrido.ocupacion.ninguna'));
  const pasos = ['recorrido.pensamiento.paso.revisar-eleccion', 'recorrido.pensamiento.paso.preparar-salidas'];
  const pensamiento = crearPensamientoEnCurso(
    pasos.map((paso) => traducible(paso)),
    {
      alAparecer: () => {
        if (panel.isConnected) {
          llevarALaVista(mensaje, 'start');
          enfocar(foco);
        }
      },
    },
  );
  const mensaje = decirFaro([pensamiento, traducible('recorrido.ocupacion.ninguna-entendido')]);
  const contenedor = porId('sugerencias');
  contenedor.replaceChildren(panel);
  contenedor.hidden = false;
}

/** @param {Propuesta} paso @param {Acciones} acciones */
export function presentarPropuesta(paso, { responder, contar, buscar, prepararVuelta }) {
  const propuesta = propuestaEnElChat(paso, {
    responder: (id, dicho) => {
      if (id === 'ninguna' && !hayPeticionEnCurso()) {
        const preguntar = traducible('recorrido.ocupacion.mas-preguntas');
        const preguntas = !paso.local && paso.opciones.some((opcion) => opcion.id === 'no');
        const marcada = propuesta.controles
          .filter((control) => control instanceof HTMLInputElement)
          .find((control) => control.type === 'radio' && control.checked);
        return presentarAfinacion(
          [
            ...(preguntas ? [{ texto: preguntar, accion: () => responder('no', preguntar) }] : []),
            { texto: traducible('recorrido.ocupacion.contar'), accion: contar },
            { texto: traducible('recorrido.ocupacion.buscar'), accion: buscar },
          ],
          prepararVuelta(() => {
            if (marcada) {
              marcada.checked = true;
            }
            recuperarPropuesta(mensaje, propuesta);
          }),
        );
      }
      const volver = id === 'parecida' ? prepararVuelta(() => recuperarPropuesta(mensaje, propuesta)) : undefined;
      responder(id, dicho, volver);
    },
  });
  const mensaje = decirFaro(propuesta.partes);
  activarPropuesta(mensaje, propuesta);
}
