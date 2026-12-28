import { readFileSync } from 'node:fs';

const PORCENTAJE_ISLANDIA = 31.2;
const PORCENTAJE_COREA = 33.3;

/** @param {string} id @param {string} es @param {string} ca */
function indicador(id, es, ca) {
  return {
    id,
    nombre: { es, ca },
    definicion: { es: `${es}, según la encuesta nacional.`, ca: `${ca}, segons l'enquesta nacional.` },
    unidad: 'porcentaje',
    naturaleza: 'medido',
    fuente: 'Oficina de estadística de prueba',
    tabla: null,
    licencia: 'Licencia de prueba',
    url: 'https://example.org/',
    comparable: false,
    cobertura: 'mundo',
  };
}

/** @param {string} iso3 @param {{es:string,ca:string}} nombre @param {string} id @param {number} valor */
function pais(iso3, nombre, id, valor) {
  return {
    codigo: iso3,
    iso3,
    tipo: 'pais',
    nombre,
    valores: [{ indicador: id, valor, anio: 2025, nota: null }],
  };
}

/** @returns {unknown} */
export function conMedidasNacionales() {
  const datos = JSON.parse(readFileSync(new URL('../fixtures/datos-globales-muestra.json', import.meta.url), 'utf8'));
  datos.indicadores.push(
    indicador('empresas-ia-nacional-isl', 'Empresas de Islandia que usan IA', "Empreses d'Islàndia que fan servir IA"),
    indicador(
      'personas-ia-nacional-kor',
      'Personas de 3 años o más que han usado alguna vez IA generativa',
      'Persones de 3 anys o més que han fet servir alguna vegada IA generativa',
    ),
  );
  datos.territorios.push(
    pais('ISL', { es: 'Islandia', ca: 'Islàndia' }, 'empresas-ia-nacional-isl', PORCENTAJE_ISLANDIA),
    pais('KOR', { es: 'Corea del Sur', ca: 'Corea del Sud' }, 'personas-ia-nacional-kor', PORCENTAJE_COREA),
  );
  return datos;
}
