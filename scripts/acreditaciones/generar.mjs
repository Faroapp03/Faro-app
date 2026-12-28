import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { esListaDe, esTexto } from '../../src/comun/json.ts';
import {
  ARCHIVO_DE_CADA_PARTE,
  MANIFIESTO,
  PARTES_DEL_RECORRIDO,
  prepararParte,
} from '../../src/plataforma/archivos-del-paquete.ts';
import { empaquetarMotor } from './motor.mjs';

const decodificador = new TextDecoder('utf-8', { fatal: true });
const json = (bytes) => JSON.parse(decodificador.decode(bytes));

function lector(paquete) {
  if (!isAbsolute(paquete)) {
    throw new Error('Se requiere la ruta absoluta del paquete de Faro');
  }
  const manifiesto = json(readFileSync(join(paquete, MANIFIESTO)));
  return (archivo) => {
    const bytes = readFileSync(join(paquete, archivo));
    if (createHash('sha256').update(bytes).digest('hex') !== manifiesto[archivo]?.sha256) {
      throw new Error(`Huella incorrecta en ${archivo}`);
    }
    return json(bytes);
  };
}

// Las partes se leen una vez. ESCO precede al catalán para aplicar las mismas erratas que en el recorrido.
export async function generarAcreditaciones(paquete) {
  const leer = lector(paquete);
  const datos = {};
  for (const parte of [...PARTES_DEL_RECORRIDO, 'acreditacion']) {
    datos[parte] = prepararParte(parte, leer(ARCHIVO_DE_CADA_PARTE[parte]), datos.esco);
  }
  const { catalogo } = await import('./catalogo.mjs');
  const { fichas, alias } = catalogo(datos, leer('derechos.json'));
  const nombres = leer('nombres.json');
  const lista = esListaDe(esTexto);
  for (const campo of ['nombres', 'apellidos', 'tambien_oficio', 'oficios', 'palabras_corrientes']) {
    if (!lista(nombres[campo])) {
      throw new Error(`Lista incompleta en nombres.json: ${campo}`);
    }
  }
  const { proyectar } = await import('./proyectar.mjs');
  const archivos = await empaquetarMotor(proyectar(datos), nombres);
  archivos.set('acred/catalogo.json', new TextEncoder().encode(JSON.stringify({ datos: fichas, alias })));
  return archivos;
}
