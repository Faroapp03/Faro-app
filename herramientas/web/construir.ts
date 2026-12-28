import { spawnSync } from 'node:child_process';
import {
  cpSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { paqueteParaPublicar } from '../../src/plataforma/node/paquete-publicado.ts';
import { RUTAS } from '../../src/plataforma/node/rutas.ts';
import { leerManifiesto } from '../../web/scripts/firmas/manifiesto-firmado.js';
import { exportarArtefactoCloudflare, type ResumenArtefactoCloudflare } from '../cloudflare/artefacto.ts';
import type { WebConstruida } from '../cloudflare/comprobar-construccion.ts';
import { ejecutar, orden } from '../comun/opciones.ts';
import {
  caducidadDeLaFirma,
  FIRMA_PUBLICADA,
  firmarManifiesto,
  firmasPublicadas,
} from '../firmas/firmar-manifiesto.ts';
import { ponerRaizDePrueba, type RaizDeLaConstruccion, raizDeLaConstruccion } from '../firmas/raiz-de-prueba.ts';
import { publicarPaquete } from '../publicar-paquete.ts';
import { prepararAcreditaciones } from './acreditaciones.ts';
import { BARRERA } from './barrera-publicacion.ts';
import { CARPETA_DEL_MOTOR, listarArchivos } from './carpeta-del-motor.ts';
import { comprobarArtefactos } from './comprobar-artefactos.ts';
import { comprobarRegistroHechos } from './comprobar-hechos-informe.ts';
import type { ContextoWeb } from './contexto.ts';
import { comprobarCspScripts, SCRIPTS_CLASICOS } from './csp.ts';
import { capturarRevisiones, prepararDiagnosticoClasificacion } from './diagnostico-clasificacion.ts';
import {
  comprobarGrafoEmitido,
  empaquetarWeb,
  type PaqueteNavegador,
  RESUMEN_DEL_GRAFO,
  retirarFuentes,
  seEmpaqueta,
} from './empaquetado.ts';
import { archivosDeBiblioteca } from './lecturas.ts';
import { prepararListadoCursos } from './listado-cursos.ts';
import { MANIFIESTO_PUBLICADO, manifiestoDelDispositivo } from './manifiesto-del-dispositivo.ts';
import { comprobarWeb, prepararWeb } from './preparar.ts';
import { archivosPublicados, SERVICE_WORKER } from './publicados.ts';
import { cssPublicado, htmlPublicado, javascriptPublicado } from './recursos-publicados.ts';
import { comprobarReferencias } from './referencias.ts';
import { prepararResumenTrabajo } from './resumen-trabajo-region.ts';
import { prepararResumenTrabajoUe } from './resumen-trabajo-ue.ts';
import { portadaConVideosHD } from './rutas-medios.ts';
import { promoverSalidaConstruida } from './salida-construida.ts';
import { DESCRIPTOR_LOCAL, huellaDeLasFuentes, WEB_LOCAL, type WebLocal, webLocalVigente } from './web-local.ts';

const PLAZO_GIT_MS = 10_000;
const MAX_BYTES_REVISION = 42;
const REVISION = /^[0-9a-f]{40}$/;
const DECODIFICADOR = new TextDecoder('utf-8', { fatal: true });
export const DESTINO_POR_DEFECTO = 'dist';

interface OpcionesConstruccion {
  readonly huellaPaquete?: string | undefined;
  readonly soloNuevo?: boolean | undefined;
  readonly destinoCloudflare?: 'privado' | 'oficial' | undefined;
  readonly grafoEmitido?: string | undefined;
}

function comprobarHuella(esperada: string | undefined, actual: string): void {
  if (esperada !== undefined && (!/^[0-9a-f]{16}$/.test(esperada) || esperada !== actual)) {
    throw new Error('El paquete no coincide con la huella esperada; no se construye la entrega');
  }
}

export function revisionDeOrigen(raiz: string): string {
  const marca = join(raiz, 'REVISION');
  const estado = lstatSync(marca, { throwIfNoEntry: false });
  if (estado) {
    if (!estado.isFile() || estado.size > MAX_BYTES_REVISION) {
      throw new Error('REVISION debe ser un archivo ordinario con la revisión de origen');
    }
    const texto = readFileSync(marca, 'utf8').replace(/\r?\n$/u, '');
    if (REVISION.test(texto)) {
      return texto;
    }
    if (texto !== '$Format:%H$') {
      throw new Error('REVISION no identifica un commit válido');
    }
  }
  const resultado = spawnSync('git', ['rev-parse', '--show-toplevel', '--verify', 'HEAD'], {
    cwd: raiz,
    encoding: 'utf8',
    timeout: PLAZO_GIT_MS,
  });
  const [directorio, revision = ''] = (resultado.stdout ?? '').trimEnd().split(/\r?\n/u);
  if (resultado.error || resultado.status !== 0 || !REVISION.test(revision) || directorio !== realpathSync(raiz)) {
    throw new Error('Indica --revision-codigo con la revisión de origen de esta entrega (40 caracteres hexadecimales)');
  }
  return revision;
}

function leerRecurso(archivo: string): Buffer {
  const ruta = join(RUTAS.web, archivo);
  const estado = lstatSync(ruta);
  if (!estado.isFile() || estado.isSymbolicLink() || archivo.endsWith('.map')) {
    throw new Error(`Recurso no publicable: ${archivo}`);
  }
  return readFileSync(ruta);
}

function recursoPublicado(archivo: string, bytes: Uint8Array): Uint8Array | string {
  if (archivo.startsWith('terceros/') || archivo === SERVICE_WORKER) {
    return bytes;
  }
  if (seEmpaqueta(archivo)) {
    return bytes;
  }
  if (archivo.endsWith('.js')) {
    return javascriptPublicado(DECODIFICADOR.decode(bytes), SCRIPTS_CLASICOS.has(archivo) ? 'script' : 'module');
  }
  if (archivo.endsWith('.html')) {
    return htmlPublicado(DECODIFICADOR.decode(bytes));
  }
  return archivo.endsWith('.css') ? cssPublicado(DECODIFICADOR.decode(bytes)) : bytes;
}

function escribir(web: string, archivo: string, contenido: string | Uint8Array): void {
  const destino = join(web, archivo);
  mkdirSync(dirname(destino), { recursive: true });
  writeFileSync(destino, contenido, { flag: 'wx' });
}

function copiarRecursos(web: string, videosHD: boolean): void {
  const biblioteca = archivosDeBiblioteca();
  for (const archivo of archivosPublicados()) {
    const generado = biblioteca.get(`web/${archivo}`);
    const recurso = recursoPublicado(archivo, generado === undefined ? leerRecurso(archivo) : Buffer.from(generado));
    if (videosHD && archivo === 'inicio.html' && typeof recurso === 'string') {
      escribir(web, archivo, portadaConVideosHD(recurso));
    } else {
      escribir(web, archivo, recurso);
    }
  }
  escribir(web, BARRERA.fuente, recursoPublicado(BARRERA.fuente, leerRecurso(BARRERA.fuente)));
  escribir(web, '.assetsignore', leerRecurso('.assetsignore'));
}

async function empaquetar(
  web: string,
  acreditaciones: ReadonlyMap<string, Uint8Array>,
  revisiones: ReadonlyMap<string, Uint8Array>,
): Promise<PaqueteNavegador> {
  const problemas = comprobarCspScripts(archivosPublicados(web), web);
  if (problemas.length) {
    throw new Error(problemas.join('\n'));
  }
  const { paquete, html, empaquetadas } = await empaquetarWeb(web, acreditaciones, undefined, revisiones);
  retirarFuentes(web, empaquetadas);
  for (const [archivo, contenido] of paquete.archivos) {
    if (!archivo.startsWith(`${CARPETA_DEL_MOTOR}/`)) {
      escribir(web, archivo, contenido);
    }
  }
  for (const [pagina, texto] of html) {
    writeFileSync(join(web, pagina), texto);
  }
  return paquete;
}

type Entorno = Readonly<Record<string, string | undefined>>;
type Firmas = NonNullable<ContextoWeb['firmas']>;

function publicarManifiesto(
  web: string,
  version: string,
  contexto: ContextoWeb,
  firmante: { readonly raiz: RaizDeLaConstruccion; readonly entorno: Entorno },
): Firmas {
  const manifiesto = manifiestoDelDispositivo(web, version, contexto.motor);
  leerManifiesto(manifiesto, version);
  escribir(web, MANIFIESTO_PUBLICADO, manifiesto);
  const firma = firmarManifiesto(manifiesto, version, { raices: firmante.raiz.raices, entorno: firmante.entorno });
  if (firma === null) {
    return [];
  }
  escribir(web, FIRMA_PUBLICADA, firma);
  return firmasPublicadas(web);
}

function prepararContexto(web: string, paquete: PaqueteNavegador): ContextoWeb {
  for (const [archivo, contenido] of paquete.motor) {
    escribir(web, archivo, contenido);
  }
  return {
    web,
    paquete: RUTAS.paquete,
    motor: paquete.motor,
    paqueteNavegador: paquete.archivos,
    grafoEmitido: paquete.resumen,
  };
}

async function comprobarCandidata(
  contexto: ContextoWeb,
  paquete: PaqueteNavegador,
  huellaMapaModulos: string,
): Promise<void> {
  const finales = listarArchivos(contexto.web).filter((archivo) => archivo !== '.assetsignore');
  const problemas = [
    ...(await comprobarWeb(huellaMapaModulos, contexto)),
    ...comprobarReferencias(finales, contexto.web),
    ...comprobarGrafoEmitido(contexto.web, paquete),
  ];
  if (problemas.length) {
    throw new Error(problemas.join('\n'));
  }
}

interface Candidata {
  readonly contexto: ContextoWeb;
  readonly paquete: PaqueteNavegador;
  readonly version: string;
  readonly huellaMapaModulos: string;
}

async function construirCandidata(
  temporal: string,
  huellaPaquete: string | undefined,
  videosHD: boolean,
  entorno: Entorno = process.env,
): Promise<Candidata> {
  comprobarHuella(huellaPaquete, paqueteParaPublicar(RUTAS.paquete).version);
  const web = join(temporal, 'web');
  const revisiones = capturarRevisiones();
  const raiz = raizDeLaConstruccion(entorno);
  copiarRecursos(web, videosHD);
  if (raiz.dePrueba) {
    ponerRaizDePrueba(web, raiz.raices);
  }
  const cursos = prepararDiagnosticoClasificacion(web, undefined, revisiones.editorial, revisiones.materias);
  prepararListadoCursos(web, cursos);
  const acreditaciones = await prepararAcreditaciones(web, RUTAS.paquete);
  prepararResumenTrabajo(web, RUTAS.paquete);
  prepararResumenTrabajoUe(web, RUTAS.paquete);
  const paquete = await empaquetar(
    web,
    acreditaciones,
    new Map([
      ['src/catalogo-cursos/clasificacion-revisada.json', revisiones.editorial],
      ['src/catalogo-cursos/materias-revisadas.json', revisiones.materias],
    ]),
  );
  comprobarRegistroHechos();
  const sinFirmas = { ...prepararContexto(web, paquete), ...(raiz.dePrueba ? { raices: raiz.raices } : {}) };
  const version = publicarPaquete(sinFirmas.paquete, web);
  comprobarHuella(huellaPaquete, version);
  let firmas: Firmas = [];
  const huellaMapaModulos = await prepararWeb(sinFirmas, () => {
    firmas = publicarManifiesto(web, version, sinFirmas, { raiz, entorno });
    return firmas;
  });
  const contexto = { ...sinFirmas, firmas };
  await comprobarCandidata(contexto, paquete, huellaMapaModulos);
  if (comprobarArtefactos(web, contexto.paquete, contexto.motor, { raices: raiz.raices }) !== version) {
    throw new Error('El paquete publicado en la candidata no es el de esta construcción');
  }
  return { contexto, paquete, version, huellaMapaModulos };
}

export async function construirWeb(
  revisionCodigo: string,
  destino: string = join(RUTAS.raiz, DESTINO_POR_DEFECTO),
  opciones: OpcionesConstruccion = {},
): Promise<ResumenArtefactoCloudflare> {
  if (!REVISION.test(revisionCodigo)) {
    throw new Error('La revisión de código debe tener 40 caracteres hexadecimales en minúscula');
  }
  const temporal = mkdtempSync(join(realpathSync(tmpdir()), 'faro-construccion-'));
  try {
    const { contexto, paquete, version, huellaMapaModulos } = await construirCandidata(
      temporal,
      opciones.huellaPaquete,
      opciones.destinoCloudflare === 'oficial',
    );
    const grafo = opciones.grafoEmitido ?? join(dirname(destino), `${basename(destino)}.${RESUMEN_DEL_GRAFO}`);
    writeFileSync(grafo, `${JSON.stringify(paquete.resumen, null, 1)}\n`);
    if (opciones.soloNuevo) {
      return await exportarArtefactoCloudflare(destino, revisionCodigo, version, {
        ...contexto,
        huellaMapaModulos,
        destinoCloudflare: opciones.destinoCloudflare,
      });
    }
    const artefacto = join(temporal, 'artefacto');
    const resumen = await exportarArtefactoCloudflare(artefacto, revisionCodigo, version, {
      ...contexto,
      huellaMapaModulos,
      destinoCloudflare: opciones.destinoCloudflare,
    });
    promoverSalidaConstruida(artefacto, destino, resumen.sha256Artefacto);
    return resumen;
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
}

export { huellaDeLasFuentes, WEB_LOCAL, type WebLocal, webLocalVigente } from './web-local.ts';

export function contextoDeLaWebLocal(destino: string = WEB_LOCAL): WebConstruida {
  const local = webLocalVigente(destino);
  if (local === undefined) {
    throw new Error('Falta la web local de estas fuentes (.web-local/): ejecuta antes npm run web:preparar');
  }
  const motor = join(local.web, CARPETA_DEL_MOTOR);
  return {
    web: local.web,
    paquete: RUTAS.paquete,
    motor: new Map(
      listarArchivos(motor).map((ruta) => [`${CARPETA_DEL_MOTOR}/${ruta}`, readFileSync(join(motor, ruta))] as const),
    ),
    huellaMapaModulos: local.huellaMapaModulos,
    firmas: firmasPublicadas(local.web),
    ...(local.raizDePrueba ? { raices: local.raizDePrueba } : {}),
  };
}

function firmaDeLaWebLocal({ web, firmas = [], raices }: ContextoWeb): Pick<WebLocal, 'firmaCaduca' | 'raizDePrueba'> {
  if (!firmas.length) {
    return {};
  }
  const firmaCaduca = caducidadDeLaFirma(readFileSync(join(web, FIRMA_PUBLICADA)));
  return raices ? { firmaCaduca, raizDePrueba: raices } : { firmaCaduca };
}

export async function construirWebLocal(
  destino: string = WEB_LOCAL,
  entorno: Entorno = process.env,
): Promise<WebLocal> {
  const huellaDeFuentes = huellaDeLasFuentes();
  const etapa = mkdtempSync(`${destino}.etapa-`);
  const retirada = `${etapa}.anterior`;
  let temporal: string | undefined;
  try {
    temporal = mkdtempSync(join(realpathSync(tmpdir()), 'faro-construccion-'));
    const { contexto, version, huellaMapaModulos } = await construirCandidata(temporal, undefined, false, entorno);
    cpSync(join(temporal, 'web'), join(etapa, 'web'), { recursive: true, errorOnExist: true });
    const descriptor = { huellaDeFuentes, huellaMapaModulos, version, ...firmaDeLaWebLocal(contexto) };
    writeFileSync(join(etapa, DESCRIPTOR_LOCAL), `${JSON.stringify(descriptor, null, 1)}\n`, { flag: 'wx' });
    const habia = lstatSync(destino, { throwIfNoEntry: false }) !== undefined;
    if (habia) {
      renameSync(destino, retirada);
    }
    try {
      renameSync(etapa, destino);
    } catch (error) {
      if (habia) {
        renameSync(retirada, destino);
      }
      throw error;
    }
    rmSync(retirada, { recursive: true, force: true });
    return { ...descriptor, web: join(destino, 'web') };
  } finally {
    if (temporal !== undefined) {
      rmSync(temporal, { recursive: true, force: true });
    }
    rmSync(etapa, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  await ejecutar(async () => {
    const { values } = orden(
      'npm run construir -- [--local] [--revision-codigo <sha>] [--destino <carpeta>] [--huella-paquete <huella>] [--solo-nuevo] [--destino-cloudflare privado|oficial] [--grafo-emitido <archivo>]\n--local construye la web que sirve `npm run servir` en .web-local/ (solo admite --destino); --destino indica la carpeta; --destino-cloudflare, la variante de instalación; --grafo-emitido, dónde se escribe el resumen del grafo del navegador.',
    ).leer({
      options: {
        local: { type: 'boolean' },
        'revision-codigo': { type: 'string' },
        destino: { type: 'string' },
        'huella-paquete': { type: 'string' },
        'solo-nuevo': { type: 'boolean' },
        'destino-cloudflare': { type: 'string' },
        'grafo-emitido': { type: 'string' },
      },
    });
    if (values.local) {
      const { local: _local, destino, ...resto } = values;
      if (Object.keys(resto).length) {
        throw new Error('--local solo admite --destino');
      }
      console.log(JSON.stringify(await construirWebLocal(destino === undefined ? WEB_LOCAL : resolve(destino))));
      return;
    }
    const destinoCloudflare = values['destino-cloudflare'];
    if (destinoCloudflare !== undefined && destinoCloudflare !== 'privado' && destinoCloudflare !== 'oficial') {
      throw new Error('Destino Cloudflare inválido');
    }
    if (values['solo-nuevo'] && destinoCloudflare === undefined) {
      throw new Error('La exportación con --solo-nuevo necesita --destino-cloudflare privado|oficial');
    }
    console.log(
      JSON.stringify(
        await construirWeb(values['revision-codigo'] ?? revisionDeOrigen(RUTAS.raiz), values.destino, {
          huellaPaquete: values['huella-paquete'],
          soloNuevo: values['solo-nuevo'],
          destinoCloudflare,
          grafoEmitido: values['grafo-emitido'],
        }),
      ),
    );
  }, 'Construcción');
}
