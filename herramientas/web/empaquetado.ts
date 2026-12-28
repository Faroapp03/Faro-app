import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  avisosInesperados,
  empaquetarMotor,
  empaquetarWorker,
  empaquetarZona,
  entradaDeLaPagina,
} from './empaquetado/construccion.ts';
import type { Observado } from './empaquetado/fuentes.ts';
import {
  codigoDeServidor,
  type FormaDelPaquete,
  type GrafoDePagina,
  grafoDePagina,
  type PaqueteNavegador,
  type ResumenDelGrafo,
} from './empaquetado/grafo.ts';
import { problemasDeCalculadas, resumenDeCalculadas } from './empaquetado/importaciones-calculadas.ts';
import { PUBLICACIONES_DEL_LECTOR } from './empaquetado/lector.ts';
import { PANEL, paginaConEntrada, seEmpaqueta, ZONA_DEL_PANEL, type Zona, zonas } from './empaquetado/zonas.ts';
import { archivosPublicados } from './publicados.ts';

export {
  comprobarGrafoEmitido,
  type FormaDelPaquete,
  type GrafoDePagina,
  type PaqueteNavegador,
  PRESUPUESTOS,
  type ResumenDelGrafo,
} from './empaquetado/grafo.ts';
export { IMPORTACIONES_CALCULADAS } from './empaquetado/importaciones-calculadas.ts';
export { paginaConEntrada, seEmpaqueta } from './empaquetado/zonas.ts';

export const FORMA_DEL_PAQUETE: FormaDelPaquete = 'compartida';
export const RESUMEN_DEL_GRAFO = 'grafo-emitido.json';

type ZonaConstruida = { readonly zona: Zona } & Awaited<ReturnType<typeof empaquetarZona>>;

function bytesDe(archivos: ReadonlyMap<string, Uint8Array>): number {
  return [...archivos.values()].reduce((suma, bytes) => suma + bytes.byteLength, 0);
}

function paginasDelPaquete(web: string, construidas: readonly ZonaConstruida[], archivos: Map<string, Uint8Array>) {
  const paginas: Record<string, GrafoDePagina> = {};
  const html = new Map<string, string>();
  const peso = (ruta: string) => archivos.get(ruta)?.byteLength ?? 0;
  for (const { archivos: propios } of construidas) {
    for (const [ruta, bytes] of propios) {
      archivos.set(ruta, bytes);
    }
  }
  for (const { zona, renombres, salidaDePagina, metafile } of construidas) {
    const nombre = (ruta: string) => renombres.get(ruta) ?? ruta;
    for (const pagina of zona.paginas) {
      const grafo = grafoDePagina(metafile, entradaDeLaPagina(salidaDePagina, pagina.ruta), nombre, peso);
      paginas[pagina.ruta] = grafo;
      const fuente = readFileSync(join(web, pagina.ruta), 'utf8');
      html.set(pagina.ruta, paginaConEntrada(pagina.ruta, fuente, grafo.entrada, grafo.estaticos));
    }
  }
  return { paginas, html };
}

async function construcciones(web: string, forma: FormaDelPaquete, observado: Observado) {
  const construidas: ZonaConstruida[] = [];
  for (const zona of zonas(web)) {
    construidas.push({ zona, ...(await empaquetarZona(web, zona, forma, observado)) });
  }
  const worker = await empaquetarWorker(web, observado);
  const motor = await empaquetarMotor(web, forma, observado.revisiones);
  const problemas = [
    ...construidas.flatMap(({ avisos }) => avisosInesperados(avisos, forma)),
    ...avisosInesperados(worker.avisos, forma),
    ...motor.avisos.map(({ text }) => text),
  ];
  return { construidas, worker, motor, problemas };
}

function fuentesSustituidas(
  web: string,
  { construidas, worker }: Awaited<ReturnType<typeof construcciones>>,
  archivos: ReadonlyMap<string, Uint8Array>,
) {
  const empaquetadas = new Set(
    [...construidas.map(({ metafile }) => metafile), worker.metafile]
      .flatMap(({ inputs }) => Object.keys(inputs))
      .filter((entrada) => entrada.endsWith('.js') && !entrada.startsWith('../') && existsSync(join(web, entrada))),
  );
  const sinAlcanzar = archivosPublicados(web).filter(
    (archivo) =>
      seEmpaqueta(archivo) &&
      !empaquetadas.has(archivo) &&
      !archivos.has(archivo) &&
      !PUBLICACIONES_DEL_LECTOR.includes(archivo),
  );
  const publicados = new Set(archivosPublicados(web));
  for (const archivo of PUBLICACIONES_DEL_LECTOR.filter((publicacion) => publicados.has(publicacion))) {
    empaquetadas.add(archivo);
  }
  return { empaquetadas, sinAlcanzar };
}

