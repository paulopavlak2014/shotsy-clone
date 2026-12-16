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

export interface EffectTimingLike {
  startedAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Dias entre a ?ltima aplica??o (at? o in?cio do efeito) e o in?cio do efeito.
 * Null quando n?o h? aplica??o anterior ou datas inv?lidas.
 */
export function daysAfterLastDose(startedAt: number, doseTimes: number[]): number | null {
  if (!Number.isFinite(startedAt)) return null;
  let last = -Infinity;
  for (const time of doseTimes) {
    if (Number.isFinite(time) && time <= startedAt && time > last) last = time;
  }
  if (!Number.isFinite(last)) return null;
  return Math.max(0, Math.floor((startedAt - last) / DAY_MS));
}

/** Filtra efeitos pelo início no período em dias (0/null = tudo). */
export function filterEffectsByPeriod<T extends EffectTimingLike>(
  effects: T[],
  days: number | null | undefined,
  now = Date.now()
): T[] {
  if (days == null || days <= 0) return effects.slice();
  const since = now - days * DAY_MS;
  return effects.filter((effect) => Number.isFinite(effect.startedAt) && effect.startedAt >= since);
}

/**
 * Agrupa os efeitos por dias desde a última aplicação:
 * 0–1, 2–3, 4–5, 6–7 e 8+ dias. Retorna também o total vinculado.
 */
export function effectsByDaysAfterDose(
  effects: EffectTimingLike[],
  doseTimes: number[]
): { label: string; value: number }[] {
  const labels = ['0–1', '2–3', '4–5', '6–7', '8+'];
  const buckets = [0, 0, 0, 0, 0];
  for (const effect of effects) {
    const days = daysAfterLastDose(effect.startedAt, doseTimes);
    if (days == null) continue;
    if (days <= 1) buckets[0] += 1;
    else if (days <= 3) buckets[1] += 1;
    else if (days <= 5) buckets[2] += 1;
    else if (days <= 7) buckets[3] += 1;
    else buckets[4] += 1;
  }
  return labels.map((label, index) => ({ label, value: buckets[index] }));
}
