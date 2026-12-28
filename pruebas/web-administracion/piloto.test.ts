import './idiomas.ts';
import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { PREGUNTAS, resumenDe, type TipoDeCodigo } from '../../src/encuesta/cuestionario.ts';
import {
  csvDeResultados,
  enlacesCompletos,
  nombreDeArchivo,
  textoDelCorreo,
} from '../../web/administracion/archivos-piloto.js';
import type { EstadoClientePanel } from '../../web/administracion/cliente.js';
import { crearOperacionesEncuesta, leerResultadosEncuesta } from '../../web/administracion/cliente-encuesta.js';
import { TEXTOS_PILOTO as CATALA } from '../../web/idiomas/ca/panel-piloto.js';
import { activarIdiomaPanel } from './idiomas.ts';
import { enRonda } from './ronda-encuesta.ts';

const INICIO = 1_000_000;
const INACTIVIDAD = 900_000;
const ABSOLUTA = 28_800_000;
const GRUPOS_FIJOS = 6;
const SESION = {
  estado: 'activa',
  iniciadaEn: INICIO,
  ultimaActividadEn: INICIO,
  caducaPorInactividadEn: INICIO + INACTIVIDAD,
  caducaAbsolutaEn: INICIO + ABSOLUTA,
};
const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const codigo = (tipo: 'PART' | 'PROF', i: number) =>
  `${tipo}${'-0000'.repeat(GRUPOS_FIJOS)}-000${'0123456789ABCDEF'[i]}`;
const lote = (cambios: Record<string, unknown> = {}) => ({
  id: ID,
  numero: 1,
  tipo: 'participante',
  nombre: 'Fundació Àgora',
  emitidos: 3,
  consumidos: 0,
  sinUsar: 3,
  ...cambios,
});
function recuentosDe(tipo: TipoDeCodigo, respuestas: number, cuentas: Record<string, Record<string, number>>) {
  const preguntas = Object.fromEntries(
    Object.entries(PREGUNTAS[tipo]).map(([pregunta, admitidos]) => {
      const valores = Object.fromEntries(admitidos.map((v) => [v, cuentas[pregunta]?.[v] ?? 0]));
      const denominador = Object.values(valores).reduce((a, b) => a + b, 0);
      return [pregunta, { denominador, valores, ...resumenDe(tipo, pregunta, valores) }];
    }),
  );
  return { respuestas, preguntas };
}
const PROFESIONALES = 3;
function cerrada() {
  return enRonda({
    cuestionario: 'faro-piloto-3',
    abierta: false,
    lotes: [lote({ consumidos: 2, sinUsar: 0 })],
    totales: {
      participante: { emitidos: 3, consumidos: 2, sinUsar: 0 },
      profesional: { emitidos: 3, consumidos: 3, sinUsar: 0 },
    },
    recuentos: {
      participante: recuentosDe('participante', 2, {
        informe: { visto: 1, sin_ver: 1 },
        ocupacion: { si: 1 },
        comprension: { 4: 1 },
        confianza: { 4: 1 },
        formacion: { sin_ver: 1 },
        facilidad: { 4: 2 },
        dificultad: { nada: 2 },
        acompanamiento: { por_mi_cuenta: 2 },
        recomendacion: { si: 2 },
      }),
      profesional: recuentosDe('profesional', PROFESIONALES, {
        ayudaOrientacion: { 4: 2, 5: 1 },
        explicarCambio: { 3: 3 },
        encajeFormacion: { 4: 3 },
        fiabilidad: { 5: 3 },
        mejora: { accesibilidad: 3 },
      }),
    },
  });
}
const abierta = () => {
  const { version: _version, ronda: _ronda, rondas: _rondas, ...resto } = cerrada();
  return enRonda({ ...resto, abierta: true, recuentos: null });
};

function operaciones(respuesta: { estado: number; cuerpo: unknown }) {
  const pedidos: { ruta: string; cuerpo: object }[] = [];
  const activaciones: unknown[] = [];
  const privado = {
    estado: {
      estado: 'activa',
      controles: { version: 2, revision: 1 },
      conflicto: false,
    } as unknown as EstadoClientePanel,
    token: 'token',
    trabajo: null,
    sesion: SESION,
  };
  const ops = crearOperacionesEncuesta(privado as never, {
    ejecutar: async (_p, _o, accion) => {
      await accion({ mutacion: false } as never);
      return privado.estado;
    },
    enviar: async (_p, _t, pedido) => {
      pedidos.push({ ruta: pedido.ruta, cuerpo: pedido.cuerpo });
      return respuesta;
    },
    vigente: () => true,
    rechazar: (r) => {
      throw new Error(`rechazada ${r.estado}`);
    },
    activar: (_p, datos) => {
      activaciones.push(datos.sesion);
    },
  });
  return { ops, pedidos, activaciones };
}

