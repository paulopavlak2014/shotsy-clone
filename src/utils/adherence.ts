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
