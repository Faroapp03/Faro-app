import { INDICADORES as ID } from './capitulos.js';
import { numeroEscrito } from './cifras.js';
import {
  CIEN,
  comoEstanEllas,
  DIRECCION,
  euros,
  GRUPOS_CON_MAS_BRECHA,
  HOMBRES,
  MARGEN,
  MUJERES,
  pct,
  pct0,
  t,
  ultimo,
} from './diapositivas-piezas.js';
import { cuadroSinoptico, partesDeCien, reparto } from './graficos-diapositiva.js';
import { nombreDelGrupo } from './trabajo.js';

/**
 * @import { DatosGlobales, Valor } from './datos.js'
 * @import { Exposicion, Mujeres, ResumenTrabajo, Salarios } from './trabajo.js'
 * @import { Parte } from '../textos.js'
 * @import { Diapositiva, Prueba } from './diapositivas-piezas.js'
 * @typedef {{clave: string, ambito: Parte, mujeres: number, hombres: number, escribir: (valor: number) => string,
 * diferencia?: Parte}} FilaDeLaBrecha
 */

/**
 * @param {FilaDeLaBrecha} fila
 */
function filaDeLaBrecha({ clave, ambito, mujeres, hombres, escribir, diferencia }) {
  const ellas = comoEstanEllas(mujeres, hombres);
  return {
    indicador: t(`brecha.fila.${clave}`),
    ambito,
    mujeres,
    hombres,
    escribir,
    diferencia: diferencia ?? t('brecha.puntos', { cifra: numeroEscrito(Math.abs(mujeres - hombres)) }),
    lectura: t(ellas === 'igual' ? 'brecha.lectura.igual' : `brecha.lectura.${clave}.${ellas}`),
  };
}

/**
 * @param {{x: Exposicion, s: Salarios, brechaSalarial: number}} resumen
 * @param {{m: Valor, h: Valor, mt: Valor, ht: Valor}} uso
 */
function filasDeLaBrecha({ x, s, brechaSalarial }, { m, h, mt, ht }) {
  return [
    filaDeLaBrecha({
      clave: 'expuestas',
      ambito: t('brecha.ambito.cambra'),
      mujeres: x.mujeres,
      hombres: x.hombres,
      escribir: pct0,
    }),
    filaDeLaBrecha({
      clave: 'usan',
      ambito: t('brecha.ambito.idescat', { anio: m.anio }),
      mujeres: m.valor,
      hombres: h.valor,
      escribir: pct,
    }),
    filaDeLaBrecha({
      clave: 'trabajo',
      ambito: t('brecha.ambito.idescat', { anio: mt.anio }),
      mujeres: mt.valor,
      hombres: ht.valor,
      escribir: pct,
    }),
    filaDeLaBrecha({
      clave: 'salario',
      ambito: t('brecha.ambito.ine', { anio: s.anio }),
      mujeres: s.mujeres,
      hombres: s.hombres,
      escribir: euros,
      diferencia: pct(Math.abs(brechaSalarial)),
    }),
  ];
}

/** @param {Mujeres} reparto_ @returns {Prueba} */
function pruebaDelReparto(reparto_) {
  const porPresencia = [...reparto_.grupos].sort((a, b) => b.mujeres - a.mujeres);
  const direccion = reparto_.grupos.find(({ codigo }) => codigo === DIRECCION);
  return {
    titulo: t('brecha.reparto.titulo', { cifra: numeroEscrito(direccion?.mujeres ?? 0, 0) }),
    grafico: reparto(
      porPresencia.map(({ codigo, mujeres }) => ({ etiqueta: nombreDelGrupo(codigo), mujeres })),
      pct0,
      { mujeres: MUJERES, hombres: HOMBRES },
    ),
    lectura: t('brecha.reparto.lectura', { anio: reparto_.anio }),
    fuente: t('fuente.idescat.ocupados', { anio: reparto_.anio }),
  };
}

/** @param {Salarios} s @returns {Prueba} */
function pruebaDelSalario(s) {
  const mayores = s.porGrupo.slice(0, GRUPOS_CON_MAS_BRECHA);
  return {
    titulo: t('brecha.salario.titulo', { maximo: pct0(s.brechaMayor) }),
    grafico: partesDeCien(
      mayores.map(({ codigo, brecha: b }) => ({ etiqueta: t(`salario.grupo.${codigo}`), valor: CIEN - b })),
      pct,
      { parte: t('brecha.salario.parte'), resto: t('brecha.salario.resto') },
    ),
    lectura: t('brecha.salario.lectura', { n: mayores.length }),
    fuente: t('fuente.ees.espana', { anio: s.anio }),
  };
}

/** @param {DatosGlobales} datos @param {ResumenTrabajo} trabajo @returns {Diapositiva | null} */
export function brecha(datos, { exposicion: x, mujeres: reparto_, salarios: s }) {
  const m = ultimo(datos, ID.mujeres);
  const h = ultimo(datos, ID.hombres);
  const mt = ultimo(datos, ID.mujeresTrabajo);
  const ht = ultimo(datos, ID.hombresTrabajo);
  if (!m || !h || !mt || !ht) {
    return null;
  }
  const brechaSalarial = (1 - s.mujeres / s.hombres) * CIEN;
  const existe = x.mujeres - x.hombres >= MARGEN && h.valor - m.valor >= MARGEN && brechaSalarial >= MARGEN;
  const rotulos = {
    mujeres: MUJERES,
    hombres: HOMBRES,
    diferencia: t('brecha.diferencia'),
    nombre: t('brecha.principal'),
  };
  return {
    id: 'brecha',
    tema: t('brecha.tema'),
    respuesta: t(`brecha.respuesta${existe ? '' : '.neutra'}`),
    explicacion: t('brecha.explicacion', {
      expuestas: x.mujeres,
      expuestos: x.hombres,
      usan: numeroEscrito(m.valor),
      usanH: numeroEscrito(h.valor),
      salario: pct(brechaSalarial),
    }),
    principal: {
      titulo: t('brecha.principal'),
      grafico: cuadroSinoptico(filasDeLaBrecha({ x, s, brechaSalarial }, { m, h, mt, ht }), rotulos),
    },
    pruebas: [pruebaDelReparto(reparto_), pruebaDelSalario(s)],
  };
}
