import { createHash, X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { entornoDelNavegador, MOTORES, PLAZO_DE_ARRANQUE_MS } from './paquete-comun.mjs';
import { CREDENCIALES_SINTETICAS } from './privado.ts';
import { abrirNavegador, arrancarConPlazo } from './recursos-del-caso.mjs';

const SPKI_DEL_ENSAYO = createHash('sha256')
  .update(
    new X509Certificate(readFileSync(new URL('./tls-sintetico.pem', import.meta.url))).publicKey.export({
      type: 'spki',
      format: 'der',
    }),
  )
  .digest('base64');

export const CERTIFICADO_DEL_ENSAYO_EN_CHROMIUM = `--ignore-certificate-errors-spki-list=${SPKI_DEL_ENSAYO}`;

export const credencialesDelContexto = (motor, origen) =>
  motor === 'chromium' ? {} : { httpCredentials: { ...CREDENCIALES_SINTETICAS, origin: origen } };

export function contextoConCache(sesion, motor, opciones) {
  if (motor !== 'webkit') {
    return sesion.navegador.newContext(opciones);
  }
  const { recursos } = sesion;
  const lanzar = () =>
    arrancarConPlazo(
      () =>
        MOTORES.webkit.launchPersistentContext(mkdtempSync(join(sesion.temporal, 'perfil-')), {
          headless: true,
          timeout: PLAZO_DE_ARRANQUE_MS,
          ...opciones,
          env: entornoDelNavegador(sesion.temporal),
        }),
      'el navegador webkit no llegó a arrancar con un perfil nuevo (contextoConCache)',
      PLAZO_DE_ARRANQUE_MS,
      { recursos },
    );
  return recursos ? abrirNavegador(recursos, 'el navegador webkit con un perfil nuevo', lanzar) : lanzar();
}

const SOLO_DOCUMENTOS = [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }];

export async function autenticarEnChromium(contexto, pagina, { motor, origen }) {
  if (motor !== 'chromium') {
    return;
  }
  const sesion = await contexto.newCDPSession(pagina);
  const responder = (orden, parametros) => sesion.send(orden, parametros).catch(() => undefined);
  sesion.on('Fetch.requestPaused', ({ requestId }) => responder('Fetch.continueRequest', { requestId }));
  sesion.on('Fetch.authRequired', ({ requestId, request, authChallenge }) => {
    const propio =
      authChallenge.source === 'Server' &&
      authChallenge.scheme.toLowerCase() === 'basic' &&
      new URL(request.url).origin === origen;
    const authChallengeResponse = propio
      ? { response: 'ProvideCredentials', ...CREDENCIALES_SINTETICAS }
      : { response: 'CancelAuth' };
    return responder('Fetch.continueWithAuth', { requestId, authChallengeResponse });
  });
  await sesion.send('Fetch.enable', { patterns: SOLO_DOCUMENTOS, handleAuthRequests: true });
}
