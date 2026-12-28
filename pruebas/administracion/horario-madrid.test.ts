import assert from 'node:assert/strict';
import test from 'node:test';
import { prepararAvisoVigilante } from '../../src/administracion/aviso-vigilante.ts';
import { configuracionProgramadaDelEntorno } from '../../src/administracion/configuracion-programada.ts';
import {
  CRON_TRIGGER_MADRID,
  CRONS_MADRID,
  esEventoMadrid,
  eventoMadridDelDia,
  mismoTurnoAlVolverAUTC,
  ultimoEventoMadrid,
} from '../../src/administracion/horario-madrid.ts';
import { comprobarEventoProgramado } from '../../src/administracion/programada.ts';
import { evaluarVigilante } from '../../src/administracion/vigilante.ts';
import { atenderEventoProgramado } from '../../src/plataforma/cloudflare/programada-worker.ts';
import { CONFIG_VIGILANTE, entradasVigilante } from '../ayudas/vigilante.ts';

const CONFIG = { version: 2, habilitada: true, cron: '15 5 * * *', zona: 'Europe/Madrid' } as const;
const MINUTO = 60_000;
const MINUTOS_HORA = 60;
const MINUTO_DISPARO = 15;
const HORAS_DEL_TRIGGER = ['03', '04', '05'] as const;
const DIA = 86_400_000;

test('cada día de diez años tiene exactamente un disparador a las 05:15 civiles', () => {
  const inicio = Date.parse('2025-01-01T00:00:00Z');
  const fin = Date.parse('2035-01-01T00:00:00Z');
  for (let dia = inicio; dia < fin; dia += DIA) {
    const validos = CRONS_MADRID.filter((cron) => {
      const hora = Number(cron.split(' ')[1]);
      return esEventoMadrid(dia + (hora * MINUTOS_HORA + MINUTO_DISPARO) * MINUTO, cron);
    });
    assert.equal(validos.length, 1, new Date(dia).toISOString());
    assert.equal(eventoMadridDelDia(dia).cron, validos[0]);
  }
});

test('los cambios de hora desplazan UTC, conservando el mismo horario civil', () => {
  for (const [dia, esperado] of [
    ['2026-03-28', '2026-03-28T04:15:00.000Z'],
    ['2026-03-29', '2026-03-29T03:15:00.000Z'],
    ['2026-10-24', '2026-10-24T03:15:00.000Z'],
    ['2026-10-25', '2026-10-25T04:15:00.000Z'],
  ]) {
    assert.equal(new Date(eventoMadridDelDia(Date.parse(`${dia}T00:00:00Z`)).eventoEn).toISOString(), esperado);
  }
  assert.equal(ultimoEventoMadrid(Date.parse('2026-10-25T04:00:00Z')), Date.parse('2026-10-24T03:15:00Z'));
  assert.equal(ultimoEventoMadrid(Date.parse('2026-10-25T04:15:00Z')), Date.parse('2026-10-25T04:15:00Z'));
});

test('configuración nueva es cerrada y la anterior conserva UTC', () => {
  const leer = (o: unknown) => configuracionProgramadaDelEntorno({ FARO_ACTUALIZACION_PROGRAMADA: JSON.stringify(o) });
  assert.deepEqual(leer(CONFIG), CONFIG);
  assert.deepEqual(leer({ version: 1, habilitada: true, cron: '15 4 * * *' }), {
    version: 1,
    habilitada: true,
    cron: '15 4 * * *',
  });
  assert.throws(() => leer({ ...CONFIG, zona: 'UTC' }));
  assert.throws(() => leer({ ...CONFIG, cron: '15 4 * * *' }));
  assert.throws(() => leer({ version: 1, habilitada: true, cron: '15 4 * * *', zona: 'Europe/Madrid' }));
});

