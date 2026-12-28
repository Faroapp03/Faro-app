import type { DatabaseSync } from 'node:sqlite';
import { crearRouterAdministrativo } from '../../src/administracion/http.ts';
import { AlmacenEncuestaDurable } from '../../src/encuesta/cliente-durable.ts';
import {
  AccesoPublicoDurable,
  type EspacioAccesoPublicoDurable,
  type EstadoAccesoPublicoDurable,
} from '../../src/plataforma/acceso-publico/durable.ts';
import { SesionUnicaDurable } from '../../src/plataforma/acceso-publico/sesion-unica-cliente-durable.ts';
import type { ValorSql } from '../../src/plataforma/acceso-publico/sqlite.ts';
import { POLITICA_PANEL } from '../ayudas/persistencia-panel.ts';
import { principalDePrueba } from '../ayudas/principal-panel.ts';

export const ORIGEN = 'https://panel.example';

function estadoSqlite(db: DatabaseSync): EstadoAccesoPublicoDurable {
  return {
    storage: {
      sql: {
        exec: (sql: string, ...valores: ValorSql[]) => {
          const filas = db.prepare(sql).all(...valores);
          return { toArray: () => filas };
        },
      },
      transactionSync: <T>(accion: () => T): T => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const resultado = accion();
          db.exec('COMMIT');
          return resultado;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
    },
  };
}

export interface MensajePrivado {
  readonly ruta: string;
  readonly cuerpo: string;
}
export interface RespuestaPrivada {
  readonly ruta: string;
  readonly bytes: number;
}
function espacioQueAnota(
  durable: AccesoPublicoDurable,
  mensajes: MensajePrivado[],
  respuestas: RespuestaPrivada[],
): EspacioAccesoPublicoDurable {
  return {
    idFromName: (nombre) => nombre,
    get: () => ({
      fetch: async (peticion) => {
        const ruta = new URL(peticion.url).pathname;
        mensajes.push({ ruta, cuerpo: await peticion.clone().text() });
        const respuesta = await durable.fetch(peticion);
        respuestas.push({ ruta, bytes: (await respuesta.clone().arrayBuffer()).byteLength });
        return respuesta;
      },
    }),
  };
}
export async function montarEncuesta(db: DatabaseSync) {
  const durable = new AccesoPublicoDurable(estadoSqlite(db), {});
  const mensajes: MensajePrivado[] = [];
  const respuestas: RespuestaPrivada[] = [];
  const espacio = espacioQueAnota(durable, mensajes, respuestas);
  const sesion = new SesionUnicaDurable(espacio);
  await sesion.prepararPanel(POLITICA_PANEL);
  const encuesta = new AlmacenEncuestaDurable(espacio);
  const router = crearRouterAdministrativo({
    origen: ORIGEN,
    almacen: sesion,
    encuesta,
    guardiaAdministrativa: async (r) =>
      r.headers.get('cf-access-jwt-assertion') === 'identidad-ficticia'
        ? principalDePrueba('https://fixture.cloudflareaccess.com', 'administrador-ficticio')
        : null,
  });
  const panel = (ruta: string, token: string, cuerpo: unknown = {}, cambios: Record<string, string | null> = {}) => {
    const cabeceras = new Headers({
      origin: ORIGEN,
      'sec-fetch-site': 'same-origin',
      'x-faro-panel': '1',
      'content-type': 'application/json',
      'cf-access-jwt-assertion': 'identidad-ficticia',
      'x-faro-sesion': token,
    });
    for (const [nombre, valor] of Object.entries(cambios)) {
      if (valor === null) {
        cabeceras.delete(nombre);
      } else {
        cabeceras.set(nombre, valor);
      }
    }
    return router(
      new Request(`${ORIGEN}/administracion/api/${ruta}`, {
        method: 'POST',
        body: JSON.stringify(cuerpo),
        headers: cabeceras,
      }),
    );
  };
  const abierta = await panel('sesion/abrir', '');
  const { token } = (await abierta.json()) as { token: string };
  return { encuesta, mensajes, respuestas, panel, token };
}

export function envio(cuerpo: unknown, cabeceras: Record<string, string> = {}): Request {
  return new Request('https://faro.example/encuesta/responder', {
    method: 'POST',
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
    headers: { 'content-type': 'application/json', ...cabeceras },
  });
}
const USO = {
  facilidad: 4,
  dificultad: 'nada',
  acompanamiento: 'por_mi_cuenta',
  recomendacion: 'si',
};
export const PARTICIPANTE_SIN_INFORME = { informe: 'sin_ver', ...USO };
export const PARTICIPANTE_SIN_FORMACION = {
  informe: 'visto',
  ocupacion: 'si',
  comprension: 4,
  confianza: 4,
  formacion: 'sin_ver',
  ...USO,
};
export const PARTICIPANTE_COMPLETO = {
  ...PARTICIPANTE_SIN_FORMACION,
  formacion: 5,
  inscripcion: 'pronto',
};
export const PROFESIONAL_COMPLETO = {
  ayudaOrientacion: 5,
  explicarCambio: 4,
  encajeFormacion: 3,
  fiabilidad: 4,
  mejora: 'accesibilidad',
};
