/**
 * Conquistas (marcos) calculadas a partir dos registros existentes.
 *
 * O banco guarda apenas a data de desbloqueio (`achievements`); o estado
 * pendente/desbloqueado e as datas derivadas vêm sempre destas funções puras.
 * A linguagem é neutra: marcos de peso mostram só o fato, sem elogio nem
 * julgamento sobre ganhar ou perder peso.
 */
import { computeAdherenceStreak, type AdherenceInjection } from './adherence';
import { parseDateKey, shiftDateKey } from './dailyLog';

export type AchievementKey =
  | 'first_dose'
  | 'doses_4'
  | 'doses_12'
  | 'doses_24'
  | 'adherence_4_weeks'
  | 'adherence_12_weeks'
  | 'first_weight'
  | 'daily_tracking_7_days'
  | 'weight_change_2'
  | 'weight_change_5'
  | 'weight_change_10';

export type AchievementGroupKey = 'doses' | 'adherence' | 'records' | 'weight';

export interface AchievementDefinition {
  key: AchievementKey;
  group: AchievementGroupKey;
  groupLabel: string;
  title: string;
  description: string;
}

export const ACHIEVEMENT_GROUP_LABELS: Record<AchievementGroupKey, string> = {
  doses: 'Aplicações',
  adherence: 'Sequência de adesão',
  records: 'Registros',
  weight: 'Variação de peso',
};

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  {
    key: 'first_dose',
    group: 'doses',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.doses,
    title: 'Primeira aplicação',
    description: 'Uma aplicação registrada no histórico.',
  },
  {
    key: 'doses_4',
    group: 'doses',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.doses,
    title: '4 aplicações',
    description: 'Quatro aplicações registradas no histórico.',
  },
  {
    key: 'doses_12',
    group: 'doses',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.doses,
    title: '12 aplicações',
    description: 'Doze aplicações registradas no histórico.',
  },
  {
    key: 'doses_24',
    group: 'doses',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.doses,
    title: '24 aplicações',
    description: 'Vinte e quatro aplicações registradas no histórico.',
  },
  {
    key: 'adherence_4_weeks',
    group: 'adherence',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.adherence,
    title: '4 semanas seguidas',
    description: 'Quatro semanas consecutivas com registro dentro da tolerância de adesão.',
  },
  {
    key: 'adherence_12_weeks',
    group: 'adherence',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.adherence,
    title: '12 semanas seguidas',
    description: 'Doze semanas consecutivas com registro dentro da tolerância de adesão.',
  },
  {
    key: 'first_weight',
    group: 'records',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.records,
    title: 'Primeiro registro de peso',
    description: 'Um peso registrado no histórico.',
  },
  {
    key: 'daily_tracking_7_days',
    group: 'records',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.records,
    title: '7 dias seguidos de registro',
    description: 'Sete dias consecutivos com registro de água ou proteína no diário.',
  },
  {
    key: 'weight_change_2',
    group: 'weight',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.weight,
    title: 'Variação de 2 kg',
    description: 'O peso registrado variou 2 kg em relação ao primeiro peso do histórico.',
  },
  {
    key: 'weight_change_5',
    group: 'weight',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.weight,
    title: 'Variação de 5 kg',
    description: 'O peso registrado variou 5 kg em relação ao primeiro peso do histórico.',
  },
  {
    key: 'weight_change_10',
    group: 'weight',
    groupLabel: ACHIEVEMENT_GROUP_LABELS.weight,
    title: 'Variação de 10 kg',
    description: 'O peso registrado variou 10 kg em relação ao primeiro peso do histórico.',
  },
];

const DEFINITION_BY_KEY = new Map<string, AchievementDefinition>(
  ACHIEVEMENT_DEFINITIONS.map((definition) => [definition.key, definition])
);

export function achievementDefinition(key: string): AchievementDefinition | null {
  return DEFINITION_BY_KEY.get(key) ?? null;
}

export interface AchWeightEntry {
  weight: number;
  measuredAt: number;
}

export interface AchDailyLog {
  logDate: string;
  waterMl?: number | null;
  proteinG?: number | null;
}

export interface AchievementInput {
  injections: AdherenceInjection[];
  weights: AchWeightEntry[];
  dailyLogs: AchDailyLog[];
  toleranceDays?: number;
  now?: number;
}

export interface DerivedAchievement {
  key: AchievementKey;
  unlockedAt: number;
}

export interface AchievementRowLike {
  key: string;
  unlockedAt: number | null;
}

export interface AchievementState extends AchievementDefinition {
  unlocked: boolean;
  unlockedAt: number | null;
}

