import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ErrorDeProcesamiento } from '../../comun/error-de-procesamiento.ts';
import { variablesDelServicio } from '../variables-del-servicio.ts';
import { leerTextoConfiguracion } from './lectura-configuracion.ts';
import { RUTAS } from './rutas.ts';

export type Entorno = Record<string, string>;

const LINEA_PERFIL = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/;

function rutaPerfil(perfil?: string): string {
  if (perfil !== undefined && /[/\\\0]/u.test(perfil)) {
    throw new ErrorDeProcesamiento(
      'no_configurado',
      'El nombre del perfil no puede contener separadores de ruta ni NUL',
    );
  }
  return join(RUTAS.raiz, perfil ? `.dev.vars.${perfil}` : '.dev.vars');
}

function analizarPerfil(contenido: string): Entorno {
  const variables: Entorno = {};
  for (const linea of contenido.split('\n')) {
    const par = linea.match(LINEA_PERFIL);
    const [, nombre, valor] = par ?? [];
    if (nombre !== undefined && valor !== undefined) {
      variables[nombre] = valor.replace(/^["']|["']$/g, '');
    }
  }
  return variables;
}

export function leerEntorno(perfil: string | undefined = process.env.FARO_PERFIL): Entorno {
  const ruta = rutaPerfil(perfil);
  if (!existsSync(ruta)) {
    throw new Error(
      `No existe el perfil de configuración ${perfil ?? '(por defecto)'}: copia .dev.vars.example como .dev.vars`,
    );
  }
  return variablesDelServicio(analizarPerfil(leerTextoConfiguracion(ruta)));
}

export function leerEntornoSiExiste(perfil: string | undefined = process.env.FARO_PERFIL): Entorno {
  const ruta = rutaPerfil(perfil);
  return existsSync(ruta) ? variablesDelServicio(analizarPerfil(leerTextoConfiguracion(ruta))) : {};
}

export interface EntornoDelServidor {
  variables: Entorno;
}
export function leerEntornoDelServidor(): EntornoDelServidor {
  return { variables: leerEntornoSiExiste() };
}
