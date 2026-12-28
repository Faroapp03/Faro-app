import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const OBSERVADOR = fileURLToPath(new URL('../../herramientas/red/diagnostico-wrangler.cjs', import.meta.url));

const CLI = realpathSync(fileURLToPath(new URL('../../node_modules/wrangler/wrangler-dist/cli.js', import.meta.url)));

function probar(codigo: string, esperado = '', prueba = '', operacion = 'upload') {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'diagnostico-')));
  try {
    const programa = [
      "const fs = require('node:fs');",
      "const {channel} = require('node:diagnostics_channel');",
      'const {observar,informar} = require(process.argv[4]);',
      "const salida = process.cwd()+'/salida-0.ndjson';",
      "const ruta = '/client/v4/accounts/'+'0'.repeat(32)+'/workers/';",
      "const request = {method:'GET', origin:'https://api.cloudflare.com',path:ruta+'domains/records?dato=privado'};",
      "const headers = channel('undici:request:headers');",
      "const error = channel('undici:request:error');",
      'const registrar = observar(salida);',
      codigo,
      "process.once('exit',()=>{if((informar(salida) ?? '')!==process.argv[5])process.exitCode=2});process.exitCode=1;",
    ].join('\n');
    const salida = spawnSync(process.execPath, ['-e', programa, CLI, 'versions', operacion, OBSERVADOR, prueba], {
      cwd,
      encoding: 'utf8',
      env: {},
    });
    assert.equal(salida.status, 1);
    assert.equal(salida.stdout, '');
    assert.equal(salida.stderr, esperado);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('solo emite la primera fase fallida y descarta rutas, consultas y cabeceras', () => {
  probar(
    'headers.publish({request,response:{statusCode:200}});' +
      "headers.publish({request,response:{statusCode:403,get headers(){throw Error('privado')}}});" +
      'headers.publish({request,response:{statusCode:503}});',
    'wrangler dominios GET 403 http\n',
  );
});

test('la desconexión emite una categoría cerrada', () => {
  probar("error.publish({request,error:{code:'ECONNRESET',message:'privado'}});", 'wrangler dominios GET 0 conexion\n');
  probar("error.publish({request,error:{code:'::error::privado'}});", 'wrangler dominios GET 0 transporte\n');
});

test('descarta el origen ajeno, el método y el estado imprevistos', () => {
  probar(
    "headers.publish({request:{...request,origin:'https://otro.invalid'},response:{statusCode:403}});" +
      "headers.publish({request:{...request,method:'GET\\n::error::'},response:{statusCode:403}});" +
      "headers.publish({request,response:{statusCode:'403'}});",
  );
});

test('una marca corrupta o un fallo de escritura no exponen texto', () => {
  probar(
    "fs.writeFileSync(salida+'.fallo','dominios GET 403 http\\n::error::privado');headers.publish({request,response:{statusCode:401}});",
  );
  probar("fs.mkdirSync(salida+'.fallo');headers.publish({request,response:{statusCode:403}});");
});

test('solo acredita la lectura de la subida cuando el despachador no intentó escribir', () => {
  const denegada = "registrar('GET');headers.publish({request,response:{statusCode:403}});";
  const fallo = 'wrangler dominios GET 403 http\n';
  probar(denegada, fallo, 'denegada');
  probar(denegada, fallo, '', 'deploy');
  probar(`${denegada}registrar('POST');`, fallo);
  probar(`${denegada}channel('undici:request:create').publish({request:{method:'PUT'}});`, fallo);
  probar("registrar('GET');", '', 'lectura');
  probar("registrar('POST');registrar('GET');");
  probar('');
});
