import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { codigoNuevo } from '../../src/encuesta/codigos.ts';
import { PAGINA_ACCESO_WEB } from '../../src/plataforma/cloudflare/acceso-web-pagina.ts';
import oficial from '../../src/plataforma/cloudflare/worker-oficial.ts';
import {
  comprobarPermisoEncuesta,
  permisoEncuesta,
  verificarTokenSesionPortal,
} from '../../src/plataforma/sesion-del-portal.ts';
import { PARTICIPANTE_COMPLETO } from './montaje.ts';

const PROHIBIDO = 403;

function entorno() {
  const rutasDurables: string[] = [];
  const registro = {
    idFromName: () => 'id',
    get: () => ({
      fetch: async (peticion: Request) => {
        rutasDurables.push(new URL(peticion.url).pathname);
        return Response.json({ error: 'no_esperado' }, { status: 500 });
      },
    }),
  };
  return {
    rutasDurables,
    env: {
      FARO_CLAVE_GENERAL: 'clave-general-sintetica',
      FARO_SESION_PORTAL: 'firma-sintetica-independiente-de-mas-de-32-bytes',
      FARO_LIMITE_PORTAL: 'limite-sintetico-independiente-de-mas-de-32-bytes',
      REGISTRO_SOCIOS: registro,
      ASSETS: { fetch: async () => new Response('recurso protegido') },
    },
  };
}

test('sin sesión del portal, la entrada oficial no deja pasar ningún envío a la encuesta', async () => {
  const { env, rutasDurables } = entorno();
  const cuerpo = JSON.stringify({ codigo: codigoNuevo('participante'), respuestas: PARTICIPANTE_COMPLETO });
  for (const cabeceras of [
    { 'content-type': 'application/json' },
    { 'content-type': 'application/json', cookie: '__Host-faro-portal=1.falsa.firma' },
    { 'content-type': 'application/json', 'sec-fetch-mode': 'navigate' },
  ]) {
    const respuesta = await oficial.fetch(
      new Request('https://faro.example/encuesta/responder', { method: 'POST', headers: cabeceras, body: cuerpo }),
      env as never,
    );
    assert.equal(respuesta.status, PROHIBIDO, JSON.stringify(cabeceras));
    assert.doesNotMatch(await respuesta.text(), /codigo_no_valido|registrada/);
  }
  assert.ok(!rutasDurables.includes('/encuesta/responder'), rutasDurables.join(','));
});

test('solo el portal puede pedir renovar el permiso antes de entregar el envío', async () => {
  const { env, rutasDurables } = entorno();
  const origen = 'https://faro.example';
  for (const ruta of ['/encuesta/responder', '/encuesta/responder-abierta']) {
    for (const origin of [origen, 'https://otro.example']) {
      const peticion = new Request(origen + ruta, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', 'x-faro-encuesta': 'invalido' },
        body: '{}',
      });
      const respuesta = await oficial.fetch(peticion, env as never);
      assert.equal(respuesta.status, PROHIBIDO);
      assert.equal(respuesta.headers.get('x-faro-encuesta'), origin === origen ? 'renovar' : null);
      assert.ok(!rutasDurables.includes(ruta));
    }
  }
});

class ElementoDeAcceso {
  dataset: Record<string, string> = { es: 'bandera-es', ca: 'bandera-ca' };
  textContent = '';
  hidden = false;
  disabled = false;
  required = false;
  type = '';
  value = '';
  src = '';
  readonly atributos = new Map<string, string>();
  readonly escuchas = new Map<string, (evento: unknown) => unknown>();
  setAttribute(nombre: string, valor: string) {
    this.atributos.set(nombre, valor);
  }
  hasAttribute(nombre: string) {
    return this.atributos.has(nombre);
  }
  removeAttribute(nombre: string) {
    this.atributos.delete(nombre);
  }
  addEventListener(tipo: string, escucha: (evento: unknown) => unknown) {
    this.escuchas.set(tipo, escucha);
  }
  focus() {}
  querySelector() {
    return new ElementoDeAcceso();
  }
}

