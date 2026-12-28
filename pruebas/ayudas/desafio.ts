import assert from 'node:assert/strict';

const NO_AUTENTICADO = 401;

export type EsquemaDesafio = 'Basic' | 'Bearer';

export function asegurarDesafioSi401<R extends Response>(respuesta: R, esquema: EsquemaDesafio): R {
  if (respuesta.status !== NO_AUTENTICADO) {
    return respuesta;
  }
  const desafio = respuesta.headers.get('www-authenticate') ?? '';
  assert.match(desafio, new RegExp(`^${esquema}(?:\\s|$)`, 'i'), `Un 401 sin el desafío ${esquema}: «${desafio}»`);
  if (esquema === 'Basic') {
    assert.match(desafio, /\brealm="[^"]*"/i, `Un desafío Basic sin realm: «${desafio}»`);
  }
  return respuesta;
}

export function conDesafio<A extends unknown[]>(
  puerta: (...argumentos: A) => Promise<Response>,
  esquema: EsquemaDesafio,
): (...argumentos: A) => Promise<Response> {
  return async (...argumentos) => asegurarDesafioSi401(await puerta(...argumentos), esquema);
}
