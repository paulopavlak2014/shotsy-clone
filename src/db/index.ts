import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';
import * as schema from './schema';

const sqlite = openDatabaseSync('shotsy.db');

export const db = drizzle(sqlite, { schema });

export * from './schema';

export async function initDatabase() {
  try {
    // Enable WAL mode for better concurrency
    sqlite.execSync('PRAGMA journal_mode = WAL;');
    sqlite.execSync('PRAGMA foreign_keys = ON;');
    
    // Create tables if they don't exist (Drizzle handles this via migrations)
    console.log('✅ Database initialized');
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    throw error;
  }
}

export function runMigrations() {
  const migrations = [
    // Migration 001: Initial schema
    `CREATE TABLE IF NOT EXISTS medications (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand_name TEXT,
      active_ingredient TEXT NOT NULL,
      concentration TEXT NOT NULL,
      form TEXT NOT NULL,
      frequency TEXT NOT NULL,
      default_dose REAL,
      dose_unit TEXT,
      max_dose REAL,
      titration_schedule TEXT,
      injection_sites TEXT,
      color TEXT DEFAULT '#16a34a',
      icon TEXT DEFAULT '💉',
      is_custom INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );`,
    
    `CREATE TABLE IF NOT EXISTS user_medications (
      id TEXT PRIMARY KEY,
      medication_id TEXT NOT NULL REFERENCES medications(id),
      current_dose REAL NOT NULL,
      dose_unit TEXT NOT NULL,
      frequency TEXT NOT NULL,
      injection_day INTEGER,
      injection_time TEXT,
      titration_step INTEGER DEFAULT 0,
      start_date INTEGER NOT NULL,
      end_date INTEGER,
      is_active INTEGER DEFAULT 1,
      notes TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );`,
    
    `CREATE TABLE IF NOT EXISTS injections (
      id TEXT PRIMARY KEY,
      user_medication_id TEXT NOT NULL REFERENCES user_medications(id),
      scheduled_at INTEGER NOT NULL,
      administered_at INTEGER,
      dose REAL NOT NULL,
      dose_unit TEXT NOT NULL,
      site TEXT,
      site_rotation_index INTEGER,
      status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'administered', 'skipped', 'missed')),
      notes TEXT,
      side_effects TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );`,
    
    `CREATE TABLE IF NOT EXISTS side_effects (
      id TEXT PRIMARY KEY,
      injection_id TEXT REFERENCES injections(id),
      user_medication_id TEXT NOT NULL REFERENCES user_medications(id),
      name TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('mild', 'moderate', 'severe')),
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      duration_hours INTEGER,
      notes TEXT,
      created_at INTEGER DEFAULT (unixepoch())
    );`,
    
    `CREATE TABLE IF NOT EXISTS weight_entries (
      id TEXT PRIMARY KEY,
      weight REAL NOT NULL,
      height REAL,
      bmi REAL,
      body_fat REAL,
      muscle_mass REAL,
      measured_at INTEGER NOT NULL,
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'healthkit', 'google_fit', 'scale')),
      notes TEXT,
      created_at INTEGER DEFAULT (unixepoch())
    );`,
    
    `CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      type TEXT DEFAULT 'string' CHECK (type IN ('string', 'number', 'boolean', 'json')),
      updated_at INTEGER DEFAULT (unixepoch())
    );`,
    
    `CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      user_medication_id TEXT NOT NULL REFERENCES user_medications(id),
      type TEXT NOT NULL CHECK (type IN ('injection', 'dose_change', 'refill', 'appointment')),
      trigger_at INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      is_enabled INTEGER DEFAULT 1,
      notification_id TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );`,
    
    `CREATE TABLE IF NOT EXISTS exports (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('full', 'injections', 'weight', 'side_effects', 'medications')),
      format TEXT NOT NULL CHECK (format IN ('json', 'csv', 'pdf')),
      status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
      file_path TEXT,
      file_size INTEGER,
      error TEXT,
      created_at INTEGER DEFAULT (unixepoch()),
      completed_at INTEGER
    );`,
    
    // Indexes
    `CREATE INDEX IF NOT EXISTS idx_injections_user_med ON injections(user_medication_id);`,
    `CREATE INDEX IF NOT EXISTS idx_injections_scheduled ON injections(scheduled_at);`,
    `CREATE INDEX IF NOT EXISTS idx_injections_status ON injections(status);`,
    `CREATE INDEX IF NOT EXISTS idx_side_effects_user_med ON side_effects(user_medication_id);`,
    `CREATE INDEX IF NOT EXISTS idx_weight_measured ON weight_entries(measured_at);`,
    `CREATE INDEX IF NOT EXISTS idx_reminders_trigger ON reminders(trigger_at);`,
    `CREATE INDEX IF NOT EXISTS idx_reminders_enabled ON reminders(is_enabled);`,
  ];

  for (const migration of migrations) {
    try {
      sqlite.execSync(migration);
    } catch (error) {
      console.error('Migration failed:', error);
      throw error;
    }
  }

  // Seed default medications
  seedDefaultMedications();
}