test('crear un lote envía nombre, tipo y cantidad y devuelve los enlaces del contrato, solo a quien los pidió', async () => {
  const codigos = [0, 1, 2].map((i) => {
    const c = codigo('PART', i);
    return { codigo: c, enlaceRelativo: `/inicio.html#invitacion=${c}` };
  });
  const { ops, pedidos } = operaciones({
    estado: 200,
    cuerpo: { estado: 'activa', sesion: SESION, lote: lote(), codigos },
  });
  const creado = await ops.crearLoteEncuesta({ tipo: 'participante', cantidad: 3, nombre: 'Fundació Àgora' });
  assert.deepEqual(pedidos, [
    { ruta: 'encuesta/crear-lote', cuerpo: { tipo: 'participante', cantidad: 3, nombre: 'Fundació Àgora' } },
  ]);
  assert.ok(creado && 'codigos' in creado);
  assert.equal(
    enlacesCompletos(creado.codigos, 'https://faro.example'),
    codigos.map((c) => `https://faro.example${c.enlaceRelativo}`).join('\n'),
  );
  for (const malo of [`/encuesta.html#codigo=${codigos[0]?.codigo}`, `/inicio.html#invitacion=${codigo('PROF', 0)}`]) {
    const otro = operaciones({
      estado: 200,
      cuerpo: {
        estado: 'activa',
        sesion: SESION,
        lote: lote(),
        codigos: [{ codigo: codigos[0]?.codigo, enlaceRelativo: malo }, ...codigos.slice(1)],
      },
    });
    await assert.rejects(otro.ops.crearLoteEncuesta({ tipo: 'participante', cantidad: 3, nombre: 'Fundació Àgora' }));
  }
});

test('lote pequeño, encuesta cerrada, límite de lotes y cuestionario anterior vuelven como error propio', async () => {
  const casos = [
    [{ estado: 400, cuerpo: { error: 'lote_demasiado_pequeno', minimo: 3 } }, 'lote_demasiado_pequeno'],
    [{ estado: 409, cuerpo: { error: 'encuesta_cerrada' } }, 'encuesta_cerrada'],
    [{ estado: 409, cuerpo: { error: 'limite_lotes' } }, 'limite_lotes'],
    [{ estado: 409, cuerpo: { error: 'cuestionario_anterior' } }, 'cuestionario_anterior'],
  ] as const;
  for (const [respuesta, error] of casos) {
    const { ops, activaciones } = operaciones(respuesta);
    assert.deepEqual(await ops.crearLoteEncuesta({ tipo: 'profesional', cantidad: 3, nombre: 'Entidad' }), { error });
    assert.deepEqual(activaciones, [SESION], 'el panel queda libre con la sesión confirmada');
  }
  const generico = operaciones({ estado: 400, cuerpo: { error: 'solicitud_invalida' } });
  await assert.rejects(generico.ops.crearLoteEncuesta({ tipo: 'profesional', cantidad: 3, nombre: 'Entidad' }), /400/);
  for (const operacion of ['consultarEncuesta', 'cerrarEncuesta'] as const) {
    const { ops } = operaciones({ estado: 409, cuerpo: { error: 'cuestionario_anterior' } });
    assert.deepEqual(await ops[operacion](), { error: 'cuestionario_anterior' }, operacion);
  }
});

