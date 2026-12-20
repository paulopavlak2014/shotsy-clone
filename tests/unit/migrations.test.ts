import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { migrations } from '../../src/db/migrations';

// sql.js vendorizado no proprio app (public/sqljs), sem dependencia npm.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const initSqlJs = require('../../public/sqljs/sql-wasm.js');

async function createDb(): Promise<any> {
  const SQL = await initSqlJs({
    locateFile: (file: string) => path.join(__dirname, '..', '..', 'public', 'sqljs', file),
  });
  return new SQL.Database();
}

function rows(db: any, sql: string): Record<string, any>[] {
  const result = db.exec(sql);
  if (result.length === 0) return [];
  const { columns, values } = result[0];
  return values.map((row: any[]) => Object.fromEntries(columns.map((column: any, index: number) => [column, row[index]])));
}

function apply(db: any, statements: string[]) {
  for (const sql of statements) {
    try {
      db.exec(sql);
    } catch (error) {
      if (!/duplicate column name/i.test(String(error))) throw error;
    }
  }
}

function splitMigrations() {
  const firstNew = migrations.findIndex((sql) => sql.includes('CREATE TABLE IF NOT EXISTS body_measurements'));
  assert.ok(firstNew > 0, 'marco da migration 004 encontrado');
  return { old: migrations.slice(0, firstNew), rest: migrations.slice(firstNew) };
}

test('migrações preservam banco/backup antigo v1.10.1 e criam os novos recursos', async () => {
  const { old, rest } = splitMigrations();
  const backup = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'backup-v1.10.1.json'), 'utf8')
  );
  const db = await createDb();

  // Banco antigo (v1.10.1): migrations 001–003 + dados de exemplo.
  apply(db, old);
  db.run(`INSERT INTO medications (id, name, active_ingredient, concentration, form, frequency, default_dose, dose_unit, is_custom)
          VALUES ('ozempic', 'Ozempic', 'Semaglutida', '1,34 mg/mL', 'injection', 'weekly', 0.25, 'mg', 0)`);
  db.run(`INSERT INTO user_medications (id, medication_id, current_dose, dose_unit, frequency, start_date, is_active, notes)
          VALUES ('um_1', 'ozempic', 0.5, 'mg', 'weekly', ${backup.treatments[0].startDate}, 1, 'backup antigo')`);
  db.run(`INSERT INTO weight_entries (id, weight, measured_at) VALUES ('w_1', 82.4, ${backup.weights[0].measuredAt})`);
  db.run(`INSERT INTO injections (id, user_medication_id, scheduled_at, dose, dose_unit, status)
          VALUES ('inj_1', 'um_1', 1797120000000, 0.5, 'mg', 'administered')`);

  // Aplica as migrations novas (004–011) como numa atualização do app.
  apply(db, rest);

  // Dados antigos preservados
  assert.equal(rows(db, 'SELECT COUNT(*) AS n FROM user_medications')[0].n, 1);
  assert.equal(rows(db, 'SELECT COUNT(*) AS n FROM injections')[0].n, 1);
  assert.equal(rows(db, "SELECT weight FROM weight_entries WHERE id = 'w_1'")[0].weight, 82.4);

  // Backfill de fase e histórico inicial (migration 011)
  const treatment = rows(db, "SELECT phase, phase_started_at, is_active FROM user_medications WHERE id = 'um_1'")[0];
  assert.equal(treatment.phase, 'titration');
  assert.equal(treatment.phase_started_at, backup.treatments[0].startDate);
  const history = rows(db, "SELECT phase FROM treatment_phase_history WHERE user_medication_id = 'um_1'");
  assert.equal(history.length, 1);
  assert.equal(history[0].phase, 'titration');

  // Novas colunas e tabelas existem
  const weightColumns = rows(db, 'PRAGMA table_info(weight_entries)').map((c) => c.name);
  for (const column of ['fat_mass_kg', 'lean_mass_kg', 'skeletal_muscle_kg', 'device']) {
    assert.ok(weightColumns.includes(column), `weight_entries.${column}`);
  }
  const dailyColumns = rows(db, 'PRAGMA table_info(daily_logs)').map((c) => c.name);
  assert.ok(dailyColumns.includes('protein_override'));
  assert.ok(dailyColumns.includes('calories'));
  const treatmentColumns = rows(db, 'PRAGMA table_info(user_medications)').map((c) => c.name);
  for (const column of ['hold_dose', 'custom_dose', 'custom_dose_count', 'phase_started_at']) {
    assert.ok(treatmentColumns.includes(column), `user_medications.${column}`);
  }
  const tables = rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'").map((t) => t.name);
  for (const table of [
    'food_entries',
    'custom_foods',
    'saved_meals',
    'food_favorites',
    'food_portions',
    'progress_photos',
    'treatment_phase_history',
    'body_measurements',
    'vital_medications',
  ]) {
    assert.ok(tables.includes(table), `tabela ${table}`);
  }

  // Idempotência: rodar tudo de novo não quebra nem duplica o histórico inicial.
  apply(db, migrations);
  const historyAfter = rows(db, 'SELECT COUNT(*) AS n FROM treatment_phase_history')[0].n;
  assert.equal(historyAfter, 1);
  assert.equal(rows(db, 'SELECT COUNT(*) AS n FROM user_medications')[0].n, 1);
  db.close();
});

test('backup v1.10.1 (sem campos novos) continua legível e compatível', () => {
  const backup = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'backup-v1.10.1.json'), 'utf8')
  );
  assert.equal(backup.app, 'Shotsy');
  assert.ok(Array.isArray(backup.medications));
  assert.ok(Array.isArray(backup.treatments));
  assert.ok(Array.isArray(backup.weights));
  assert.ok(Array.isArray(backup.injections));
  assert.ok(Array.isArray(backup.sideEffects));
  // Campos novos são opcionais na importação de backups antigos.
  assert.equal(backup.treatments[0].phase, undefined);
  assert.equal(backup.weights[0].device, undefined);
  assert.equal(backup.foodEntries, undefined);
  assert.equal(backup.phaseHistory, undefined);
});
