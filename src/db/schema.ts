import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

/**
 * Operadores do Drizzle re-exportados para conveniência.
 * Toda a camada de hooks importa `eq`, `and`, `desc` etc. daqui.
 */
export {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';

/**
 * Convenção de timestamps do projeto:
 * todas as colunas de data são `INTEGER` com o valor em **milissegundos**
 * (mesma base de `Date.now()`), para que leitura e escrita sejam triviais.
 */
export const nowExpr = sql`(CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))`;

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
  /** Meia-vida em horas, usada apenas para estimar o nível no corpo. Opcional. */
  halfLifeHours: real('half_life_hours'),
  /** Intervalo minimo entre aplicacoes (dias), opcional e cadastrado pelo usuario no catalogo. */
  minIntervalDays: integer('min_interval_days'),
  titrationSchedule: text('titration_schedule'), // JSON string
  injectionSites: text('injection_sites'), // JSON array
  color: text('color').default('#16a34a'),
  icon: text('icon').default('💉'),
  /** Descrição curta da apresentação/posologia, para o usuário conferir com a receita. */
  description: text('description'),
  /** Rastreabilidade: de onde veio a dose. Nada no catálogo é inventado. */
  labelSource: text('label_source'),
  /** Produto sem registro sanitário (Anvisa): não entra com dose sugerida. */
  isUnregulated: integer('is_unregulated', { mode: 'boolean' }).default(false),
  isCustom: integer('is_custom', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at').default(nowExpr),
  updatedAt: integer('updated_at').default(nowExpr),
});

export const userMedications = sqliteTable('user_medications', {
  id: text('id').primaryKey(),
  medicationId: text('medication_id').notNull().references(() => medications.id),
  currentDose: real('current_dose').notNull(),
  doseUnit: text('dose_unit').notNull(),
  frequency: text('frequency').notNull(),
  injectionDay: integer('injection_day'), // 0-6 for weekly
  injectionTime: text('injection_time'), // HH:mm
  /** Intervalo entre aplicações, em dias (5, 7, 10, 14, 15, 30...). Null = usa a frequência. */
  intervalDays: integer('interval_days'),
  /** Mantém a dose atual: não segue a titulação para cima. */
  holdDose: integer('hold_dose', { mode: 'boolean' }).default(false),
  /** Dose personalizada opcional: usada por customDoseCount aplicações antes de retomar a titulação. */
  customDose: real('custom_dose'),
  customDoseCount: integer('custom_dose_count'),
  /** Fase definida pelo usuário: titration | maintenance | reduction | off. */
  phase: text('phase').default('titration'),
  phaseStartedAt: integer('phase_started_at'),
  titrationStep: integer('titration_step').default(0),
  startDate: integer('start_date').notNull(),
  endDate: integer('end_date'),
  isActive: integer('is_active', { mode: 'boolean' }).default(true),
  notes: text('notes'),
  createdAt: integer('created_at').default(nowExpr),
  updatedAt: integer('updated_at').default(nowExpr),
});

export const injections = sqliteTable('injections', {
  id: text('id').primaryKey(),
  userMedicationId: text('user_medication_id').notNull().references(() => userMedications.id),
  scheduledAt: integer('scheduled_at').notNull(),
  administeredAt: integer('administered_at'),
  dose: real('dose').notNull(),
  doseUnit: text('dose_unit').notNull(),
  site: text('site'), // 'abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right'
  siteRotationIndex: integer('site_rotation_index'),
  status: text('status', { enum: ['pending', 'administered', 'skipped', 'missed'] }).default('pending'),
  notes: text('notes'),
  sideEffects: text('side_effects'), // JSON array
  createdAt: integer('created_at').default(nowExpr),
  updatedAt: integer('updated_at').default(nowExpr),
});

export const sideEffects = sqliteTable('side_effects', {
  id: text('id').primaryKey(),
  injectionId: text('injection_id').references(() => injections.id),
  userMedicationId: text('user_medication_id').notNull().references(() => userMedications.id),
  name: text('name').notNull(),
  severity: text('severity', { enum: ['mild', 'moderate', 'severe'] }).notNull(),
  startedAt: integer('started_at').notNull(),
  endedAt: integer('ended_at'),
  durationHours: integer('duration_hours'),
  notes: text('notes'),
  createdAt: integer('created_at').default(nowExpr),
});

export const weightEntries = sqliteTable('weight_entries', {
  id: text('id').primaryKey(),
  weight: real('weight').notNull(), // in kg
  height: real('height'), // in cm
  bmi: real('bmi'),
  bodyFat: real('body_fat'),
  muscleMass: real('muscle_mass'),
  /** Composição corporal opcional (bioimpedância), na mesma data/hora do peso. */
  fatMassKg: real('fat_mass_kg'),
  leanMassKg: real('lean_mass_kg'),
  skeletalMuscleKg: real('skeletal_muscle_kg'),
  visceralFat: real('visceral_fat'),
  bodyWaterPct: real('body_water_pct'),
  boneMassKg: real('bone_mass_kg'),
  bmrKcal: real('bmr_kcal'),
  device: text('device'),
  measuredAt: integer('measured_at').notNull(),
  source: text('source', { enum: ['manual', 'healthkit', 'google_fit', 'scale'] }).default('manual'),
  notes: text('notes'),
  createdAt: integer('created_at').default(nowExpr),
});