test('el lector de resultados es cerrado: con la encuesta abierta no admite recuentos', () => {
  assert.equal(leerResultadosEncuesta(abierta()).recuentos, null);
  assert.equal(leerResultadosEncuesta(cerrada()).recuentos?.participante.respuestas, 2);
  assert.throws(() => leerResultadosEncuesta({ ...abierta(), recuentos: cerrada().recuentos }));
  assert.throws(() => leerResultadosEncuesta({ ...cerrada(), recuentos: null }));
  assert.throws(() => leerResultadosEncuesta({ ...cerrada(), extra: 1 }));
  assert.throws(() => leerResultadosEncuesta({ ...cerrada(), lotes: [lote({ nombre: 'dos\nlíneas' })] }));
  assert.throws(() => leerResultadosEncuesta({ ...cerrada(), lotes: [lote({ consumidos: 3, sinUsar: 1 })] }));
  assert.throws(() => leerResultadosEncuesta({ ...cerrada(), cuestionario: 'faro-piloto-1' }));
  assert.throws(() => leerResultadosEncuesta({ ...cerrada(), version: 1 }));
  const metaImposible = cerrada();
  const ocupacion = metaImposible.recuentos.participante.preguntas.ocupacion as { meta: { favorables: number } };
  ocupacion.meta.favorables = 2;
  assert.throws(() => leerResultadosEncuesta(metaImposible));
  const leidos = leerResultadosEncuesta(cerrada());
  assert.equal(leidos.cuestionario, 'faro-piloto-3');
  assert.deepEqual(leidos.recuentos?.participante.preguntas.formacion?.meta, {
    criterio: 'proporcion',
    favorables: 0,
    base: 0,
    fueraDeLaBase: 1,
    objetivo: 90,
  });
});

test('archivo de enlaces y texto del correo, generados en el navegador, en los dos idiomas', () => {
  activarIdiomaPanel('es');
  assert.equal(
    nombreDeArchivo('Fundació Àgora / BCN', 'faro-invitaciones'),
    'faro-invitaciones-fundacio-agora-bcn.txt',
  );
  assert.equal(nombreDeArchivo('···', 'faro-invitaciones'), 'faro-invitaciones-entidad.txt');
  const correo = textoDelCorreo({ nombre: 'Fundació Àgora', tipo: 'participante', cantidad: 25 });
  assert.match(correo, /^Hola, equipo de Fundació Àgora:/u);
  assert.match(correo, /25 enlaces de invitación/u);
  assert.match(correo, /Cada enlace es para una sola persona/u);
  assert.match(correo, /anónima/u);
  assert.match(correo, /responder una sola vez/u);
  assert.match(correo, /contraseña general del sitio/u);
  assert.doesNotMatch(textoDelCorreo({ nombre: 'Entidad', tipo: 'participante', cantidad: 2 }, false), /contraseña/u);
  activarIdiomaPanel('ca');
  const catala = textoDelCorreo({ nombre: 'Fundació Àgora', tipo: 'profesional', cantidad: 4 });
  assert.match(catala, /4 enllaços d’invitació per a professionals d’orientació de la prova pilot/u);
  assert.match(catala, /contrasenya general del lloc/u);
  assert.doesNotMatch(textoDelCorreo({ nombre: 'Entitat', tipo: 'profesional', cantidad: 2 }, false), /contrasenya/u);
  activarIdiomaPanel('es');
});

test('el CSV mantiene el total sin desglosar preguntas reservadas', () => {
  activarIdiomaPanel('es');
  const datos = cerrada();
  const participante = datos.recuentos.participante;
  const preguntas = Object.fromEntries(Object.keys(participante.preguntas).map((clave) => [clave, null]));
  const resultado = leerResultadosEncuesta({
    ...datos,
    recuentos: { ...datos.recuentos, participante: { ...participante, preguntas } },
  });
  const csv = csvDeResultados(resultado);
  assert.match(csv, /respuestas;participante;respuestas;;Respuestas recibidas;2;;;/u);
  assert.match(csv, /privacidad;participante;;;Se omiten preguntas/u);
  assert.doesNotMatch(csv, /participante;(?!respuestas;|;)|entidad|lote|ronda|invitaciones_|2026-/iu);
  assert.match(csv, /profesional;ayudaOrientacion;/u);
});

