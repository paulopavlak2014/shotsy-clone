/**
 * Meta de peso: validação, progresso e previsão pela tendência recente.
 * Tudo com dados do próprio usuário; não é recomendação médica.
 */

export const MIN_GOAL_KG = 30;
export const MAX_GOAL_KG = 300;
const DAY = 24 * 60 * 60 * 1000;

export interface WeightPointLike {
  measuredAt: number;
  weight: number;
}

/** Valida meta e devolve mensagem de erro (ou null). */
export function validateWeightGoal(
  goalKg: number | null | undefined,
  goalDate: number | null | undefined,
  now = Date.now()
): string | null {
  if (goalKg == null || !Number.isFinite(goalKg)) return 'Informe o peso-alvo.';
  if (goalKg < MIN_GOAL_KG || goalKg > MAX_GOAL_KG) {
    return `O peso-alvo deve ficar entre ${MIN_GOAL_KG} e ${MAX_GOAL_KG} kg.`;
  }
  if (goalDate != null && (!Number.isFinite(goalDate) || goalDate < now - DAY)) {
    return 'A data da meta deve ser hoje ou no futuro.';
  }
  return null;
}

/**
 * Progresso de 0 a 100% entre o peso inicial e a meta.
 * Devolve null quando não há dados suficientes.
 */
export function goalProgress(
  startKg: number | null | undefined,
  currentKg: number | null | undefined,
  goalKg: number | null | undefined
): number | null {
  if (startKg == null || currentKg == null || goalKg == null) return null;
  if (![startKg, currentKg, goalKg].every((value) => Number.isFinite(value))) return null;
  if (startKg === goalKg) return currentKg <= goalKg ? 100 : 0;

  const total = startKg - goalKg;
  const done = startKg - currentKg;
  const percent = (done / total) * 100;
  return Math.max(0, Math.min(100, Math.round(percent)));
}

/**
 * Tendência recente em kg/semana, usando até `days` dias.
 * Null quando há menos de 2 pontos ou menos de 7 dias de intervalo.
 */
export function weeklyTrend(
  points: WeightPointLike[],
  days = 28,
  now = Date.now()
): number | null {
  const cutoff = now - days * DAY;
  const sorted = points
    .filter((point) => Number.isFinite(point.weight) && Number.isFinite(point.measuredAt))
    .filter((point) => point.measuredAt >= cutoff)
    .sort((a, b) => a.measuredAt - b.measuredAt);

  if (sorted.length < 2) return null;
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const elapsedDays = (last.measuredAt - first.measuredAt) / DAY;
  if (elapsedDays < 7) return null;

  const perWeek = ((last.weight - first.weight) / elapsedDays) * 7;
  return Math.round(perWeek * 100) / 100;
}

/**
 * Data prevista para atingir a meta, mantendo a tendência recente.
 * Null se a tendência não aponta para a meta ou é praticamente zero.
 * Limite de 5 anos para não devolver datas absurdas.
 */
export function forecastGoalDate(
  currentKg: number | null | undefined,
  goalKg: number | null | undefined,
  weeklyRate: number | null | undefined,
  now = Date.now()
): number | null {
  if (currentKg == null || goalKg == null || weeklyRate == null) return null;
  if (![currentKg, goalKg, weeklyRate].every((value) => Number.isFinite(value))) return null;
  if (Math.abs(weeklyRate) < 0.05) return null;

  const remaining = currentKg - goalKg;
  if (remaining === 0) return now;
  // Precisa perder peso (remaining > 0) com taxa negativa, ou ganhar com positiva.
  if (remaining > 0 && weeklyRate >= 0) return null;
  if (remaining < 0 && weeklyRate <= 0) return null;

  const weeks = Math.abs(remaining / weeklyRate);
  const ms = now + weeks * 7 * DAY;
  if (ms > now + 5 * 365 * DAY) return null;
  return Math.round(ms);
}
