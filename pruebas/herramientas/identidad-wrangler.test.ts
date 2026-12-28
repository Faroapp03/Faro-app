import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const PRELOAD = fileURLToPath(new URL('../../herramientas/red/identidad-wrangler.cjs', import.meta.url));
const CLI = fileURLToPath(new URL('../../node_modules/wrangler/wrangler-dist/cli.js', import.meta.url));
function ejecutar(codigo: string) {
  const temporal = mkdtempSync(join(tmpdir(), 'wrangler-identidad-'));
  try {
    return execFileSync(
      process.execPath,
      [
        '-e',
        `require('node:net').Socket.prototype.connect=()=>{throw new Error('Red prohibida en esta prueba');};${codigo}`,
      ],
      {
        timeout: 10000,
        encoding: 'utf8',
        stdio: 'pipe',
        cwd: temporal,
        env: {
          PATH: process.env.PATH,
          HOME: temporal,
          TMPDIR: temporal,
          WRANGLER_SEND_METRICS: 'false',
          CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false',
        },
      },
    );
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
}
test('ambas publicaciones conservan agente, this, argumentos, descriptor y operaciones ajenas sin red', () => {
  const resultado = ejecutar(`
const assert=require('node:assert/strict');
const http=require('node:http'),https=require('node:https');
const peticion=http.request,peticionSegura=https.request;
require(${JSON.stringify(PRELOAD)});
assert.equal(http.request,peticion);assert.equal(https.request,peticionSegura);
const originales=[];const agente={secreto:17,dispatch(opciones,handler){assert.equal(this,agente);originales.push({opciones,handler});return 123;},cerrar(){return this.secreto;}};
const ajeno={};Object.defineProperty(ajeno,'x',{value:7});assert.equal(ajeno.x,7);
const opciones={origin:'https://example.invalid',path:'/v4',method:'POST',body:Buffer.from('cuerpo'),headers:['Authorization','Bearer sintetico','uSeR-aGeNt','wrangler/4.151.1','sec-ch-ua','hostil','Sec-Ch-Ua-Platform','x','SEC-CH-UA-MOBILE','?0','Accept','application/json']};
const handler={};
for(const n of [1,2]){
 const clave=Symbol.for('undici.globalDispatcher.'+n);
 Object.defineProperty(globalThis,clave,{value:agente,writable:true,enumerable:false,configurable:false});
 const activo=globalThis[clave];assert.equal(activo.dispatch(opciones,handler),123);assert.equal(activo.cerrar(),17);
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,clave);assert.equal(descriptor.writable,true);assert.equal(descriptor.configurable,false);assert.equal(descriptor.enumerable,false);
}
assert.equal(originales.length,2);
for(const {opciones:actual,handler:h} of originales){assert.equal(h,handler);assert.equal(actual.body,opciones.body);assert.equal(actual.origin,opciones.origin);assert.equal(actual.path,opciones.path);assert.equal(actual.method,'POST');
 const entradas=[];for(let i=0;i<actual.headers.length;i+=2)entradas.push([actual.headers[i],actual.headers[i+1]]);
 assert.deepEqual(Object.fromEntries(entradas),{Authorization:'Bearer sintetico',Accept:'application/json','User-Agent':'wrangler/4.151.1'});
}
assert.equal(opciones.headers[3],'wrangler/4.151.1');
assert.throws(()=>globalThis[Symbol.for('undici.globalDispatcher.1')].dispatch({...opciones,headers:{Authorization:{invalido:true}}},handler),/incompatibles/);assert.equal(originales.length,2);
const delFetch={Authorization:'Bearer sintetico','user-agent':'wrangler/4.151.1','Sec-Ch-Ua':'ajena',Accept:'application/json'};
globalThis[Symbol.for('undici.globalDispatcher.1')].dispatch({...opciones,headers:delFetch},handler);
assert.deepEqual(originales[2].opciones.headers,{Authorization:'Bearer sintetico',Accept:'application/json','User-Agent':'wrangler/4.151.1'});
assert.equal(delFetch['user-agent'],'wrangler/4.151.1');assert.equal(delFetch['Sec-Ch-Ua'],'ajena');
console.log('sin red');
`);
  assert.match(resultado, /sin red/);
});
test('el bundle real publica ambos dispatchers bajo la adaptación antes de usarlos', () => {
  assert.doesNotThrow(() =>
    ejecutar(`
const assert=require('node:assert/strict');require(${JSON.stringify(PRELOAD)});
require(${JSON.stringify(CLI)});
for(const n of [1,2]){const d=globalThis[Symbol.for('undici.globalDispatcher.'+n)];assert.equal(typeof d.dispatch,'function');assert.match(d.dispatch.toString(),/cabeceras/);}
`),
  );
});
test('cambio de versión o bundle se rechaza antes de cualquier dispatch', () => {
  assert.doesNotThrow(() =>
    ejecutar(`
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {comprobarWrangler}=require(${JSON.stringify(PRELOAD)});
const r=fs.mkdtempSync(path.join(os.tmpdir(),'compatibilidad-wrangler-'));
try{fs.writeFileSync(path.join(r,'package.json'),JSON.stringify({version:'otra'}));assert.throws(()=>comprobarWrangler(r),/incompatible/);
fs.writeFileSync(path.join(r,'package.json'),JSON.stringify({version:'4.151.1'}));fs.mkdirSync(path.join(r,'bin'));fs.writeFileSync(path.join(r,'bin/wrangler.js'),'cambiado');assert.throws(()=>comprobarWrangler(r),/no comprobado/);
}finally{fs.rmSync(r,{recursive:true,force:true});}
`),
  );
});
test('el CLI usa un único permiso de escritura aunque cambie de despachador, falle la conexión o haya una redirección', () => {
  for (const operacion of ['upload', 'deploy']) {
    const programa = `
const assert=require('node:assert/strict');
const fs=require('node:fs');
const config={name:'ejemplo',account_id:'a'.repeat(32)};
fs.writeFileSync('ejemplo.json',JSON.stringify(config));
process.argv=[process.execPath,'wrangler','versions',${JSON.stringify(operacion)},'--config','ejemplo.json'];
require(${JSON.stringify(PRELOAD)});
const inicio='/client/v4/accounts/'+config.account_id+'/workers/';
const script=inicio+'scripts/ejemplo/';
const sube=process.argv[3]==='upload';
const final=script+(sube?'versions?bindings_inherit=strict':'deployments');
const enviadas=[];
const agentes=[1,2].map(n=>{
 const clave=Symbol.for('undici.globalDispatcher.'+n);
 const agente={dispatch(options){enviadas.push(options.path);if(options.path===final && options.method==='POST')throw new Error('sin acuse');return true;}};
 Object.defineProperty(globalThis,clave,{value:agente,writable:true,configurable:false});
 return globalThis[clave];
});
const enviar=(n,path,method='POST',origin='https://api.cloudflare.com')=>agentes[n].dispatch({path,method,origin,headers:[]},{});
assert.equal(enviar(0,script+'settings','GET'),true);
assert.throws(()=>enviar(1,final,'POST','https://otro.example.invalid'),/Origen/);
assert.throws(()=>enviar(1,final.replace('ejemplo','otro')),/Recurso/);
assert.throws(()=>enviar(0,final,'PUT'),/repetida/);
if(sube){
 assert.equal(enviar(0,script+'assets-upload-session'),true);
 assert.equal(enviar(0,inicio+'assets/upload?base64=true'),true);
 assert.equal(enviar(1,inicio+'assets/upload/'+'a'.repeat(32)),true);
}else assert.throws(()=>enviar(0,script+'versions'),/Recurso/);
assert.throws(()=>enviar(0,final),/sin acuse/);
const total=enviadas.length;
for(const destino of [final,script+'versions',script+'deployments',inicio+'assets/upload','/redireccion']){
 assert.throws(()=>enviar(1,destino),/repetida/);
}
assert.equal(enviadas.length,total);
assert.equal(enviar(1,script+'deployments','GET'),true);
assert.equal(enviadas.filter(path=>path===final).length,sube?1:2);
`;
    assert.doesNotThrow(() => ejecutar(programa));
  }
});