test('el CSV conserva los denominadores y omite los nombres, fechas y cupos del panel', () => {
  activarIdiomaPanel('es');
  const base = cerrada();
  const ronda = { ...base.ronda, nombre: '+Ronda' };
  const resultados = leerResultadosEncuesta({
    ...base,
    ronda,
    rondas: [ronda],
    lotes: [lote({ nombre: '=HIPERVINCULO("x")', consumidos: 2, sinUsar: 0 })],
  });
  const csv = csvDeResultados(resultados);
  const lineas = csv.replace('\uFEFF', '').split('\r\n');
  assert.equal(lineas[0], 'apartado;tipo;pregunta;valor;texto;recuento;denominador;porcentaje;media');
  assert.equal(lineas[1], 'cuestionario;;;faro-piloto-3;Cuestionario de la encuesta;;;;');
  assert.doesNotMatch(csv, /hipervinculo|entidad|invitaciones_|lote|ronda|descarga|2026-/iu);
  assert.throws(() => csvDeResultados({ ...resultados, abierta: true }));
  const esperadas = [
    'respuestas;participante;informe;sin_ver;¿Has podido ver tu informe de Faro? · No he podido llegar a verlo;1;2;50,0;',
    'respuestas;participante;ocupacion;si;¿La ocupación de tu informe se corresponde con tu trabajo? · Sí;1;1;100,0;',
    'indicador;participante;ocupacion;meta_favorables;¿La ocupación de tu informe se corresponde con tu trabajo? · Meta del piloto: al menos el 90 % de respuestas favorables;1;1;100,0;',
    'respuestas;participante;recomendacion;si;¿Recomendarías Faro a alguien en tu situación? · Sí;2;2;100,0;',
    'indicador;participante;formacion;meta_favorables;¿Cuánto te ha ayudado Faro a decidir qué formación buscar? · Meta del piloto: al menos el 90 % de respuestas favorables;0;0;;',
    'indicador;participante;formacion;fuera_de_la_base;¿Cuánto te ha ayudado Faro a decidir qué formación buscar? · Fuera de la base: no llegaron a ver la propuesta de formación;1;1;;',
    'respuestas;profesional;respuestas;;Respuestas recibidas;3;;;',
    'respuestas;profesional;ayudaOrientacion;4;¿Cuánto te ha ayudado Faro en tu trabajo de orientación con las personas que has atendido? · 4, Bastante;2;3;66,7;',
    'indicador;profesional;ayudaOrientacion;media;¿Cuánto te ha ayudado Faro en tu trabajo de orientación con las personas que has atendido? · Media sobre 5 (suma de puntos y respuestas);13;3;;4,3',
    'indicador;profesional;ayudaOrientacion;meta_media;¿Cuánto te ha ayudado Faro en tu trabajo de orientación con las personas que has atendido? · Meta del piloto: media de al menos 4 sobre 5;;;;4',
    'respuestas;profesional;mejora;accesibilidad;¿Qué mejorarías primero para usar Faro en tus sesiones? · La accesibilidad;3;3;100,0;',
  ];
  for (const linea of esperadas) {
    assert.ok(lineas.includes(linea), linea);
  }
  const conSeparador = csvDeResultados(
    leerResultadosEncuesta({ ...cerrada(), lotes: [lote({ nombre: 'Uno; dos', consumidos: 2, sinUsar: 0 })] }),
  );
  assert.doesNotMatch(conSeparador, /Uno; dos/u);
});

const turno = () => new Promise((resolver) => setImmediate(resolver));
function activaDePrueba(): EstadoClientePanel {
  return {
    estado: 'activa',
    ocupado: false,
    conflicto: false,
    aviso: null,
    datos: null,
    trabajos: null,
    activacion: null,
    sesion: SESION as never,
    controles: { version: 2, revision: 1, api: 'habilitada', mcp: false, a2a: false },
  };
}