/**
 * Diário diário: um registro por data (YYYY-MM-DD local).
 * Escalas de 1 a 5 são opcionais (null = não informado).
 */
export const dailyLogs = sqliteTable('daily_logs', {
  id: text('id').primaryKey(),
  logDate: text('log_date').notNull(),
  appetite: integer('appetite'),
  foodNoise: integer('food_noise'),
  energy: integer('energy'),
  mood: integer('mood'),
  waterMl: integer('water_ml'),
  proteinG: integer('protein_g'),
  calories: integer('calories'),
  /** true quando o usuário editou a proteína manualmente no Diário. */
  proteinOverride: integer('protein_override', { mode: 'boolean' }).default(false),
  notes: text('notes'),
  createdAt: integer('created_at').default(nowExpr),
  updatedAt: integer('updated_at').default(nowExpr),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  type: text('type', { enum: ['string', 'number', 'boolean', 'json'] }).default('string'),
  updatedAt: integer('updated_at').default(nowExpr),
});

/**
 * Estoque por tratamento: quantas doses foram compradas, quantas restam,
 * validade, preço e data de compra. O desconto é feito ao registrar aplicação.
 */
export const inventoryItems = sqliteTable('inventory_items', {
  id: text('id').primaryKey(),
  userMedicationId: text('user_medication_id').notNull().references(() => userMedications.id),
  dosesTotal: integer('doses_total'),
  dosesRemaining: integer('doses_remaining').notNull(),
  expiryDate: integer('expiry_date'),
  price: real('price'),
  purchaseDate: integer('purchase_date').notNull(),
  /** Lote arquivado: fora de alertas e saldo, mas continua no gasto total. */
  archivedAt: integer('archived_at'),
  doseAmount: real('dose_amount'),
  doseUnit: text('dose_unit'),
  notes: text('notes'),
  createdAt: integer('created_at').default(nowExpr),
  updatedAt: integer('updated_at').default(nowExpr),
});

/**
 * Sinais vitais medidos em casa: pressão arterial e glicemia.
 * Opcionais — o app não pede, o usuário registra se quiser medir.
 */
export const vitalSigns = sqliteTable('vital_signs', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['pressure', 'glucose'] }).notNull(),
  /** Pressão: mmHg. */
  systolic: integer('systolic'),
  diastolic: integer('diastolic'),
  /** Glicemia no valor informado, na unidade escolhida (padrão mg/dL). */
  glucose: real('glucose'),
  unit: text('unit').notNull(), // 'mmHg' | 'mg/dL'
  /** Contexto opcional: glicemia (jejum, pos-refeicao, aleatoria, deitar) ou braco da pressao (left/right). */
  context: text('context'),
  pulse: integer('pulse'),
  arm: text('arm'),
  measuredAt: integer('measured_at').notNull(),
  notes: text('notes'),
  createdAt: integer('created_at').default(nowExpr),
});

/** Refeições e alimentos registrados por dia. */
export const foodEntries = sqliteTable('food_entries', {
  id: text('id').primaryKey(),
  logDate: text('log_date').notNull(),
  meal: text('meal').notNull(),
  foodId: text('food_id'),
  foodName: text('food_name').notNull(),
  portionLabel: text('portion_label'),
  grams: real('grams'),
  kcal: real('kcal').default(0),
  protein: real('protein').default(0),
  carbs: real('carbs').default(0),
  fat: real('fat').default(0),
  fiber: real('fiber').default(0),
  source: text('source').default('taco'),
  createdAt: integer('created_at').default(nowExpr),
  updatedAt: integer('updated_at').default(nowExpr),
});

export const customFoods = sqliteTable('custom_foods', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  kcal: real('kcal').notNull().default(0),
  protein: real('protein').notNull().default(0),
  carbs: real('carbs').notNull().default(0),
  fat: real('fat').notNull().default(0),
  fiber: real('fiber').notNull().default(0),
  servingLabel: text('serving_label'),
  servingGrams: real('serving_grams'),
  createdAt: integer('created_at').default(nowExpr),
});

export const savedMeals = sqliteTable('saved_meals', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  itemsJson: text('items_json').notNull(),
  createdAt: integer('created_at').default(nowExpr),
});

export const foodFavorites = sqliteTable('food_favorites', {
  foodId: text('food_id').primaryKey(),
  createdAt: integer('created_at').default(nowExpr),
});

export const foodPortions = sqliteTable('food_portions', {
  id: text('id').primaryKey(),
  foodId: text('food_id').notNull(),
  label: text('label').notNull(),
  grams: real('grams').notNull(),
  createdAt: integer('created_at').default(nowExpr),
});

export const progressPhotos = sqliteTable('progress_photos', {
  id: text('id').primaryKey(),
  takenAt: integer('taken_at').notNull(),
  label: text('label'),
  thumbnail: text('thumbnail'),
  /** Fallback web: imagem comprimida em base64 (nunca carregada em listagens). */
  dataUri: text('data_uri'),
  /** Caminho local do arquivo (Android) fora do banco. */
  fileUri: text('file_uri'),
  createdAt: integer('created_at').default(nowExpr),
});

