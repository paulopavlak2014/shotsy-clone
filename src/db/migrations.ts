// Migrations SQL compartilhadas entre native (expo-sqlite) e web (sql.js)
//
// Convenção de timestamps: todas as colunas de data guardam o valor em
// MILISSEGUNDOS (mesma base de `Date.now()`). O default abaixo espelha a
// expressão `nowExpr` de src/db/schema.ts para que leitura e escrita nunca
// misturem segundos e milissegundos.
const NOW_DEFAULT = "DEFAULT (CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))";

export const migrations: string[] = [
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
    description TEXT,
    label_source TEXT,
    is_unregulated INTEGER DEFAULT 0,
    is_custom INTEGER DEFAULT 0,
    created_at INTEGER ${NOW_DEFAULT},
    updated_at INTEGER ${NOW_DEFAULT}
  );`,

  `CREATE TABLE IF NOT EXISTS user_medications (
    id TEXT PRIMARY KEY,
    medication_id TEXT NOT NULL REFERENCES medications(id),
    current_dose REAL NOT NULL,
    dose_unit TEXT NOT NULL,
    frequency TEXT NOT NULL,
    injection_day INTEGER,
    injection_time TEXT,
    interval_days INTEGER,
    hold_dose INTEGER DEFAULT 0,
    titration_step INTEGER DEFAULT 0,
    start_date INTEGER NOT NULL,
    end_date INTEGER,
    is_active INTEGER DEFAULT 1,
    notes TEXT,
    created_at INTEGER ${NOW_DEFAULT},
    updated_at INTEGER ${NOW_DEFAULT}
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
    created_at INTEGER ${NOW_DEFAULT},
    updated_at INTEGER ${NOW_DEFAULT}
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
    created_at INTEGER ${NOW_DEFAULT}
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
    created_at INTEGER ${NOW_DEFAULT}
  );`,

  `CREATE TABLE IF NOT EXISTS daily_logs (
    id TEXT PRIMARY KEY,
    log_date TEXT NOT NULL,
    appetite INTEGER,
    food_noise INTEGER,
    energy INTEGER,
    mood INTEGER,
    water_ml INTEGER,
    protein_g INTEGER,
    notes TEXT,
    created_at INTEGER ${NOW_DEFAULT},
    updated_at INTEGER ${NOW_DEFAULT}
  );`,

  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    type TEXT DEFAULT 'string' CHECK (type IN ('string', 'number', 'boolean', 'json')),
    updated_at INTEGER ${NOW_DEFAULT}
  );`,

  `CREATE TABLE IF NOT EXISTS inventory_items (
    id TEXT PRIMARY KEY,
    user_medication_id TEXT NOT NULL REFERENCES user_medications(id),
    doses_total INTEGER,
    doses_remaining INTEGER NOT NULL,
    expiry_date INTEGER,
    price REAL,
    purchase_date INTEGER NOT NULL,
    notes TEXT,
    created_at INTEGER ${NOW_DEFAULT},
    updated_at INTEGER ${NOW_DEFAULT}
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
    created_at INTEGER ${NOW_DEFAULT},
    updated_at INTEGER ${NOW_DEFAULT}
  );`,

  `CREATE TABLE IF NOT EXISTS exports (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('full', 'injections', 'weight', 'side_effects', 'medications')),
    format TEXT NOT NULL CHECK (format IN ('json', 'csv', 'pdf')),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    file_path TEXT,
    file_size INTEGER,
    error TEXT,
    created_at INTEGER ${NOW_DEFAULT},
    completed_at INTEGER
  );`,

  // Indexes
  `CREATE INDEX IF NOT EXISTS idx_injections_user_med ON injections(user_medication_id);`,
  `CREATE INDEX IF NOT EXISTS idx_injections_scheduled ON injections(scheduled_at);`,
  `CREATE INDEX IF NOT EXISTS idx_injections_status ON injections(status);`,
  `CREATE INDEX IF NOT EXISTS idx_side_effects_user_med ON side_effects(user_medication_id);`,
  `CREATE INDEX IF NOT EXISTS idx_weight_measured ON weight_entries(measured_at);`,
  // Um diário por dia (a data é a chave lógica).
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_logs_date ON daily_logs(log_date);`,
  `CREATE INDEX IF NOT EXISTS idx_inventory_user_med ON inventory_items(user_medication_id);`,
  `CREATE INDEX IF NOT EXISTS idx_reminders_trigger ON reminders(trigger_at);`,
  `CREATE INDEX IF NOT EXISTS idx_reminders_enabled ON reminders(is_enabled);`,

  // Migration 002: campos de rastreabilidade de dose (banco já existente)
  // O runner ignora "duplicate column name", então rodar de novo é inofensivo.
  `ALTER TABLE medications ADD COLUMN description TEXT;`,
  `ALTER TABLE medications ADD COLUMN label_source TEXT;`,
  `ALTER TABLE medications ADD COLUMN is_unregulated INTEGER DEFAULT 0;`,
  // Intervalo personalizado (5, 15 dias...) e "manter dose" por tratamento.
  `ALTER TABLE user_medications ADD COLUMN interval_days INTEGER;`,
  `ALTER TABLE user_medications ADD COLUMN hold_dose INTEGER DEFAULT 0;`,
  // Meia-vida (horas) para a curva estimada de nível. Nulo = curva indisponível.
  `ALTER TABLE medications ADD COLUMN half_life_hours REAL;`,

  // Migration 003: sinais vitais (pressão arterial e glicemia), opcionais.
  `CREATE TABLE IF NOT EXISTS vital_signs (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('pressure', 'glucose')),
    systolic INTEGER,
    diastolic INTEGER,
    glucose REAL,
    unit TEXT NOT NULL,
    measured_at INTEGER NOT NULL,
    notes TEXT,
    created_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE INDEX IF NOT EXISTS idx_vital_signs_measured ON vital_signs(measured_at);`,
  // Migration 004: medidas corporais (cintura, quadril, torax, braco, coxa).
  `CREATE TABLE IF NOT EXISTS body_measurements (
    id TEXT PRIMARY KEY,
    measured_at INTEGER NOT NULL,
    waist REAL,
    hip REAL,
    chest REAL,
    arm REAL,
    thigh REAL,
    notes TEXT,
    created_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE INDEX IF NOT EXISTS idx_body_measurements_measured ON body_measurements(measured_at);`,
  // Migration 005: calorias no diario (metas diarias).
  `ALTER TABLE daily_logs ADD COLUMN calories INTEGER;`,
  // Migration 006: dosagem por lote de estoque.
  `ALTER TABLE inventory_items ADD COLUMN dose_amount REAL;`,
  `ALTER TABLE inventory_items ADD COLUMN dose_unit TEXT;`,
  // Migration 007: contexto opcional dos sinais vitais (glicemia, pulso, braco).
  `ALTER TABLE vital_signs ADD COLUMN context TEXT;`,
  `ALTER TABLE vital_signs ADD COLUMN pulse INTEGER;`,
  `ALTER TABLE vital_signs ADD COLUMN arm TEXT;`,
  // Migration 008: intervalo minimo entre aplicacoes cadastrado no catalogo.
  `ALTER TABLE medications ADD COLUMN min_interval_days INTEGER;`,
  // Migration 009: alimentação (refeições, alimentos personalizados, salvos, favoritos e porções) + override de proteína no diário.
  `CREATE TABLE IF NOT EXISTS food_entries (
    id TEXT PRIMARY KEY,
    log_date TEXT NOT NULL,
    meal TEXT NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'snack', 'dinner', 'other')),
    food_id TEXT,
    food_name TEXT NOT NULL,
    portion_label TEXT,
    grams REAL,
    kcal REAL DEFAULT 0,
    protein REAL DEFAULT 0,
    carbs REAL DEFAULT 0,
    fat REAL DEFAULT 0,
    fiber REAL DEFAULT 0,
    source TEXT DEFAULT 'taco',
    created_at INTEGER ${NOW_DEFAULT},
    updated_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE INDEX IF NOT EXISTS idx_food_entries_date ON food_entries(log_date);`,
  `CREATE TABLE IF NOT EXISTS custom_foods (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kcal REAL NOT NULL DEFAULT 0,
    protein REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    fiber REAL NOT NULL DEFAULT 0,
    serving_label TEXT,
    serving_grams REAL,
    created_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE TABLE IF NOT EXISTS saved_meals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    items_json TEXT NOT NULL,
    created_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE TABLE IF NOT EXISTS food_favorites (
    food_id TEXT PRIMARY KEY,
    created_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE TABLE IF NOT EXISTS food_portions (
    id TEXT PRIMARY KEY,
    food_id TEXT NOT NULL,
    label TEXT NOT NULL,
    grams REAL NOT NULL,
    created_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE INDEX IF NOT EXISTS idx_food_portions_food ON food_portions(food_id);`,
  `ALTER TABLE daily_logs ADD COLUMN protein_override INTEGER DEFAULT 0;`,
  // Migration 010: medidas (abdomen/pescoco), composição corporal na pesagem e fotos de progresso.
  `ALTER TABLE body_measurements ADD COLUMN abdomen REAL;`,
  `ALTER TABLE body_measurements ADD COLUMN neck REAL;`,
  `ALTER TABLE weight_entries ADD COLUMN fat_mass_kg REAL;`,
  `ALTER TABLE weight_entries ADD COLUMN lean_mass_kg REAL;`,
  `ALTER TABLE weight_entries ADD COLUMN skeletal_muscle_kg REAL;`,
  `ALTER TABLE weight_entries ADD COLUMN visceral_fat REAL;`,
  `ALTER TABLE weight_entries ADD COLUMN body_water_pct REAL;`,
  `ALTER TABLE weight_entries ADD COLUMN bone_mass_kg REAL;`,
  `ALTER TABLE weight_entries ADD COLUMN bmr_kcal REAL;`,
  `ALTER TABLE weight_entries ADD COLUMN device TEXT;`,
  `CREATE TABLE IF NOT EXISTS progress_photos (
    id TEXT PRIMARY KEY,
    taken_at INTEGER NOT NULL,
    label TEXT,
    thumbnail TEXT,
    data_uri TEXT,
    file_uri TEXT,
    created_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE INDEX IF NOT EXISTS idx_progress_photos_taken ON progress_photos(taken_at);`,
  // Migration 011: fases do tratamento (titulação/manutenção/redução/encerrado), histórico e lotes arquivados.
  `ALTER TABLE user_medications ADD COLUMN phase TEXT DEFAULT 'titration';`,
  `ALTER TABLE user_medications ADD COLUMN phase_started_at INTEGER;`,
  `CREATE TABLE IF NOT EXISTS treatment_phase_history (
    id TEXT PRIMARY KEY,
    user_medication_id TEXT NOT NULL,
    phase TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    reason TEXT,
    created_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE INDEX IF NOT EXISTS idx_phase_history_med ON treatment_phase_history(user_medication_id, started_at);`,
  `ALTER TABLE inventory_items ADD COLUMN archived_at INTEGER;`,
  `UPDATE user_medications SET phase = 'titration' WHERE phase IS NULL;`,
  `UPDATE user_medications SET phase_started_at = start_date WHERE phase_started_at IS NULL;`,
  `INSERT INTO treatment_phase_history (id, user_medication_id, phase, started_at, reason, created_at)
   SELECT 'phase_init_' || id, id, COALESCE(phase, 'titration'), COALESCE(phase_started_at, start_date), 'Migração automática', created_at
   FROM user_medications
   WHERE NOT EXISTS (SELECT 1 FROM treatment_phase_history h WHERE h.user_medication_id = user_medications.id);`,
  // Migration 012: remédios de uso diário (pressão/glicemia) com horários e lembretes locais.
  `CREATE TABLE IF NOT EXISTS vital_medications (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    dose TEXT,
    kind TEXT NOT NULL DEFAULT 'pressure',
    times TEXT NOT NULL,
    enabled INTEGER DEFAULT 1,
    notes TEXT,
    created_at INTEGER ${NOW_DEFAULT},
    updated_at INTEGER ${NOW_DEFAULT}
  );`,
  `CREATE INDEX IF NOT EXISTS idx_vital_medications_enabled ON vital_medications(enabled);`,
  // Migration 013: conquistas (marcos). Guarda só a data de desbloqueio; o
  // estado pendente/desbloqueado é sempre recalculado a partir dos registros.
  `CREATE TABLE IF NOT EXISTS achievements (
    id TEXT PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    unlocked_at INTEGER NOT NULL
  );`,
  // Migration 014: dose personalizada por N aplicações no Planejador (usada
  // antes de retomar a titulação). Nulo = recurso desligado.
  `ALTER TABLE user_medications ADD COLUMN custom_dose REAL;`,
  `ALTER TABLE user_medications ADD COLUMN custom_dose_count INTEGER;`,
];