function doseUnlockTimes(injections: AdherenceInjection[]): number[] {
  return injections
    .filter((injection) => injection.status === 'administered')
    .map((injection) => {
      const administered = Number(injection.administeredAt);
      if (injection.administeredAt != null && Number.isFinite(administered)) return administered;
      return Number(injection.scheduledAt);
    })
    .filter((time) => Number.isFinite(time))
    .sort((a, b) => a - b);
}

function weightMilestones(weights: AchWeightEntry[], now: number): Map<AchievementKey, number> {
  const result = new Map<AchievementKey, number>();
  const valid = weights
    .filter((entry) => Number.isFinite(entry.measuredAt) && Number.isFinite(entry.weight) && entry.weight > 0)
    .slice()
    .sort((a, b) => a.measuredAt - b.measuredAt);
  if (valid.length === 0) return result;

  result.set('first_weight', Math.min(valid[0].measuredAt, now));
  const initial = valid[0].weight;
  const thresholds: { kg: number; key: AchievementKey }[] = [
    { kg: 2, key: 'weight_change_2' },
    { kg: 5, key: 'weight_change_5' },
    { kg: 10, key: 'weight_change_10' },
  ];
  for (const threshold of thresholds) {
    for (let index = 1; index < valid.length; index += 1) {
      if (Math.abs(valid[index].weight - initial) >= threshold.kg - 1e-9) {
        result.set(threshold.key, Math.min(valid[index].measuredAt, now));
        break;
      }
    }
  }
  return result;
}

function dailyTrackingMilestone(dailyLogs: AchDailyLog[], now: number): number | null {
  const keys = Array.from(
    new Set(
      dailyLogs
        .filter((entry) => (Number(entry.waterMl) || 0) > 0 || (Number(entry.proteinG) || 0) > 0)
        .map((entry) => String(entry.logDate ?? ''))
        .filter((key) => parseDateKey(key) != null)
    )
  ).sort();
  if (keys.length < 7) return null;

  let run = 1;
  for (let index = 1; index < keys.length; index += 1) {
    if (shiftDateKey(keys[index - 1], 1) === keys[index]) {
      run += 1;
    } else {
      run = 1;
    }
    if (run >= 7) {
      const dayMs = parseDateKey(keys[index]);
      return dayMs != null ? Math.min(dayMs, now) : now;
    }
  }
  return null;
}

/**
 * Marcos alcançados e a data em que cada um foi atingido.
 * As datas de desbloqueio vêm do próprio histórico (não de "agora"), para que
 * um usuário antigo receba as conquistas com a data real do registro.
 */
export function computeDerivedAchievements(input: AchievementInput): DerivedAchievement[] {
  const now = Number.isFinite(input.now) ? Number(input.now) : Date.now();
  const unlocked = new Map<AchievementKey, number>();

  const doseTimes = doseUnlockTimes(input.injections);
  if (doseTimes.length >= 1) unlocked.set('first_dose', doseTimes[0]);
  if (doseTimes.length >= 4) unlocked.set('doses_4', doseTimes[3]);
  if (doseTimes.length >= 12) unlocked.set('doses_12', doseTimes[11]);
  if (doseTimes.length >= 24) unlocked.set('doses_24', doseTimes[23]);

  const streak = computeAdherenceStreak(input.injections, {
    now,
    toleranceDays: input.toleranceDays,
  });
  for (const milestone of streak.milestones) {
    unlocked.set(milestone.weeks === 4 ? 'adherence_4_weeks' : 'adherence_12_weeks', milestone.at);
  }

  for (const [key, at] of weightMilestones(input.weights, now)) {
    unlocked.set(key, at);
  }

  const trackingAt = dailyTrackingMilestone(input.dailyLogs, now);
  if (trackingAt != null) unlocked.set('daily_tracking_7_days', trackingAt);

  return ACHIEVEMENT_DEFINITIONS.filter((definition) => unlocked.has(definition.key)).map((definition) => ({
    key: definition.key as AchievementKey,
    unlockedAt: unlocked.get(definition.key as AchievementKey) as number,
  }));
}

/** Junta as definições com as linhas salvas no banco (desbloqueadas primeiro). */
export function buildAchievementStates(rows: AchievementRowLike[]): AchievementState[] {
  const saved = new Map<string, number>();
  for (const row of rows) {
    if (!row?.key) continue;
    const at = Number(row.unlockedAt);
    if (Number.isFinite(at)) saved.set(row.key, at);
  }
  return ACHIEVEMENT_DEFINITIONS.map((definition) => ({
    ...definition,
    unlocked: saved.has(definition.key),
    unlockedAt: saved.get(definition.key) ?? null,
  }));
}

export function sortAchievementStates(states: AchievementState[]): AchievementState[] {
  return states.slice().sort((a, b) => {
    if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
    if (a.unlocked && b.unlocked) return (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0);
    return 0;
  });
}