test('pantalla Piloto: consultar, crear un lote, ver sus enlaces y olvidarlos al salir del apartado', async (t) => {
  const { prepararPanel, respuestasEncuesta } = await import('./panel-dom.ts');
  const p = await prepararPanel(t);
  p.publicar(activaDePrueba());
  assert.equal(p.campo('encuesta').hidden, false);
  assert.equal(p.campo('encuesta-campos').disabled, true, 'sin lectura no se crean lotes');
  respuestasEncuesta.consultar = { encuesta: leerResultadosEncuesta(abierta()) };
  p.campo('consultar-encuesta').dispatchEvent(new Event('click'));
  await turno();
  assert.ok(p.llamadas.includes('encuesta'));
  assert.match(p.campo('encuesta-lotes').textContent, /Fundació Àgora/u);
  assert.match(p.campo('encuesta-resultados').textContent, /comparar dos lecturas seguidas/u);
  assert.equal(p.campo('encuesta-campos').disabled, false);
  p.campo('encuesta-cantidad').value = '3';
  p.campo('encuesta-formulario').dispatchEvent(new Event('submit', { cancelable: true }));
  await turno();
  assert.equal(p.llamadas.includes('crear-lote'), false);
  assert.match(p.campo('encuesta-estado').textContent, /Escribe el nombre de la entidad/u);
  const codigos = [0, 1, 2].map((i) => ({
    codigo: codigo('PART', i),
    enlaceRelativo: `/inicio.html#invitacion=${codigo('PART', i)}`,
  }));
  respuestasEncuesta.crearLote = {
    lote: { ...lote(), numero: 2, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
    codigos,
  };
  p.campo('encuesta-nombre').value = 'Fundació Àgora';
  p.campo('encuesta-tipo-participante').checked = true;
  p.campo('encuesta-formulario').dispatchEvent(new Event('submit', { cancelable: true }));
  await turno();
  assert.deepEqual(p.registros.at(-1), { nombre: 'Fundació Àgora', cantidad: 3, tipo: 'participante' });
  assert.equal(p.campo('encuesta-enlaces').hidden, false);
  assert.equal(
    p.campo('encuesta-lista').value,
    codigos.map((c) => `https://faro.prueba${c.enlaceRelativo}`).join('\n'),
  );
  assert.doesNotMatch(p.campo('encuesta-correo').value, /contraseña general del sitio/u);
  assert.match(p.campo('encuesta-enlaces-para').textContent, /Fundació Àgora \(3\)/u);
  (globalThis as unknown as { location: { hash: string } }).location.hash = '#panel-fuentes';
  p.ventana.dispatchEvent(new Event('hashchange'));
  assert.equal(p.campo('encuesta-enlaces').hidden, true);
  assert.equal(p.campo('encuesta-lista').value, '');
  assert.equal(p.campo('encuesta-correo').value, '');
});

test('pantalla Piloto: cerrar pide confirmación definitiva y muestra los recuentos con su denominador', async (t) => {
  const { prepararPanel, respuestasEncuesta } = await import('./panel-dom.ts');
  const p = await prepararPanel(t);
  p.publicar(activaDePrueba());
  respuestasEncuesta.consultar = { encuesta: leerResultadosEncuesta(abierta()) };
  p.campo('consultar-encuesta').dispatchEvent(new Event('click'));
  await turno();
  p.alConfirmar(() => false);
  p.campo('encuesta-cerrar').dispatchEvent(new Event('click'));
  await turno();
  assert.match(
    p.confirmaciones.at(-1) ?? '',
    /Es definitivo.*Los enlaces dejarán de funcionar.*10 respuestas.*3 de profesionales.*una sola entidad/u,
  );
  assert.equal(p.llamadas.includes('cerrar-encuesta'), false);
  p.alConfirmar(() => true);
  respuestasEncuesta.cerrar = { encuesta: leerResultadosEncuesta(cerrada()) };
  p.campo('encuesta-cerrar').dispatchEvent(new Event('click'));
  await turno();
  const texto = p.campo('encuesta-resultados').textContent;
  assert.match(texto, /Cuestionario: faro-piloto-3\./u);
  assert.match(texto, /No he podido llegar a verlo: 1 de 2 \(50,0 %\)/u);
  assert.match(texto, /Sí: 1 de 1 \(100,0 %\)/u);
  assert.match(texto, /Meta del piloto: al menos el 90 %\. Resultado: 1 de 1 \(100,0 %\)\./u);
  assert.match(texto, /Quedan fuera de la base porque no llegaron a ver la propuesta de formación: 1 de 1\./u);
  assert.match(texto, /4, Bastante: 2 de 3 \(66,7 %\)/u);
  assert.match(texto, /Media: 4,3 sobre 5, con 3 respuestas\./u);
  assert.match(texto, /Meta del piloto: una media de al menos 4 sobre 5\./u);
  assert.match(texto, /Solo hay 2 respuestas de este grupo/u);
  assert.match(texto, /no se puede generalizar/u);
  assert.equal(p.campo('encuesta-csv').hidden, false);
  assert.equal(p.campo('encuesta-campos').disabled, true, 'cerrada no admite lotes nuevos');
});

test('si otra sesión ya la cerró, crear un lote vuelve a leer la encuesta y la muestra cerrada', async (t) => {
  const { prepararPanel, respuestasEncuesta } = await import('./panel-dom.ts');
  const p = await prepararPanel(t);
  p.publicar(activaDePrueba());
  respuestasEncuesta.consultar = { encuesta: leerResultadosEncuesta(abierta()) };
  p.campo('consultar-encuesta').dispatchEvent(new Event('click'));
  await turno();
  respuestasEncuesta.crearLote = { error: 'encuesta_cerrada' };
  respuestasEncuesta.consultar = { encuesta: leerResultadosEncuesta(cerrada()) };
  p.campo('encuesta-nombre').value = 'Entidad';
  p.campo('encuesta-cantidad').value = '5';
  p.campo('encuesta-formulario').dispatchEvent(new Event('submit', { cancelable: true }));
  await turno();
  await turno();
  assert.equal(p.llamadas.filter((l) => l === 'encuesta').length, 2, 'se vuelve a consultar');
  assert.match(
    p.campo('encuesta-estado').textContent,
    /No hay ninguna ronda abierta, así que no se pueden crear lotes nuevos/u,
  );
  assert.equal(p.campo('encuesta-campos').disabled, true);
  assert.equal(p.campo('encuesta-cerrar').disabled, true);
  assert.equal(p.campo('encuesta-csv').hidden, false);
});

test('si la instalación guarda respuestas de un cuestionario anterior, el panel dice qué ha pasado y qué hacer', async (t) => {
  const { prepararPanel, respuestasEncuesta } = await import('./panel-dom.ts');
  const p = await prepararPanel(t);
  p.publicar(activaDePrueba());
  respuestasEncuesta.consultar = { error: 'cuestionario_anterior' };
  p.campo('consultar-encuesta').dispatchEvent(new Event('click'));
  await turno();
  const aviso = p.campo('encuesta-estado').textContent;
  assert.match(aviso, /^Esta instalación guarda respuestas de un cuestionario anterior/u);
  assert.match(aviso, /cierra allí la ronda abierta y descarga sus resultados/u);
  assert.equal(p.campo('encuesta-campos').disabled, true);
  assert.equal(p.campo('encuesta-cerrar').disabled, true);
  assert.equal(p.campo('encuesta-csv').hidden, true);
  activarIdiomaPanel('ca');
  p.campo('consultar-encuesta').dispatchEvent(new Event('click'));
  await turno();
  assert.match(
    p.campo('encuesta-estado').textContent,
    /^Aquesta instal·lació guarda respostes d’un qüestionari anterior/u,
  );
  activarIdiomaPanel('es');
});

const RESPUESTAS_MAXIMAS = 25;
const ESTADO_CORRECTO = 200;
const enlaceCompartido = () => {
  const unico = codigo('PART', 0);
  return { codigo: unico, enlaceRelativo: `/inicio.html#invitacion=${unico}` };
};

test('un lote compartido pide «compartido» y recibe un solo enlace; el de por persona exige uno por invitación', async () => {
  const enlace = enlaceCompartido();
  const pedido = { tipo: 'participante', cantidad: RESPUESTAS_MAXIMAS, nombre: 'Fundació Àgora', compartido: true };
  const cuerpo = {
    estado: 'activa',
    sesion: SESION,
    lote: lote({ emitidos: RESPUESTAS_MAXIMAS, sinUsar: RESPUESTAS_MAXIMAS }),
    codigos: [enlace],
  };
  const { ops, pedidos } = operaciones({ estado: ESTADO_CORRECTO, cuerpo });
  const creado = await ops.crearLoteEncuesta(pedido as never);
  assert.deepEqual(pedidos, [{ ruta: 'encuesta/crear-lote', cuerpo: pedido }]);
  assert.ok(creado && 'codigos' in creado);
  assert.deepEqual(creado.codigos, [enlace]);
  const porPersona = { tipo: 'participante', cantidad: RESPUESTAS_MAXIMAS, nombre: 'Fundació Àgora' } as const;
  await assert.rejects(operaciones({ estado: ESTADO_CORRECTO, cuerpo }).ops.crearLoteEncuesta(porPersona));
  const tres = [0, 1, 2].map((i) => ({
    codigo: codigo('PART', i),
    enlaceRelativo: `/inicio.html#invitacion=${codigo('PART', i)}`,
  }));
  const conTres = operaciones({ estado: ESTADO_CORRECTO, cuerpo: { ...cuerpo, lote: lote(), codigos: tres } });
  await assert.rejects(conTres.ops.crearLoteEncuesta({ ...pedido, cantidad: tres.length } as never));
});

test('el correo de un lote compartido explica que el enlace se reenvía y deja de valer, en los dos idiomas', () => {
  activarIdiomaPanel('es');
  const lote = {
    nombre: 'Fundació Àgora',
    tipo: 'participante',
    cantidad: RESPUESTAS_MAXIMAS,
    compartido: true,
  } as const;
  const correo = textoDelCorreo(lote);
  assert.match(correo, /^Hola, equipo de Fundació Àgora:/u);
  assert.match(correo, /un enlace de invitación para el piloto de Faro, válido para 25 respuestas/u);
  assert.match(correo, /Cuando se hayan recibido 25 respuestas, el enlace dejará de valer/u);
  assert.match(correo, /Pedid que cada persona responda una sola vez/u);
  assert.match(correo, /El enlace va a continuación/u);
  assert.doesNotMatch(correo, /Cada enlace es para una sola persona|uno por línea/u);
  activarIdiomaPanel('ca');
  const catala = textoDelCorreo({ ...lote, tipo: 'profesional' });
  assert.match(catala, /un enllaç d’invitació per a professionals d’orientació de la prova pilot de Faro/u);
  assert.match(catala, /l’enllaç deixarà de valer/u);
  activarIdiomaPanel('es');
});

async function panelEnModoCompartido(t: TestContext) {
  const { prepararPanel, respuestasEncuesta } = await import('./panel-dom.ts');
  const p = await prepararPanel(t);
  p.publicar(activaDePrueba());
  respuestasEncuesta.consultar = { encuesta: leerResultadosEncuesta(abierta()) };
  p.campo('consultar-encuesta').dispatchEvent(new Event('click'));
  await turno();
  assert.equal(p.campo('encuesta-cantidad-etiqueta').textContent, '¿Cuántas invitaciones?');
  p.campo('encuesta-modo-compartido').checked = true;
  p.campo('encuesta-modo-compartido').dispatchEvent(new Event('change'));
  p.campo('encuesta-nombre').value = 'Fundació Àgora';
  p.campo('encuesta-tipo-participante').checked = true;
  return { p, respuestasEncuesta };
}

test('pantalla Piloto: el modo compartido pide respuestas máximas y avisa con su propio error', async (t) => {
  const { p } = await panelEnModoCompartido(t);
  assert.equal(p.campo('encuesta-cantidad-etiqueta').textContent, 'Respuestas máximas');
  assert.match(p.campo('encuesta-cantidad-ayuda').textContent, /el enlace deja de valer/u);
  assert.equal(p.campo('encuesta-cantidad-etiqueta').dataset.texto, 'panel.piloto.cantidad-compartido');
  p.campo('encuesta-cantidad').value = '201';
  p.campo('encuesta-formulario').dispatchEvent(new Event('submit', { cancelable: true }));
  await turno();
  assert.equal(p.llamadas.includes('crear-lote'), false);
  assert.match(p.campo('encuesta-estado').textContent, /número entero de respuestas entre 3 y 200/u);
  p.campo('encuesta-modo-compartido').checked = false;
  p.campo('encuesta-modo-persona').checked = true;
  p.campo('encuesta-modo-persona').dispatchEvent(new Event('change'));
  assert.equal(p.campo('encuesta-cantidad-etiqueta').textContent, '¿Cuántas invitaciones?');
});

async function crearLoteCompartido({ p, respuestasEncuesta }: Awaited<ReturnType<typeof panelEnModoCompartido>>) {
  const enlace = enlaceCompartido();
  respuestasEncuesta.crearLote = {
    lote: lote({
      numero: 2,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      emitidos: RESPUESTAS_MAXIMAS,
      sinUsar: RESPUESTAS_MAXIMAS,
    }),
    codigos: [enlace],
  };
  p.campo('encuesta-cantidad').value = String(RESPUESTAS_MAXIMAS);
  p.campo('encuesta-formulario').dispatchEvent(new Event('submit', { cancelable: true }));
  await turno();
  return enlace;
}

test('pantalla Piloto: un lote compartido pide «compartido», muestra un solo enlace y su correo', async (t) => {
  const panel = await panelEnModoCompartido(t);
  const { p } = panel;
  const enlace = await crearLoteCompartido(panel);
  assert.deepEqual(p.registros.at(-1), {
    nombre: 'Fundació Àgora',
    cantidad: RESPUESTAS_MAXIMAS,
    tipo: 'participante',
    compartido: true,
  });
  assert.equal(p.campo('encuesta-lista').value, `https://faro.prueba${enlace.enlaceRelativo}`);
  assert.match(
    p.campo('encuesta-enlaces-para').textContent,
    /Enlace compartido para Fundació Àgora \(hasta 25 respuestas\)/u,
  );
  assert.match(p.campo('encuesta-estado').textContent, /un enlace compartido para Fundació Àgora, válido para 25/u);
  assert.match(p.campo('encuesta-correo').value, /Reenviadlo a las personas participantes/u);
});

const BLOQUE_COMPARTIDO = [
  ['encuesta-enlaces-titulo', 'panel.piloto.enlaces.encabezado-compartido', 'Enlace para enviar'],
  ['encuesta-lista-etiqueta', 'panel.piloto.enlaces.lista-compartido', 'Enlace compartido'],
  ['encuesta-copiar', 'panel.piloto.copiar-compartido', 'Copiar el enlace'],
  ['encuesta-descargar', 'panel.piloto.descargar-compartido', 'Descargar el enlace en un archivo de texto'],
  ['encuesta-olvidar', 'panel.piloto.olvidar-compartido', 'Ocultar y olvidar el enlace'],
] as const;

test('pantalla Piloto: con un lote compartido el bloque de enlaces y sus avisos hablan de un solo enlace', async (t) => {
  const panel = await panelEnModoCompartido(t);
  const { p } = panel;
  await crearLoteCompartido(panel);
  for (const [id, clave, texto] of BLOQUE_COMPARTIDO) {
    assert.equal(p.campo(id).dataset.texto, clave, id);
    assert.equal(p.campo(id).textContent, texto, id);
  }
  assert.equal(p.campo('encuesta-enlaces-aviso').dataset.texto, 'panel.piloto.enlaces.aviso-compartido');
  assert.match(p.campo('encuesta-enlaces-aviso').textContent, /^Este enlace solo se puede ver ahora: .*Cópialo/u);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true });
  t.after(() => Reflect.deleteProperty(navigator, 'clipboard'));
  p.campo('encuesta-copiar').dispatchEvent(new Event('click'));
  await turno();
  assert.equal(p.campo('encuesta-estado').textContent, 'Enlace copiado. Pégalo en el correo a la entidad.');
  p.campo('encuesta-olvidar').dispatchEvent(new Event('click'));
  await turno();
  assert.match(p.campo('encuesta-estado').textContent, /^El enlace se ha retirado de la pantalla/u);
});

