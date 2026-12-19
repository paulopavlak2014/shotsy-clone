/**
 * Adesão ao tratamento.
 *
 * Regra:
 * - "Previstas" = doses agendadas cuja janela de tolerância já terminou
 *   (dose agendada até hoje + dias de tolerância), mais as já aplicadas.
 * - "Aplicadas" = doses com status `administered`.
 * - No prazo: aplicada até o fim do dia agendado + tolerância.
 * - Com atraso: aplicada depois dessa janela.
 * - Adesão = aplicadas / previstas (null quando ainda não há previstas).
 */

export const DEFAULT_ADHERENCE_TOLERANCE_DAYS = 2;
export const MAX_ADHERENCE_TOLERANCE_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

export interface AdherenceInjection {
  scheduledAt: number;
  status?: string | null;
  administeredAt?: number | null;
}

export interface AdherenceSummary {
  expected: number;
  applied: number;
  onTime: number;
  late: number;
  /** Ainda dentro da janela de tolerância (não entram em "previstas"). */
  waiting: number;
  upcoming: number;
  /** Aplicadas / previstas em %, ou null se ainda não há previstas. */
  percent: number | null;
}

export function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function endOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

export function normalizeToleranceDays(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_ADHERENCE_TOLERANCE_DAYS;
  return Math.min(MAX_ADHERENCE_TOLERANCE_DAYS, Math.max(0, Math.round(number)));
}

/** Fim da janela de tolerância: fim do dia agendado + N dias. */
export function toleranceWindowEnd(scheduledAt: number, toleranceDays = DEFAULT_ADHERENCE_TOLERANCE_DAYS): number {
  const tolerance = normalizeToleranceDays(toleranceDays);
  return endOfDay(scheduledAt) + tolerance * DAY;
}

export function isAppliedOnTime(
  injection: AdherenceInjection,
  toleranceDays = DEFAULT_ADHERENCE_TOLERANCE_DAYS
): boolean {
  if (injection.status !== 'administered') return false;
  const at = injection.administeredAt;
  if (at == null || !Number.isFinite(at)) return false;
  return at <= toleranceWindowEnd(injection.scheduledAt, toleranceDays);
}

export function isAppliedLate(
  injection: AdherenceInjection,
  toleranceDays = DEFAULT_ADHERENCE_TOLERANCE_DAYS
): boolean {
  if (injection.status !== 'administered') return false;
  const at = injection.administeredAt;
  if (at == null || !Number.isFinite(at)) return false;
  return at > toleranceWindowEnd(injection.scheduledAt, toleranceDays);
}

export function summarizeAdherence(
  injections: AdherenceInjection[],
  options: { now?: number; toleranceDays?: number } = {}
): AdherenceSummary {
  const now = options.now ?? Date.now();
  const toleranceDays = normalizeToleranceDays(options.toleranceDays ?? DEFAULT_ADHERENCE_TOLERANCE_DAYS);
  const todayStart = startOfDay(now);

  let expected = 0;
  let applied = 0;
  let onTime = 0;
  let late = 0;
  let waiting = 0;
  let upcoming = 0;

  for (const injection of injections) {
    if (!Number.isFinite(injection.scheduledAt)) continue;
    const scheduledDay = startOfDay(injection.scheduledAt);

    if (scheduledDay > todayStart) {
      upcoming += 1;
      continue;
    }

    const isApplied = injection.status === 'administered' && injection.administeredAt != null;
    if (isApplied) {
      expected += 1;
      applied += 1;
      if (isAppliedLate(injection, toleranceDays)) late += 1;
      else onTime += 1;
      continue;
    }

    if (toleranceWindowEnd(injection.scheduledAt, toleranceDays) < now) {
      expected += 1;
    } else {
      waiting += 1;
    }
  }

  const percent = expected > 0 ? Math.max(0, Math.min(100, Math.round((applied / expected) * 100))) : null;
  return { expected, applied, onTime, late, waiting, upcoming, percent };
}

/**
 * Escopo de adesão por fase:
 * - fases ativas: ignora doses não aplicadas agendadas antes do início da fase atual
 *   (fora da agenda da fase atual);
 * - encerrado/pós-tratamento: mantém as aplicadas e ignora doses não aplicadas
 *   agendadas a partir do encerramento (não viram "perdidas").
 */
export function scopeAdherenceByPhase<T extends AdherenceInjection>(
  injections: T[],
  options: { phase?: string | null; phaseStartedAt?: number | null }
): T[] {
  const phase = options.phase ?? 'titration';
  const start = options.phaseStartedAt ?? null;
  return injections.filter((injection) => {
    if (injection.status === 'administered') return true;
    if (!Number.isFinite(injection.scheduledAt)) return false;
    if (phase === 'off') {
      return start == null ? false : injection.scheduledAt < start;
    }
    return start == null ? true : injection.scheduledAt >= start;
  });
}

// ---------------------------------------------------------------------------
// Sequência de adesão (semanas consecutivas dentro da tolerância)
// ---------------------------------------------------------------------------

const STREAK_MILESTONES = [4, 12] as const;
export type AdherenceStreakMilestoneWeeks = (typeof STREAK_MILESTONES)[number];

export interface AdherenceStreakMilestone {
  weeks: AdherenceStreakMilestoneWeeks;
  /** Momento em que a sequência atingiu o marco (última aplicação no prazo da semana). */
  at: number;
}

export interface AdherenceStreakResult {
  /** Semanas consecutivas contando a semana atual (ou a última semana concluída). */
  current: number;
  /** Maior sequência já alcançada no histórico. */
  best: number;
  /** Marcos de 4 e 12 semanas, com a data em que foram atingidos. */
  milestones: AdherenceStreakMilestone[];
}