async function entrarEnElAcceso(invitacion: string) {
  const guion = [...PAGINA_ACCESO_WEB.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, texto]) => texto ?? '');
  assert.equal(guion.length, 1);
  const elementos = new Map<string, ElementoDeAcceso>();
  const destinos: string[] = [];
  const envios: string[] = [];
  runInNewContext(guion[0] ?? '', {
    URL,
    URLSearchParams,
    AbortController,
    document: {
      documentElement: new ElementoDeAcceso(),
      title: '',
      getElementById: (id: string) => {
        const elemento = elementos.get(id) ?? new ElementoDeAcceso();
        elementos.set(id, elemento);
        return elemento;
      },
      querySelector: () => new ElementoDeAcceso(),
    },
    location: {
      href: `https://faro.example/acceso-web?volver=%2Finicio.html${invitacion}`,
      search: '?volver=%2Finicio.html',
      hash: invitacion,
      assign: (direccion: string) => destinos.push(direccion),
    },
    history: { state: null, replaceState: () => {} },
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: { languages: ['es'] },
    setTimeout: () => 0,
    clearTimeout: () => {},
    fetch: async (ruta: string, inicio: RequestInit) => {
      envios.push(`${ruta} ${String(inicio.body)}`);
      return Response.json({ ok: true });
    },
    FormData: class {
      *[Symbol.iterator]() {}
    },
  });
  const formulario = elementos.get('formulario-acceso');
  const enviar = formulario?.escuchas.get('submit');
  assert.ok(formulario && enviar);
  formulario.dataset.volver = '/inicio.html';
  await enviar({ preventDefault: () => {} });
  await enviar({ preventDefault: () => {} });
  return { destinos, envios };
}

test('la invitación del fragmento sobrevive a la contraseña del portal y no viaja en la entrada', async () => {
  const invitacion = `#invitacion=${codigoNuevo('participante')}`;
  const { env } = entorno();
  const ida = await oficial.fetch(
    new Request('https://faro.example/inicio.html', { headers: { 'sec-fetch-mode': 'navigate' } }),
    env as never,
  );
  const destino = ida.headers.get('location') ?? '';
  assert.match(destino, /^\/acceso-web\?volver=%2Finicio\.html$/);
  const { destinos, envios } = await entrarEnElAcceso(invitacion);
  assert.deepEqual(destinos, [`/inicio.html${invitacion}`]);
  assert.equal(envios.length, 1);
  assert.ok(!envios.some((envio) => envio.includes(invitacion.slice(1)) || envio.includes('PART-')));
});

test('el permiso de encuesta del portal es común, temporal y ajeno a la sesión', async () => {
  const { env } = entorno();
  const firma = env.FARO_SESION_PORTAL;
  const origen = 'https://faro.example';
  const inicio = Date.parse('2026-01-01T00:00:00Z');
  const siguienteVentana = 31;
  const minuto = 60_000;
  const permiso = await permisoEncuesta(firma, origen, inicio);
  assert.equal(permiso, await permisoEncuesta(firma, origen, inicio + minuto));
  assert.equal(await verificarTokenSesionPortal(permiso, firma, inicio), null);
  assert.equal(await comprobarPermisoEncuesta(permiso, firma, origen, inicio + siguienteVentana * minuto), true);
  assert.equal(await comprobarPermisoEncuesta(permiso, firma, origen, inicio + 60 * minuto), false);
  assert.equal(await comprobarPermisoEncuesta(permiso, firma, 'https://otro.example', inicio), false);
  assert.equal(await comprobarPermisoEncuesta(permiso, `${firma}a`, origen, inicio), false);
  assert.equal(await comprobarPermisoEncuesta('invalido', firma, origen, inicio), false);
});
