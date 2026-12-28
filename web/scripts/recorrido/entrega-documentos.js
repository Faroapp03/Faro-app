import { crear } from '../dom.js';
import { escribir } from '../idioma.js';
import { qrDelDocumento } from '../otro-dispositivo/dialogo.js';
import { codificarHoja } from '../otro-dispositivo/formato-hoja.js';
import { conVersiones } from '../textos.js';
import { estado } from './estado.js';

const EDICION = {
  informe: conVersiones({ es: 'Trabajo e IA', ca: 'Feina i IA' }),
  plan: conVersiones({ es: 'Aprendizaje', ca: 'Aprenentatge' }),
};

/**
 * @param {HTMLElement} tarjeta
 * @param {'informe'|'plan'} tipo
 */
export function presentarDocumento(tarjeta, tipo) {
  tarjeta.classList.add('rc-documento-entrega');
  tarjeta.querySelector('.rc-doc-vista')?.remove();
  tarjeta.querySelector('.rc-doc-icono')?.remove();
  tarjeta
    .querySelector('.rc-doc-cabeza')
    ?.prepend(
      crear('span', { className: 'rc-doc-numero', textContent: tipo === 'informe' ? '01' : '02', ariaHidden: 'true' }),
    );
  tarjeta.prepend(
    crear(
      'div',
      { className: `rc-doc-portada rc-doc-portada-${tipo}`, ariaHidden: 'true' },
      crear('span', { className: 'rc-doc-marca', textContent: 'FARO' }),
      crear('span', { className: 'rc-doc-signo', textContent: tipo === 'informe' ? 'IA' : '+' }),
      escribir(crear('span', { className: 'rc-doc-edicion' }), EDICION[tipo]),
    ),
  );
  const plan = estado.hojaDeRuta?.plan;
  const qr =
    tipo === 'informe'
      ? qrDelDocumento(tipo)
      : plan && tarjeta.querySelector('.rc-doc-acciones') && qrDelDocumento(tipo, codificarHoja(plan));
  if (qr) {
    tarjeta.classList.add('rc-documento-con-qr');
    tarjeta.append(qr);
  }
  return tarjeta;
}