interface WeekBucket {
  weekStart: number;
  total: number;
  onTime: number;
  late: number;
  missed: number;
  overdue: number;
  waiting: number;
  future: number;
  lastOnTimeAt: number | null;
}

/** Segunda-feira 00:00 local da semana da data informada. */
export function startOfWeek(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  const day = date.getDay(); // 0 = domingo … 6 = sábado
  date.setDate(date.getDate() + (day === 0 ? -6 : 1 - day));
  return date.getTime();
}

function addLocalDays(timestamp: number, days: number): number {
  const date = new Date(timestamp);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

function hasWeekFailure(bucket: WeekBucket): boolean {
  return bucket.late > 0 || bucket.missed > 0 || bucket.overdue > 0;
}

function isAdherentWeek(bucket: WeekBucket): boolean {
  return bucket.onTime > 0 && !hasWeekFailure(bucket);
}

/**
 * Calcula a sequência de semanas aderentes.
 *
 * Regra:
 * - A semana é local, de segunda a domingo, pela data agendada da dose.
 * - Uma semana conta quando tem pelo menos 1 dose aplicada dentro da janela de
 *   tolerância e nenhuma dose atrasada, pulada, perdida ou vencida.
 * - Dose pendente ainda dentro da tolerância (inclusive de uma semana anterior
 *   que cruza o prazo) não quebra nem conta a sequência; quando a janela fecha
 *   sem aplicação, a semana falha.
 * - Semana sem nenhuma dose no histórico encerra a sequência.
 */
export function computeAdherenceStreak(
  injections: AdherenceInjection[],
  options: { now?: number; toleranceDays?: number } = {}
): AdherenceStreakResult {
  const now = options.now ?? Date.now();
  const toleranceDays = normalizeToleranceDays(options.toleranceDays ?? DEFAULT_ADHERENCE_TOLERANCE_DAYS);
  const currentWeekStart = startOfWeek(now);
  const buckets = new Map<number, WeekBucket>();

  for (const injection of injections) {
    if (!Number.isFinite(injection.scheduledAt)) continue;
    const weekStart = startOfWeek(injection.scheduledAt);
    if (weekStart > currentWeekStart) continue;

    let bucket = buckets.get(weekStart);
    if (!bucket) {
      bucket = {
        weekStart,
        total: 0,
        onTime: 0,
        late: 0,
        missed: 0,
        overdue: 0,
        waiting: 0,
        future: 0,
        lastOnTimeAt: null,
      };
      buckets.set(weekStart, bucket);
    }
    bucket.total += 1;

    const scheduledAt = injection.scheduledAt;
    const administeredRaw = Number(injection.administeredAt);
    const administeredAt =
      injection.administeredAt != null && Number.isFinite(administeredRaw) ? administeredRaw : null;

    if (injection.status === 'administered' && administeredAt != null) {
      if (administeredAt <= toleranceWindowEnd(scheduledAt, toleranceDays)) {
        bucket.onTime += 1;
        if (bucket.lastOnTimeAt == null || administeredAt > bucket.lastOnTimeAt) {
          bucket.lastOnTimeAt = administeredAt;
        }
      } else {
        bucket.late += 1;
      }
      continue;
    }

    if (injection.status === 'skipped' || injection.status === 'missed') {
      bucket.missed += 1;
      continue;
    }

    if (scheduledAt > now) {
      bucket.future += 1;
    } else if (toleranceWindowEnd(scheduledAt, toleranceDays) < now) {
      bucket.overdue += 1;
    } else {
      bucket.waiting += 1;
    }
  }

  const weekStarts = Array.from(buckets.keys()).sort((a, b) => a - b);
  const milestones: AdherenceStreakMilestone[] = [];
  let best = 0;
  let bestRun = 0;
  const reached = new Set<AdherenceStreakMilestoneWeeks>();

  if (weekStarts.length > 0) {
    const earliest = weekStarts[0];
    let cursor = earliest;
    let guard = 0;
    while (cursor <= currentWeekStart && guard++ < 3000) {
      const bucket = buckets.get(cursor);
      if (!bucket) {
        bestRun = 0;
      } else if (hasWeekFailure(bucket)) {
        bestRun = 0;
      } else if (isAdherentWeek(bucket)) {
        bestRun += 1;
        if (bestRun > best) best = bestRun;
        for (const milestone of STREAK_MILESTONES) {
          if (bestRun >= milestone && !reached.has(milestone)) {
            reached.add(milestone);
            milestones.push({
              weeks: milestone,
              at: bucket.lastOnTimeAt ?? addLocalDays(cursor, 7),
            });
          }
        }
      }
      // Semana só com doses futuras ou pendentes dentro da tolerância:
      // não conta ainda, mas também não quebra a sequência.
      cursor = addLocalDays(cursor, 7);
    }
  }

  let current = 0;
  let cursor = currentWeekStart;
  let guard = 0;
  while (guard++ < 1000) {
    const bucket = buckets.get(cursor);
    if (!bucket) {
      // Semana atual ainda sem doses: olha a semana anterior. Semana anterior
      // sem doses encerra a sequência.
      if (cursor === currentWeekStart) {
        cursor = addLocalDays(cursor, -7);
        continue;
      }
      break;
    }
    if (hasWeekFailure(bucket)) break;
    if (isAdherentWeek(bucket)) {
      current += 1;
      cursor = addLocalDays(cursor, -7);
      continue;
    }
    if (bucket.waiting > 0 || (cursor === currentWeekStart && bucket.future > 0)) {
      cursor = addLocalDays(cursor, -7);
      continue;
    }
    break;
  }

  return { current, best, milestones };
}
