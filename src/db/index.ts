import { openDatabaseSync, SQLiteDatabase } from 'expo-sqlite/next';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';
import { migrations } from './migrations';
import { seedDefaultMedications } from './seed';
import { defaultSettingsRows } from './defaults';

/**
 * Camada de acesso ao banco (SQLite nativo via expo-sqlite/next).
 * A versão web é resolvida automaticamente pelo Metro através de `index.web.ts`.
 */
const sqlite: SQLiteDatabase = openDatabaseSync('shotsy.db');

export const db = drizzle(sqlite, { schema });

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
  for (const migration of migrations) {
    applyStatement(() => sqlite.execSync(migration));
  }
  seedDefaultMedications(db as any);
}

export async function initDatabase(): Promise<void> {
  // WAL melhora a concorrência; foreign_keys garante integridade referencial.
  sqlite.execSync('PRAGMA journal_mode = WAL;');
  sqlite.execSync('PRAGMA foreign_keys = ON;');
  runMigrations();
}

/** Apaga todos os dados do usuário e recria o catálogo/configurações padrão. */
export async function resetDatabase(): Promise<void> {
  sqlite.execSync('PRAGMA foreign_keys = OFF;');
  sqlite.execSync('BEGIN');
  try {
    for (const table of [
      'reminders',
      'side_effects',
      'injections',
      'user_medications',
      'weight_entries',
      'exports',
      'settings',
      'medications',
    ]) {
      sqlite.execSync(`DELETE FROM ${table};`);
    }
    for (const row of defaultSettingsRows()) {
      sqlite.runSync(
        'INSERT INTO settings (key, value, type, updated_at) VALUES (?, ?, ?, ?)',
        row.key,
        row.value,
        row.type,
        Date.now()
      );
    }
    sqlite.execSync('COMMIT');
  } catch (error) {
    sqlite.execSync('ROLLBACK');
    throw error;
  } finally {
    sqlite.execSync('PRAGMA foreign_keys = ON;');
  }
  seedDefaultMedications(db as any);
}
