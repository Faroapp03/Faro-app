import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ContextoApi } from '../../src/api/contexto-api.ts';
import { atenderConsulta } from '../../src/api/socios/consultas-de-socios.ts';
import { RUTA_CONSULTAS, RUTA_TOKEN } from '../../src/api/socios/metadatos.ts';
import { atenderToken } from '../../src/api/socios/oauth.ts';
import type { ServidorDeSocios } from '../../src/api/socios/servidor-socios.ts';
import {
  crearLectorConstruccionServida,
  RUTA_CONSTRUCCION_SERVIDA,
} from '../../src/plataforma/cloudflare/construccion-servida.ts';
import { asegurarDesafioSi401 } from '../ayudas/desafio.ts';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const CARPETAS = ['src'].map((carpeta) => join(RAIZ, carpeta));
const ORIGEN = 'https://faro.invalid';
const NO_AUTENTICADO = 401;

const AYUDA = 'src/seguridad/desafio-http.ts';
const CON_LA_AYUDA: ReadonlySet<string> = new Set([
  'src/administracion/activacion-http.ts',
  'src/administracion/inicio-actualizacion.ts',
  'src/administracion/reserva-a-demanda.ts',
  'src/administracion/resultado-actualizacion.ts',
  'src/api/socios/oauth.ts',
  'src/plataforma/cloudflare/construccion-servida.ts',
]);
const CON_DESAFIO_PROPIO: Readonly<Record<string, RegExp>> = {
  'src/api/socios/consultas-de-socios.ts': /'www-authenticate': desafioDe\(/,
  'src/plataforma/cloudflare/acceso-privado.ts': /'www-authenticate': 'Basic realm=/,
};
const SIN_RESPUESTA: ReadonlySet<string> = new Set([
  'src/comun/estados-http.ts',
  'src/administracion/ejecutor-github.ts',
  'src/service-worker/modo.js',
]);
const USO_DEL_401 = /\bnoAutenticado\b|\bNO_AUTENTICADO\b|\b(?:401|4_01|0x191|0o621|0b110010001)n?\b/i;
const ESTADO_401 =
  /\bstatus:\s*(?:ESTADO_HTTP\s*(?:\.\s*noAutenticado|\[\s*['"`]noAutenticado['"`]\s*\])|NO_AUTENTICADO|401)\b/;
const ESTADO_EN_VARIABLE = /\bstatus:\s*(?!ESTADO_HTTP\b)([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/g;
const PROBLEMA_EN_VARIABLE = /\brespuestaDeUnProblema\(\s*[A-Za-z_$][\w$]*\s*[,)]/;
const USO_DE_LA_AYUDA = /\bcabecerasDeDesafio\(/;

function fuentes(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) {
      return fuentes(ruta);
    }
    return /\.(?:ts|js|mjs|html)$/.test(entrada.name) ? [ruta] : [];
  });
}
function codigo(texto: string): string[] {
  return texto.split('\n').filter((linea) => !/^\s*(?:\/\/|\/\*|\*)/.test(linea));
}

function codigoDeLasFuentes(): { ruta: string; lineas: string[] }[] {
  return CARPETAS.flatMap(fuentes).map((ruta) => ({
    ruta: relative(RAIZ, ruta).split('\\').join('/'),
    lineas: codigo(readFileSync(ruta, 'utf8')),
  }));
}

test('solo nombran el 401 los archivos que lo responden con su desafío WWW-Authenticate', () => {
  const usos = codigoDeLasFuentes().filter(({ lineas }) => lineas.some((linea) => USO_DEL_401.test(linea)));
  const permitidos = new Set([AYUDA, ...CON_LA_AYUDA, ...Object.keys(CON_DESAFIO_PROPIO), ...SIN_RESPUESTA]);
  const ajenos = usos.map(({ ruta }) => ruta).filter((ruta) => !permitidos.has(ruta));
  assert.deepEqual(ajenos, [], 'Responden 401 sin desafío; un acceso sin esquema HTTP responde 303 o 403');
  for (const ruta of [...CON_LA_AYUDA, ...Object.keys(CON_DESAFIO_PROPIO), ...SIN_RESPUESTA]) {
    assert.ok(
      usos.some((uso) => uso.ruta === ruta),
      `${ruta} no nombra el 401: retírelo de la lista`,
    );
  }
  for (const [ruta, desafio] of Object.entries(CON_DESAFIO_PROPIO)) {
    const uso = usos.find((u) => u.ruta === ruta);
    assert.ok(
      uso?.lineas.some((linea) => desafio.test(linea)),
      `${ruta} responde 401 sin su desafío`,
    );
  }
});

test('en los archivos de la ayuda, todo estado de respuesta que pueda ser 401 pasa por cabecerasDeDesafio', () => {
  const fallos = codigoDeLasFuentes()
    .filter(({ ruta }) => CON_LA_AYUDA.has(ruta))
    .flatMap(({ ruta, lineas }) => {
      const texto = lineas.join('\n');
      const directos = lineas.filter((linea) => ESTADO_401.test(linea)).map((linea) => `${ruta}: ${linea.trim()}`);
      const variables = [...texto.matchAll(ESTADO_EN_VARIABLE)]
        .map(([, variable]) => variable)
        .filter((variable) => !texto.includes(`cabecerasDeDesafio(${variable}`))
        .map((variable) => `${ruta}: status: ${variable} sin cabecerasDeDesafio(${variable})`);
      const problemas = lineas
        .filter((linea) => PROBLEMA_EN_VARIABLE.test(linea) && !USO_DE_LA_AYUDA.test(linea))
        .map((linea) => `${ruta}: ${linea.trim()}`);
      return [...directos, ...variables, ...problemas];
    });
  assert.deepEqual(fallos, [], 'Construyen un 401 posible sin el desafío de la ayuda');
});

test('el desafío solo se escribe a mano en la ayuda y donde la ayuda no sirve', () => {
  const aMano = codigoDeLasFuentes()
    .filter(({ lineas }) => lineas.some((linea) => /['"`]www-authenticate['"`]/i.test(linea)))
    .map(({ ruta }) => ruta)
    .filter((ruta) => ruta !== AYUDA && !(ruta in CON_DESAFIO_PROPIO));
  assert.deepEqual(aMano, [], 'Construyen el desafío a mano; úsese cabecerasDeDesafio');
});

test('la consulta de socios sin token pide Bearer', async () => {
  const respuesta = await atenderConsulta(
    {} as ContextoApi,
    {} as ServidorDeSocios,
    new Request(`${ORIGEN}${RUTA_CONSULTAS}/buscar`),
    'buscar',
  );
  assert.equal(asegurarDesafioSi401(respuesta, 'Bearer').status, NO_AUTENTICADO);
});

test('la emisión de tokens de socios sin credenciales pide Basic', async () => {
  const servidor = { limites: { credencialesPorRed: () => true } } as unknown as ServidorDeSocios;
  const respuesta = await atenderToken(
    { ipDeCloudflare: false } as ContextoApi,
    servidor,
    new Request(`${ORIGEN}${RUTA_TOKEN}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
    }),
  );
  assert.equal(asegurarDesafioSi401(respuesta, 'Basic').status, NO_AUTENTICADO);
});

test('la lectura de la construcción servida sin token pide Bearer', async () => {
  const leer = crearLectorConstruccionServida({ pedir: async () => assert.fail('no debe pedir nada') });
  const variables = {
    FARO_ADMINISTRACION: 'si',
    FARO_ADMIN_ORIGEN: ORIGEN,
    FARO_SECRETO_FIRMA: 'secreto-sintetico-de-firma-con-mas-de-32-caracteres',
  };
  const respuesta = await leer(new Request(`${ORIGEN}${RUTA_CONSTRUCCION_SERVIDA}`), variables, {});
  assert.equal(asegurarDesafioSi401(respuesta, 'Bearer').status, NO_AUTENTICADO);
});