test('el bloque de un lote compartido también va en singular en catalán, y el siguiente por persona vuelve al plural', async (t) => {
  const claves = [
    ...BLOQUE_COMPARTIDO.map(([, clave]) => clave),
    'panel.piloto.enlaces.aviso-compartido',
    'panel.piloto.copiados-compartido',
    'panel.piloto.olvidados-compartido',
  ];
  for (const clave of claves) {
    const texto = Reflect.get(CATALA, clave);
    assert.equal(typeof texto, 'string', clave);
    assert.match(String(texto), /enllaç/iu, clave);
    assert.doesNotMatch(String(texto), /enllaços/iu, clave);
  }
  const panel = await panelEnModoCompartido(t);
  const { p, respuestasEncuesta } = panel;
  await crearLoteCompartido(panel);
  p.campo('encuesta-modo-compartido').checked = false;
  p.campo('encuesta-modo-persona').checked = true;
  p.campo('encuesta-modo-persona').dispatchEvent(new Event('change'));
  const codigos = [0, 1, 2].map((i) => ({ codigo: codigo('PART', i), enlaceRelativo: `/x#invitacion=${i}` }));
  respuestasEncuesta.crearLote = {
    lote: { ...lote(), numero: 3, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' },
    codigos,
  };
  p.campo('encuesta-cantidad').value = '3';
  p.campo('encuesta-formulario').dispatchEvent(new Event('submit', { cancelable: true }));
  await turno();
  assert.equal(p.campo('encuesta-lista-etiqueta').dataset.texto, 'panel.piloto.enlaces.lista');
  assert.equal(p.campo('encuesta-lista-etiqueta').textContent, 'Enlaces, uno por línea');
  assert.equal(p.campo('encuesta-copiar').textContent, 'Copiar todos los enlaces');
  assert.equal(p.campo('encuesta-enlaces-aviso').dataset.texto, 'panel.piloto.enlaces.aviso');
});
