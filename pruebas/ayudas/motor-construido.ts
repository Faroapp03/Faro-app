import { createRequire, registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const EN_LAS_FUENTES = new URL('../../web/motor/', import.meta.url).href;
const requerir = createRequire(import.meta.url);
let construido: string | undefined;

function motorConstruido(): string {
  if (construido === undefined) {
    const { WEB_LOCAL, webLocalVigente } = requerir(
      '../../herramientas/web/web-local.ts',
    ) as typeof import('../../herramientas/web/web-local.ts');
    construido = webLocalVigente(process.env.FARO_WEB_LOCAL_DE_PRUEBA || WEB_LOCAL)?.web;
  }
  if (construido === undefined) {
    throw new Error('Falta la web local de estas fuentes (.web-local/): ejecuta antes npm run web:preparar');
  }
  return pathToFileURL(join(construido, 'motor/')).href;
}

function direccion(especificador: string, padre: string | undefined): string | undefined {
  if (!(especificador.startsWith('.') || especificador.startsWith('/') || especificador.startsWith('file:'))) {
    return undefined;
  }
  try {
    return new URL(especificador, padre).href;
  } catch {
    return undefined;
  }
}

registerHooks({
  resolve(especificador, contexto, siguiente) {
    const url = direccion(especificador, contexto.parentURL);
    if (url === undefined || !url.startsWith(EN_LAS_FUENTES)) {
      return siguiente(especificador, contexto);
    }
    return siguiente(motorConstruido() + url.slice(EN_LAS_FUENTES.length), contexto);
  },
});
