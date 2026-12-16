/**
 * Duração de efeitos colaterais: usa `durationHours` quando informado e, se
 * estiver vazio, calcula pela diferença entre início e resolução.
 */

export interface EffectDurationLike {
  startedAt: number;
  endedAt?: number | null;
  durationHours?: number | null;
}

const HOUR_MS = 60 * 60 * 1000;

/** Duração em horas (null quando não há dados suficientes). */
export function effectDurationHours(effect: EffectDurationLike): number | null {
  const stored = effect.durationHours;
  if (stored != null && Number.isFinite(stored) && stored > 0) return stored;

  const { startedAt, endedAt } = effect;
  if (!Number.isFinite(startedAt) || endedAt == null || !Number.isFinite(endedAt)) return null;
  if (endedAt <= startedAt) return null;

  return Math.round(((endedAt - startedAt) / HOUR_MS) * 100) / 100;
}

/** "45 min", "12 h", "2 dias" (1 casa decimal abaixo de 10 dias). */
export function formatEffectDuration(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours) || hours <= 0) return '—';

  if (hours < 1) {
    return `${Math.max(1, Math.round(hours * 60))} min`;
  }
  if (hours < 24) {
    return `${Math.round(hours)} h`;
  }

  const days = hours / 24;
  if (days >= 10 || Math.abs(days - Math.round(days)) < 0.05) {
    const rounded = Math.round(days);
    return rounded === 1 ? '1 dia' : `${rounded} dias`;
  }
  return `${days.toFixed(1).replace('.', ',')} dias`;
}

/** Média das durações válidas (em horas), ou null. */
export function averageEffectDuration(effects: EffectDurationLike[]): number | null {
  const durations = effects
    .map(effectDurationHours)
    .filter((value): value is number => value != null && Number.isFinite(value));
  if (durations.length === 0) return null;
  return durations.reduce((sum, value) => sum + value, 0) / durations.length;
}
