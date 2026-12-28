import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { LIMITES_CONECTIVIDAD } from '../../src/administracion/instituciones.ts';
import { crearAlmacenPublicoNode } from '../../src/plataforma/acceso-publico/node.ts';
import { AlmacenPublicoSqlite } from '../../src/plataforma/acceso-publico/sqlite.ts';
import { ID_INSTITUCION_SINTETICA, sembrarInstitucionAdmitida } from '../ayudas/institucion-admitida.ts';
import { motorPanel, POLITICA_PANEL } from '../ayudas/persistencia-panel.ts';

class BaseContada extends DatabaseSync {
  confirmaciones = 0;
  override exec(sentencia: string): void {
    if (/^\s*(?:COMMIT|END)\b/i.test(sentencia)) {
      this.confirmaciones += 1;
    }
    super.exec(sentencia);
  }
}

test('sembrar una institución con la cuota casi gastada confirma en bloque y deja justo las consultas pedidas', async () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'institucion-admitida-'));
  const archivo = join(dir, 'registro.sqlite');
  try {
    const base = crearAlmacenPublicoNode({ archivo, maxClientes: LIMITES_CONECTIVIDAD.instituciones });
    try {
      await base.sesion.prepararPanel(POLITICA_PANEL);
    } finally {
      base.close();
    }
    const restantes = 2;
    const db = new BaseContada(archivo);
    try {
      await sembrarInstitucionAdmitida(db, 'credencial-sintetica-larga-para-prueba-sin-cuenta', restantes);
      assert.ok(
        db.confirmaciones <= 2,
        `La institución y su cuota se confirman en bloque, no una vez por consulta (${db.confirmaciones})`,
      );
    } finally {
      db.close();
    }
    const comprobacion = new DatabaseSync(archivo);
    try {
      const almacen = new AlmacenPublicoSqlite(motorPanel(comprobacion), {
        maxClientes: LIMITES_CONECTIVIDAD.instituciones,
      });
      const cuenta = {
        clave: `consultas:cliente:${ID_INSTITUCION_SINTETICA}`,
        limite: LIMITES_CONECTIVIDAD.consultasPorInstitucionHora,
        ventanaMs: 3_600_000,
      };
      const admitidas = [];
      for (let intento = 0; intento <= restantes; intento++) {
        admitidas.push(await almacen.consumir([cuenta]));
      }
      assert.deepEqual(admitidas, [true, true, false], 'Quedan justo las consultas pedidas y la cuota se conserva');
    } finally {
      comprobacion.close();
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
