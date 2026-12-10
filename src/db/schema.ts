import { sqliteTable, text, integer, real, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const medications = sqliteTable('medications', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  brandName: text('brand_name'),
  activeIngredient: text('active_ingredient').notNull(),
  concentration: text('concentration').notNull(),
  form: text('form').notNull(), // 'injection' | 'oral'
  frequency: text('frequency').notNull(), // 'weekly' | 'daily' | 'custom'
  defaultDose: real('default_dose'),
  doseUnit: text('dose_unit'), // 'mg' | 'units'
  maxDose: real('max_dose'),
  titrationSchedule: text('titration_schedule'), // JSON string
  injectionSites: text('injection_sites'), // JSON array
  color: text('color').default('#16a34a'),
  icon: text('icon').default('💉'),
  isCustom: integer('is_custom', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const userMedications = sqliteTable('user_medications', {
  id: text('id').primaryKey(),
  medicationId: text('medication_id').notNull().references(() => medications.id),
  currentDose: real('current_dose').notNull(),
  doseUnit: text('dose_unit').notNull(),
  frequency: text('frequency').notNull(),
  injectionDay: integer('injection_day'), // 0-6 for weekly
  injectionTime: text('injection_time'), // HH:mm
  titrationStep: integer('titration_step').default(0),
  startDate: integer('start_date', { mode: 'timestamp' }).notNull(),
  endDate: integer('end_date', { mode: 'timestamp' }),
  isActive: integer('is_active', { mode: 'boolean' }).default(true),
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const injections = sqliteTable('injections', {
  id: text('id').primaryKey(),
  userMedicationId: text('user_medication_id').notNull().references(() => userMedications.id),
  scheduledAt: integer('scheduled_at', { mode: 'timestamp' }).notNull(),
  administeredAt: integer('administered_at', { mode: 'timestamp' }),
  dose: real('dose').notNull(),
  doseUnit: text('dose_unit').notNull(),
  site: text('site'), // 'abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'
  siteRotationIndex: integer('site_rotation_index'),
  status: text('status', { enum: ['pending', 'administered', 'skipped', 'missed'] }).default('pending'),
  notes: text('notes'),
  sideEffects: text('side_effects'), // JSON array
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const sideEffects = sqliteTable('side_effects', {
  id: text('id').primaryKey(),
  injectionId: text('injection_id').references(() => injections.id),
  userMedicationId: text('user_medication_id').notNull().references(() => userMedications.id),
  name: text('name').notNull(),
  severity: text('severity', { enum: ['mild', 'moderate', 'severe'] }).notNull(),
  startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
  endedAt: integer('ended_at', { mode: 'timestamp' }),
  durationHours: integer('duration_hours'),
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const weightEntries = sqliteTable('weight_entries', {
  id: text('id').primaryKey(),
  weight: real('weight').notNull(), // in kg
  height: real('height'), // in cm
  bmi: real('bmi'),
  bodyFat: real('body_fat'),
  muscleMass: real('muscle_mass'),
  measuredAt: integer('measured_at', { mode: 'timestamp' }).notNull(),
  source: text('source', { enum: ['manual', 'healthkit', 'google_fit', 'scale'] }).default('manual'),
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  type: text('type', { enum: ['string', 'number', 'boolean', 'json'] }).default('string'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const reminders = sqliteTable('reminders', {
  id: text('id').primaryKey(),
  userMedicationId: text('user_medication_id').notNull().references(() => userMedications.id),
  type: text('type', { enum: ['injection', 'dose_change', 'refill', 'appointment'] }).notNull(),
  triggerAt: integer('trigger_at', { mode: 'timestamp' }).notNull(),
  title: text('title').notNull(),
  body: text('body'),
  isEnabled: integer('is_enabled', { mode: 'boolean' }).default(true),
  notificationId: text('notification_id'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const exports = sqliteTable('exports', {
  id: text('id').primaryKey(),
  type: text('type', { enum: ['full', 'injections', 'weight', 'side_effects', 'medications'] }).notNull(),
  format: text('format', { enum: ['json', 'csv', 'pdf'] }).notNull(),
  status: text('status', { enum: ['pending', 'processing', 'completed', 'failed'] }).default('pending'),
  filePath: text('file_path'),
  fileSize: integer('file_size'),
  error: text('error'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
  completedAt: integer('completed_at', { mode: 'timestamp' }),
});

export type Medication = typeof medications.$inferSelect;
export type NewMedication = typeof medications.$inferInsert;
export type UserMedication = typeof userMedications.$inferSelect;
export type NewUserMedication = typeof userMedications.$inferInsert;
export type Injection = typeof injections.$inferSelect;
export type NewInjection = typeof injections.$inferInsert;
export type SideEffect = typeof sideEffects.$inferSelect;
export type NewSideEffect = typeof sideEffects.$inferInsert;
export type WeightEntry = typeof weightEntries.$inferSelect;
export type NewWeightEntry = typeof weightEntries.$inferInsert;
export type Setting = typeof settings.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Export = typeof exports.$inferSelect;