function seedDefaultMedications() {
  const defaultMeds = [
    {
      id: 'ozempic',
      name: 'Ozempic',
      brandName: 'Ozempic',
      activeIngredient: 'Semaglutida',
      concentration: '1mg/0.74mL',
      form: 'injection',
      frequency: 'weekly',
      defaultDose: 0.5,
      doseUnit: 'mg',
      maxDose: 2.0,
      titrationSchedule: JSON.stringify([
        { week: 1, dose: 0.25 },
        { week: 5, dose: 0.5 },
        { week: 9, dose: 1.0 },
        { week: 13, dose: 1.7 },
        { week: 17, dose: 2.0 },
      ]),
      injectionSites: JSON.stringify(['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right']),
      color: '#16a34a',
      icon: '💉',
      isCustom: 0,
    },
    {
      id: 'wegovy',
      name: 'Wegovy',
      brandName: 'Wegovy',
      activeIngredient: 'Semaglutida',
      concentration: '2.4mg/0.75mL',
      form: 'injection',
      frequency: 'weekly',
      defaultDose: 0.25,
      doseUnit: 'mg',
      maxDose: 2.4,
      titrationSchedule: JSON.stringify([
        { week: 1, dose: 0.25 },
        { week: 5, dose: 0.5 },
        { week: 9, dose: 1.0 },
        { week: 13, dose: 1.7 },
        { week: 17, dose: 2.4 },
      ]),
      injectionSites: JSON.stringify(['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right']),
      color: '#3b82f6',
      icon: '💉',
      isCustom: 0,
    },
    {
      id: 'mounjaro',
      name: 'Mounjaro',
      brandName: 'Mounjaro',
      activeIngredient: 'Tirzepatida',
      concentration: '2.5mg/0.5mL',
      form: 'injection',
      frequency: 'weekly',
      defaultDose: 2.5,
      doseUnit: 'mg',
      maxDose: 15.0,
      titrationSchedule: JSON.stringify([
        { week: 1, dose: 2.5 },
        { week: 5, dose: 5.0 },
        { week: 9, dose: 7.5 },
        { week: 13, dose: 10.0 },
        { week: 17, dose: 12.5 },
        { week: 21, dose: 15.0 },
      ]),
      injectionSites: JSON.stringify(['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right']),
      color: '#f97316',
      icon: '💉',
      isCustom: 0,
    },
    {
      id: 'zepbound',
      name: 'Zepbound',
      brandName: 'Zepbound',
      activeIngredient: 'Tirzepatida',
      concentration: '2.5mg/0.5mL',
      form: 'injection',
      frequency: 'weekly',
      defaultDose: 2.5,
      doseUnit: 'mg',
      maxDose: 15.0,
      titrationSchedule: JSON.stringify([
        { week: 1, dose: 2.5 },
        { week: 5, dose: 5.0 },
        { week: 9, dose: 7.5 },
        { week: 13, dose: 10.0 },
        { week: 17, dose: 12.5 },
        { week: 21, dose: 15.0 },
      ]),
      injectionSites: JSON.stringify(['abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right']),
      color: '#8b5cf6',
      icon: '💉',
      isCustom: 0,
    },
  ];

  for (const med of defaultMeds) {
    try {
      const exists = db.select().from(schema.medications).where(sql`id = ${med.id}`).get();
      if (!exists) {
        db.insert(schema.medications).values(med).run();
      }
    } catch (e) {
      console.error('Seed failed for', med.id, e);
    }
  }
}