test('recuperación extraordinaria representa el evento diario correcto en verano', () => {
  const config = { ...CONFIG, recuperarEl: '2026-03-29' };
  const entrada = { eventoEn: Date.parse('2026-03-29T06:00:00Z'), cron: '0 6 29 3 *' };
  const resultado = comprobarEventoProgramado(entrada, config);
  assert.deepEqual(resultado, { eventoEn: Date.parse('2026-03-29T03:15:00Z'), cron: '15 3 * * *', recuperacion: true });
  assert.deepEqual(comprobarEventoProgramado(resultado, config), resultado);
});

test('el cron literal combinado despacha una vez y conserva el latido en ambas estaciones', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2027-01-01T00:00:00Z'));
  for (const [dia, horaCorrecta] of [
    ['2026-03-29', '03'],
    ['2026-10-25', '04'],
  ]) {
    const solicitudes: unknown[] = [];
    let evaluaciones = 0;
    const montaje = {
      obtenerPanel: async () => ({
        ejecutarProgramada: async (solicitud: unknown) => {
          solicitudes.push(solicitud);
        },
      }),
      prepararAviso: async () => async () => {
        evaluaciones++;
      },
    };
    const variables = {
      FARO_ACTUALIZACION_PROGRAMADA: JSON.stringify(CONFIG),
      FARO_VIGILANTE: JSON.stringify(CONFIG_VIGILANTE),
    };
    for (const hora of HORAS_DEL_TRIGGER) {
      await atenderEventoProgramado(
        { cron: CRON_TRIGGER_MADRID, scheduledTime: Date.parse(`${dia}T${hora}:15:00Z`) },
        variables,
        montaje,
      );
    }
    assert.deepEqual(solicitudes, [
      { cron: `15 ${Number(horaCorrecta)} * * *`, eventoEn: Date.parse(`${dia}T${horaCorrecta}:15:00Z`) },
    ]);
    assert.equal(evaluaciones, HORAS_DEL_TRIGGER.length);
  }
});

test('el vigilante usa la hora civil al pasar de verano a invierno', () => {
  const entradas = entradasVigilante();
  const anterior = Date.parse('2026-10-24T03:15:00Z');
  entradas.programacion = { ...entradas.programacion, ultimoEventoEn: anterior, registradoEn: anterior + MINUTO };
  const antes = evaluarVigilante(CONFIG_VIGILANTE, CONFIG, entradas, Date.parse('2026-10-25T04:00:00Z'));
  assert.equal(antes.decisiones.find((d) => d.clave === 'programador')?.estado, 'conforme');
  const despues = evaluarVigilante(CONFIG_VIGILANTE, CONFIG, entradas, Date.parse('2026-10-25T06:00:00Z'));
  assert.equal(despues.decisiones.find((d) => d.clave === 'programador')?.estado, 'incidencia');
});

test('en pausa el cron combinado no despacha y mantiene el vigilante', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2027-01-01T00:00:00Z'));
  let paneles = 0;
  let evaluaciones = 0;
  const montaje = {
    obtenerPanel: async () => {
      paneles++;
      return { ejecutarProgramada: async () => {} };
    },
    prepararAviso: async () => async () => {
      evaluaciones++;
    },
  };
  const variables = {
    FARO_ACTUALIZACION_PROGRAMADA: JSON.stringify({ ...CONFIG, habilitada: false }),
    FARO_VIGILANTE: JSON.stringify(CONFIG_VIGILANTE),
  };
  for (const hora of HORAS_DEL_TRIGGER) {
    await atenderEventoProgramado(
      { cron: CRON_TRIGGER_MADRID, scheduledTime: Date.parse(`2026-03-29T${hora}:15:00Z`) },
      variables,
      montaje,
    );
  }
  assert.equal(paneles, 0);
  assert.equal(evaluaciones, HORAS_DEL_TRIGGER.length);
});

