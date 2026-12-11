import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';
import * as schema from './schema';
import { migrations } from './migrations';
import { seedDefaultMedications } from './seed';

const sqlite = openDatabaseSync('shotsy.db');

export const db = drizzle(sqlite, { schema });

export * from './schema';

export async function initDatabase() {
  try {
    // Enable WAL mode for better concurrency
    sqlite.execSync('PRAGMA journal_mode = WAL;');
    sqlite.execSync('PRAGMA foreign_keys = ON;');

    // Create tables if they don't exist
    runMigrations();

    console.log('✅ Database initialized');
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    throw error;
  }
}

export function runMigrations() {
  for (const migration of migrations) {
    try {
      sqlite.execSync(migration);
    } catch (error) {
      console.error('Migration failed:', error);
      throw error;
    }
  }

  // Seed default medications
  seedDefaultMedications(db as any);
}