/** Medidas corporais opcionais (cm), independentes do peso. */
export const bodyMeasurements = sqliteTable('body_measurements', {
  id: text('id').primaryKey(),
  measuredAt: integer('measured_at').notNull(),
  waist: real('waist'),
  hip: real('hip'),
  chest: real('chest'),
  arm: real('arm'),
  thigh: real('thigh'),
  abdomen: real('abdomen'),
  neck: real('neck'),
  notes: text('notes'),
  createdAt: integer('created_at').default(nowExpr),
});

export const treatmentPhaseHistory = sqliteTable('treatment_phase_history', {
  id: text('id').primaryKey(),
  userMedicationId: text('user_medication_id').notNull(),
  phase: text('phase').notNull(),
  startedAt: integer('started_at').notNull(),
  endedAt: integer('ended_at'),
  reason: text('reason'),
  createdAt: integer('created_at').default(nowExpr),
});

export const reminders = sqliteTable('reminders', {  id: text('id').primaryKey(),
  userMedicationId: text('user_medication_id').notNull().references(() => userMedications.id),
  type: text('type', { enum: ['injection', 'dose_change', 'refill', 'appointment'] }).notNull(),
  triggerAt: integer('trigger_at').notNull(),
  title: text('title').notNull(),
  body: text('body'),
  isEnabled: integer('is_enabled', { mode: 'boolean' }).default(true),
  notificationId: text('notification_id'),
  createdAt: integer('created_at').default(nowExpr),
  updatedAt: integer('updated_at').default(nowExpr),
});

/**
 * Histórico de exportações.
 * O nome do identificador é `exportRecords` (e não `exports`) porque `exports`
 * colide com o objeto de módulo do CommonJS gerado pelo Babel/Metro.
 */
export const exportRecords = sqliteTable('exports', {
  id: text('id').primaryKey(),
  type: text('type', { enum: ['full', 'injections', 'weight', 'side_effects', 'medications'] }).notNull(),
  format: text('format', { enum: ['json', 'csv', 'pdf'] }).notNull(),
  status: text('status', { enum: ['pending', 'processing', 'completed', 'failed'] }).default('pending'),
  filePath: text('file_path'),
  fileSize: integer('file_size'),
  error: text('error'),
  createdAt: integer('created_at').default(nowExpr),
  completedAt: integer('completed_at'),
});

export type Medication = typeof medications.$inferSelect;
export type NewMedication = typeof medications.$inferInsert;
export type TreatmentPhaseHistory = typeof treatmentPhaseHistory.$inferSelect;
export type UserMedication = typeof userMedications.$inferSelect;
export type NewUserMedication = typeof userMedications.$inferInsert;
export type Injection = typeof injections.$inferSelect;
export type NewInjection = typeof injections.$inferInsert;
export type SideEffect = typeof sideEffects.$inferSelect;
export type NewSideEffect = typeof sideEffects.$inferInsert;
export type ProgressPhoto = typeof progressPhotos.$inferSelect;
export type WeightEntry = typeof weightEntries.$inferSelect;
export type NewWeightEntry = typeof weightEntries.$inferInsert;
export type FoodEntry = typeof foodEntries.$inferSelect;
export type NewFoodEntry = typeof foodEntries.$inferInsert;
export type CustomFood = typeof customFoods.$inferSelect;
export type BodyMeasurement = typeof bodyMeasurements.$inferSelect;
export type NewBodyMeasurement = typeof bodyMeasurements.$inferInsert;
export type VitalSign = typeof vitalSigns.$inferSelect;
export type NewVitalSign = typeof vitalSigns.$inferInsert;
export type Setting = typeof settings.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;

/** Remédios de uso diário (pressão/glicemia) cadastrados pelo usuário. */
export const vitalMedications = sqliteTable('vital_medications', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  dose: text('dose'),
  /** pressure | glucose | other */
  kind: text('kind', { enum: ['pressure', 'glucose', 'other'] }).notNull().default('pressure'),
  /** JSON array de horários "HH:mm", ex.: ["08:00","20:00"]. */
  times: text('times').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).default(true),
  notes: text('notes'),
  createdAt: integer('created_at').default(nowExpr),
  updatedAt: integer('updated_at').default(nowExpr),
});

export type VitalMedication = typeof vitalMedications.$inferSelect;
export type NewVitalMedication = typeof vitalMedications.$inferInsert;

/**
 * Conquistas (marcos): guarda apenas a data de desbloqueio por chave.
 * O estado pendente e as datas derivadas vêm de src/utils/achievements.ts.
 */
export const achievements = sqliteTable('achievements', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  unlockedAt: integer('unlocked_at').notNull(),
});

export type Achievement = typeof achievements.$inferSelect;
export type NewAchievement = typeof achievements.$inferInsert;
export type ExportRecord = typeof exportRecords.$inferSelect;

/** @deprecated Use `ExportRecord`. */
export type Export = ExportRecord;
