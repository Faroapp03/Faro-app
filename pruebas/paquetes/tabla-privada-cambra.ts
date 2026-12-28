import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exposicionDelGrupo } from '../../src/dominio/informe-breve-contexto.ts';
import type { DatosCambra } from '../../src/dominio/tipos-paquete.ts';
import { datosMinimos } from '../fixtures/datos-referencias-grupos.ts';

const REPOSITORIO = fileURLToPath(new URL('../../', import.meta.url));
const PYTHON = join(REPOSITORIO, '.venv', 'bin', 'python');
const MODULO = 'plataforma_datos.ia_y_trabajo.fuentes.cambra.tabla_privada';
const PLAZO_MS = 60_000;
const CABECERA = 'La igualdad de la parte pública de la Cambra necesita la tabla completa';

function erroresDe(fallo: unknown): string {
  const errores = (fallo as { stderr?: unknown } | null)?.stderr;
  return typeof errores === 'string' ? errores.trim() : '';
}

export function rutaDeLaTablaPrivada(instalacion: string = REPOSITORIO): string {
  let salida: string;
  try {
    salida = execFileSync(PYTHON, ['-B', '-m', MODULO, 'ruta', '--raiz', instalacion], {
      cwd: REPOSITORIO,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: PLAZO_MS,
    });
  } catch (fallo) {
    const motivo = erroresDe(fallo) || `No se pudo ejecutar ${MODULO} con .venv/bin/python: prepara el entorno.`;
    throw new Error(`${CABECERA}. ${motivo}`, { cause: fallo });
  }
  const ruta = salida.trim();
  assert.ok(ruta && !ruta.includes('\n'), `${MODULO} ruta no dio una ruta`);
  return join(instalacion, ruta);
}

function leerJson(ruta: string): DatosCambra {
  return JSON.parse(readFileSync(ruta, 'utf8')) as DatosCambra;
}

export function compararConLaTablaCompleta(instalacion: string = REPOSITORIO): number {
  const completa = leerJson(rutaDeLaTablaPrivada(instalacion));
  const publica = leerJson(join(instalacion, 'datos', 'exposicion-cambra.json'));
  const codigos = Object.keys(completa.ocupaciones_cno3 ?? {});
  assert.ok(codigos.length > 0, 'la tabla completa no tiene ocupaciones');
  assert.deepEqual(Object.keys(publica.ocupaciones_cno3 ?? {}), codigos);
  for (const idioma of ['es', 'ca'] as const) {
    for (const cno of codigos) {
      const conLaTabla = exposicionDelGrupo([`${cno}0`], datosMinimos({ cambra: completa }), idioma);
      const conLaPublica = exposicionDelGrupo([`${cno}0`], datosMinimos({ cambra: publica }), idioma);
      assert.ok(conLaTabla, cno);
      assert.deepEqual(conLaPublica, conLaTabla, cno);
    }
  }
  assert.equal(publica.fuente, completa.fuente);
  assert.deepEqual(publica.genero, {
    mujeres_exposicion_media_o_alta: completa.genero.mujeres_exposicion_media_o_alta,
    hombres_exposicion_media_o_alta: completa.genero.hombres_exposicion_media_o_alta,
    pagina_impresa: completa.genero.pagina_impresa,
  });
  return codigos.length;
}