test('latido posterior detecta ausencia en ambas estaciones y aviso confirmado no se duplica', () => {
  for (const [dia, anterior] of [
    ['2026-03-29', '2026-03-28T04:15:00Z'],
    ['2026-10-25', '2026-10-24T03:15:00Z'],
  ] as const) {
    const entradas = { ...entradasVigilante(), datos: null };
    const ultimo = Date.parse(anterior);
    const ahora = Date.parse(`${dia}T05:15:00Z`);
    const config = { ...CONFIG_VIGILANTE, activadoEn: ultimo - DIA };
    entradas.programacion = { ...entradas.programacion, ultimoEventoEn: ultimo, registradoEn: ultimo + MINUTO };
    const evaluado = evaluarVigilante(config, CONFIG, entradas, ahora);
    const programador = evaluado.decisiones.find((d) => d.clave === 'programador');
    assert.equal(programador?.motivo, 'evento_esperado_sin_registro');
    const incidencia = [{ clave: 'programador', motivo: 'evento_esperado_sin_registro' }];
    const preparado = prepararAvisoVigilante(null, incidencia, {
      ahora,
      panel: 'https://panel.example/administracion/',
    });
    assert.ok(preparado);
    assert.equal(
      prepararAvisoVigilante(preparado.siguiente, incidencia, {
        ahora: ahora + MINUTO,
        panel: 'https://panel.example/administracion/',
      }),
      null,
    );
  }
});

test('un retorno al horario UTC en verano conserva el turno consumido y admite el día siguiente', () => {
  const verano = Date.parse('2026-07-12T03:15:00Z');
  const invierno = Date.parse('2026-12-12T03:15:00Z');
  const hora = MINUTO * MINUTOS_HORA;
  assert.equal(mismoTurnoAlVolverAUTC(verano, verano + hora), true);
  assert.equal(mismoTurnoAlVolverAUTC(verano, verano + hora + MINUTO), false);
  assert.equal(mismoTurnoAlVolverAUTC(verano, verano + DIA + hora), false);
  assert.equal(mismoTurnoAlVolverAUTC(invierno, invierno + hora), false);
  assert.equal(mismoTurnoAlVolverAUTC(verano + hora, verano), false);
});

test('la transición de disparador y variable no inventa turnos ni omite el anterior en invierno', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2027-01-01T00:00:00Z'));
  const v1 = { version: 1, habilitada: true, cron: CRONS_MADRID[1] };
  const emitidos: number[] = [];
  const montaje = {
    obtenerPanel: async () => ({
      ejecutarProgramada: async (solicitud: { eventoEn: number }) => {
        emitidos.push(solicitud.eventoEn);
      },
    }),
    prepararAviso: async () => undefined,
  };
  for (const hora of HORAS_DEL_TRIGGER) {
    await atenderEventoProgramado(
      { cron: CRON_TRIGGER_MADRID, scheduledTime: Date.parse(`2026-07-12T${hora}:15:00Z`) },
      { FARO_ACTUALIZACION_PROGRAMADA: JSON.stringify(v1) },
      montaje,
    );
  }
  for (const dia of ['2026-07-12', '2026-12-12']) {
    await atenderEventoProgramado(
      { cron: v1.cron, scheduledTime: Date.parse(`${dia}T04:15:00Z`) },
      { FARO_ACTUALIZACION_PROGRAMADA: JSON.stringify(CONFIG) },
      montaje,
    );
  }
  assert.deepEqual(emitidos, [Date.parse('2026-07-12T04:15:00Z'), Date.parse('2026-12-12T04:15:00Z')]);
});

test('el vigilante reconoce el turno civil tras volver a UTC sin ocultar una falta al día siguiente', () => {
  const evento = Date.parse('2026-07-12T03:15:00Z');
  const ahora = Date.parse('2026-07-12T06:15:00Z');
  const entradas = { ...entradasVigilante(), datos: null };
  entradas.programacion = { ...entradas.programacion, ultimoEventoEn: evento, registradoEn: evento + MINUTO };
  const config = { ...CONFIG_VIGILANTE, activadoEn: evento - DIA };
  const v1 = { version: 1, habilitada: true, cron: CRONS_MADRID[1] } as const;
  const evaluar = (instante: number) =>
    evaluarVigilante(config, v1, entradas, instante).decisiones.find((d) => d.clave === 'programador')?.motivo;
  assert.equal(evaluar(ahora), 'sin_evento_vencido');
  assert.equal(evaluar(ahora + DIA), 'evento_esperado_sin_registro');
});
