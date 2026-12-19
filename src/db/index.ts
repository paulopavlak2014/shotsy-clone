import { openDatabaseSync, SQLiteDatabase } from 'expo-sqlite/next';
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';
import { migrations } from './migrations';
import { seedDefaultMedications } from './seed';
import { defaultSettingsRows } from './defaults';

/**
 * Camada de acesso ao banco (SQLite nativo via expo-sqlite/next).
 * A versão web é resolvida automaticamente pelo Metro através de `index.web.ts`.
 *
 * A abertura do banco é adiada: antes `openDatabaseSync` rodava no topo do
 * módulo e, se falhasse (arquivo corrompido, disco cheio), a exceção acontecia
 * durante o import — antes de qualquer tela — e o Android encerrava o app.
 * Agora a falha cai no try/catch do layout, que mostra uma mensagem.
 */
let sqlite: SQLiteDatabase | null = null;
let drizzleDb: any = null;

function sqliteHandle(): SQLiteDatabase {
  if (!sqlite) sqlite = openDatabaseSync('shotsy.db');
  return sqlite;
}

function drizzleHandle() {
  if (!drizzleDb) drizzleDb = drizzle(sqliteHandle(), { schema });
  return drizzleDb;
}

// Proxy: os hooks importam `db` no topo do módulo, antes do initDatabase().
const dbProxy = new Proxy({} as any, {
  get(_target, prop) {
    const instance = drizzleHandle();
    const value = instance[prop as any];
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

// O tipo vem do drizzle para que as consultas continuem tipadas nas telas.
export const db = dbProxy as ExpoSQLiteDatabase<typeof schema>;

export * from './schema';

/**
 * Executa uma instrução ignorando "coluna já existe", para que as migrations
 * de ALTER TABLE sejam seguras em bancos criados por versões anteriores.
 */
function applyStatement(run: () => void) {
  try {
    run();
  } catch (error) {
    const message = String((error as any)?.message ?? error);
    if (/duplicate column name/i.test(message)) return;
    throw error;
  }
}

/** Executa todas as migrations (idempotente) e popula o catálogo padrão. */
export function runMigrations() {
  const handle = sqliteHandle();
  for (const migration of migrations) {
    applyStatement(() => handle.execSync(migration));
  }
  seedDefaultMedications(db as any);
}

export async function initDatabase(): Promise<void> {
  const handle = sqliteHandle();
  // WAL melhora a concorrência; foreign_keys garante integridade referencial.
  handle.execSync('PRAGMA journal_mode = WAL;');
  handle.execSync('PRAGMA foreign_keys = ON;');
  runMigrations();
}

/** Apaga todos os dados do usuário e recria o catálogo/configurações padrão. */
export async function resetDatabase(): Promise<void> {
  const handle = sqliteHandle();
  handle.execSync('PRAGMA foreign_keys = OFF;');
  handle.execSync('BEGIN');
  try {
    for (const table of [
      'food_entries',
      'custom_foods',
      'saved_meals',
      'food_favorites',
      'food_portions',
      'vital_medications',
      'achievements',
      'reminders',
      'side_effects',
      'injections',
      'vital_signs',
      'body_measurements',
      'progress_photos',
      'daily_logs',
      'inventory_items',
      'treatment_phase_history',
      'user_medications',
      'weight_entries',
      'exports',
      'settings',
      'medications',
    ]) {
      handle.execSync(`DELETE FROM ${table};`);
    }
    for (const row of defaultSettingsRows()) {
      handle.runSync(
        'INSERT INTO settings (key, value, type, updated_at) VALUES (?, ?, ?, ?)',
        row.key,
        row.value,
        row.type,
        Date.now()
      );
    }
    handle.execSync('COMMIT');
  } catch (error) {
    handle.execSync('ROLLBACK');
    throw error;
  } finally {
    handle.execSync('PRAGMA foreign_keys = ON;');
  }
  seedDefaultMedications(db as any);
}