function porZona({ construidas, worker, motor }: Awaited<ReturnType<typeof construcciones>>): Record<string, number> {
  const cuenta: Record<string, number> = { motor: motor.archivos.size, worker: worker.archivos.size };
  for (const { zona, archivos } of construidas) {
    cuenta[zona.id] = [...archivos.keys()].filter((ruta) => ruta.endsWith('.js')).length;
  }
  return cuenta;
}

function incorporarMotorDeOficios(
  paginas: Record<string, GrafoDePagina>,
  archivos: Map<string, Uint8Array>,
  recursos: ReadonlyMap<string, Uint8Array>,
) {
  const ruta = 'acreditaciones.html';
  const pagina = paginas[ruta];
  const motor = [...recursos.keys()].find((archivo) => archivo.endsWith('.js'));
  const binario = [...recursos.keys()].find((archivo) => archivo.endsWith('.bin'));
  const contiene = (bytes: Uint8Array | undefined, fragmento: string) =>
    bytes && new TextDecoder().decode(bytes).includes(fragmento);
  if (
    !pagina ||
    !motor ||
    !binario ||
    recursos.size !== 2 ||
    ![pagina.entrada, ...pagina.estaticos].some((archivo) => contiene(archivos.get(archivo), motor)) ||
    !contiene(recursos.get(motor), binario.slice(binario.lastIndexOf('/') + 1))
  ) {
    throw new Error('El motor de oficios no está enlazado desde Acreditaciones');
  }
  for (const [archivo, bytes] of recursos) {
    archivos.set(archivo, bytes);
  }
  paginas[ruta] = {
    ...pagina,
    dinamicos: [...pagina.dinamicos, motor],
    bytesTotales: pagina.bytesTotales + (recursos.get(motor)?.byteLength ?? 0),
  };
}

export async function empaquetarWeb(
  web: string,
  acreditaciones: ReadonlyMap<string, Uint8Array>,
  forma: FormaDelPaquete = FORMA_DEL_PAQUETE,
  revisiones?: ReadonlyMap<string, Uint8Array>,
) {
  const observado: Observado = { calculadas: [], ...(revisiones ? { revisiones } : {}) };
  const construido = await construcciones(web, forma, observado);
  const { construidas, worker, motor } = construido;
  const archivos = new Map<string, Uint8Array>([...worker.archivos, ...motor.archivos]);
  const { paginas, html } = paginasDelPaquete(web, construidas, archivos);
  incorporarMotorDeOficios(paginas, archivos, acreditaciones);
  const { empaquetadas, sinAlcanzar } = fuentesSustituidas(web, construido, archivos);
  const servidor = codigoDeServidor(motor.metafile);
  const enPanel = construidas
    .filter(({ zona }) => zona.id !== ZONA_DEL_PANEL.id)
    .flatMap(({ metafile }) => Object.keys(metafile.inputs).filter((entrada) => entrada.startsWith(PANEL)));
  const problemas = [
    ...construido.problemas,
    ...sinAlcanzar.map((archivo) => `${archivo}: ninguna entrada de la web utiliza este módulo`),
    ...problemasDeCalculadas(observado.calculadas, (archivo) => existsSync(join(web, archivo))),
    ...enPanel.map((entrada) => `${entrada}: el panel privado no puede ir en el paquete de otra zona`),
  ];
  const js = [...archivos].filter(([ruta]) => ruta.endsWith('.js'));
  const resumen: ResumenDelGrafo = {
    forma,
    paginas,
    worker: { archivos: [...worker.archivos.keys()], bytes: bytesDe(worker.archivos) },
    motor: { entradas: motor.entradas, archivos: [...motor.archivos.keys()].sort(), bytes: bytesDe(motor.archivos) },
    totales: { js: js.length, bytes: bytesDe(new Map(js)), porZona: { ...porZona(construido), oficios: 1 } },
    servidorPorRuta: servidor.servidor,
    privados: [...servidor.privados, ...enPanel],
    contratoDelDispositivo: servidor.contrato,
    importacionesCalculadas: resumenDeCalculadas(observado.calculadas),
    fuentesEmpaquetadas: empaquetadas.size,
    fuentesSinAlcanzar: sinAlcanzar,
  };
  if (problemas.length) {
    throw new Error(`El paquete del navegador no se puede publicar:\n${problemas.join('\n')}`);
  }
  return {
    paquete: { archivos, motor: motor.archivos, resumen } satisfies PaqueteNavegador,
    html,
    empaquetadas,
  };
}

export function retirarFuentes(web: string, empaquetadas: ReadonlySet<string>): void {
  for (const fuente of empaquetadas) {
    rmSync(join(web, fuente));
  }
}
