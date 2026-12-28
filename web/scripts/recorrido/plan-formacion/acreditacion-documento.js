import { crear } from '../../dom.js';
import { fechaDelPlan, textoDocumento } from './textos-documento.js';

/** @import { AcreditacionPlan, PlanElegido } from './contrato.js' */
/** @typedef {(clave: Parameters<typeof textoDocumento>[1]) => string} Texto */
const TRAMITE = {
  es: 'https://tramits.gencat.cat/es/tramits/tramits-temes/21900_Acreditat',
  ca: 'https://tramits.gencat.cat/ca/tramits/tramits-temes/21900_Acreditat',
};
const BUSCADOR = 'https://fp.gencat.cat/ca/detalls/article/Cercador-de-Punts-dInformacio-i-Orientacio-professionals';
const NUMERO_TRAMITE = '21900';

/** @param {string} href @param {string} texto @param {string} [className] */
function enlace(href, texto, className = '') {
  return crear('a', { href, target: '_blank', rel: 'noopener noreferrer', className }, texto);
}

/** @param {AcreditacionPlan | undefined | null} opcion @param {Texto} t */
function cuerpo(opcion, t) {
  return crear(
    'div',
    { className: 'pe-acreditacion-cuerpo' },
    crear('h3', {}, t('acreditacion')),
    ...(opcion
      ? [
          crear(
            'p',
            { className: 'pe-acreditacion-identidad' },
            crear('strong', {}, opcion.nombre),
            ` · ${opcion.codigo} · ${t('acreditacionNivel')} ${opcion.nivel}`,
            opcion.relacion === 'grupo' ? ` · ${t('acreditacionGrupo')}` : '',
          ),
        ]
      : []),
    crear('p', { className: 'pe-acreditacion-descripcion' }, t('acreditacionDescripcion')),
    crear(
      'dl',
      { className: 'pe-acreditacion-datos' },
      crear('dt', {}, t('acreditacionEtiquetaTramite')),
      crear('dd', { lang: 'ca' }, t('acreditacionTramite')),
      crear('dt', {}, t('acreditacionEtiquetaSolicitud')),
      crear('dd', {}, t('acreditacionSolicitud')),
      crear('dt', {}, t('acreditacionEtiquetaOrientacion')),
      crear(
        'dd',
        {},
        `${t('acreditacionOrientacionBuscar')} `,
        enlace(BUSCADOR, t('acreditacionPunto')),
        ' en fp.gencat.cat.',
        opcion ? ` ${t('acreditacionIndicar')} ${opcion.codigo}.` : '',
      ),
    ),
  );
}

/**
 * @param {string} tramite
 * @param {Texto} t
 */
function panelDelTramite(tramite, t) {
  return crear(
    'aside',
    { className: 'pe-acreditacion-tramite' },
    crear('span', { className: 'pe-acreditacion-etiqueta' }, t('acreditacionTramiteGeneralitat')),
    crear('strong', { className: 'pe-acreditacion-numero' }, NUMERO_TRAMITE),
    crear('span', {}, 'tramits.gencat.cat'),
    enlace(tramite, t('acreditacionAbrirTramite'), 'pe-acreditacion-abrir'),
  );
}

/** @param {PlanElegido} plan @returns {HTMLElement[]} */
export function bloqueDeAcreditacion(plan) {
  const opcion = plan.acreditacion;
  /** @type {Texto} */
  const t = (clave) => textoDocumento(plan.idioma, clave);
  return [
    crear(
      'section',
      { className: 'pe-acreditacion', lang: plan.idioma },
      cuerpo(opcion, t),
      panelDelTramite(opcion?.tramite ?? TRAMITE[plan.idioma], t),
      ...(opcion
        ? [
            crear(
              'small',
              { className: 'pe-acreditacion-fuente' },
              `${t('comprobado')} el ${fechaDelPlan(opcion.comprobado, plan.idioma)} · `,
              enlace(opcion.enlaceBoe, t('acreditacionNorma')),
            ),
          ]
        : []),
    ),
  ];
}
