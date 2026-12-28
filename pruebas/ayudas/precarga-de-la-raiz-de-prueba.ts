import { type Raices, sustituirLaRaizDeLasFuentes } from './fuentes-con-raiz-de-prueba.ts';

const texto = process.env.FARO_RAIZ_DE_PRUEBA;
if (!texto?.trim()) {
  throw new Error('La precarga de la raíz de prueba necesita FARO_RAIZ_DE_PRUEBA');
}
sustituirLaRaizDeLasFuentes(JSON.parse(texto) as Raices);
