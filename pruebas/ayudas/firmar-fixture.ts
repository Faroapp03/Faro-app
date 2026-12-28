import { readFileSync } from 'node:fs';
import { firmarManifiesto } from '../../herramientas/firmas/firmar-manifiesto.ts';
import { raizDeLaConstruccion } from '../../herramientas/firmas/raiz-de-prueba.ts';

const raiz = raizDeLaConstruccion();
const paquete = process.argv[2];
if (!raiz.dePrueba || !paquete) {
  throw new Error('Hace falta una cadena de prueba en el entorno y la versión del paquete como argumento');
}
const firma = firmarManifiesto(readFileSync(0), paquete, { raices: raiz.raices });
if (firma === null) {
  throw new Error('La cadena de prueba no lleva raíz');
}
process.stdout.write(firma);
