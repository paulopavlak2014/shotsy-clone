/**
 * Regras de titulação compartilhadas entre a prévia do planejador e a
 * geração real da agenda, para que as duas sempre mostrem a mesma dose.
 */

export interface TitrationStep {
  week?: number;
  day?: number;
  dose: number;
}

/**
 * Intervalo entre aplicações, em dias.
 * Prefere o intervalo escolhido pelo usuário; senão usa a frequência do
 * medicamento (semanal = 7, diária = 1, 2× ao dia = 1 dia com duas aplicações).
 */
export function intervalDaysFor(
  frequency: string | null | undefined,
  intervalDays?: number | null
): number {
  if (intervalDays && intervalDays > 0) return Math.round(intervalDays);
  switch (frequency) {
    case 'weekly':
      return 7;
    case 'daily':
    case 'twice-daily':
      return 1;
    default:
      return 7;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Converte uma etapa para "dias completos desde o início". */
export function stepStartDays(step: TitrationStep): number {
  if (step.day != null) return Math.max(0, Number(step.day) - 1);
  if (step.week != null) return Math.max(0, (Number(step.week) - 1) * 7);
  return 0;
}

/** Ordem crescente independente de ter vindo semana/dia fora de sequência. */
export function normalizeSteps(steps: TitrationStep[] | null | undefined): TitrationStep[] {
  if (!Array.isArray(steps)) return [];
  return [...steps]
    .filter((s) => s && typeof s.dose === 'number')
    .sort((a, b) => stepStartDays(a) - stepStartDays(b));
}

/**
 * Dose vigente em `timeMs`, dado o início do tratamento e o plano de titulação.
 * Sem plano, usa `fallbackDose`.
 */
export function doseAtTime(
  steps: TitrationStep[] | null | undefined,
  startMs: number,
  timeMs: number,
  fallbackDose: number
): number {
  const ordered = normalizeSteps(steps);
  if (!ordered.length) return fallbackDose;

  const elapsedDays = Math.floor((timeMs - startMs) / DAY_MS);
  let dose = ordered[0].dose;
  for (const step of ordered) {
    if (elapsedDays >= stepStartDays(step)) dose = step.dose;
    else break;
  }
  return dose;
}

/** Índice da etapa de titulação correspondente a um instante. */
export function titrationIndexAtTime(
  steps: TitrationStep[] | null | undefined,
  startMs: number,
  timeMs: number
): number {
  const ordered = normalizeSteps(steps);
  const elapsedDays = Math.floor((timeMs - startMs) / DAY_MS);
  let index = 0;
  ordered.forEach((step, i) => {
    if (elapsedDays >= stepStartDays(step)) index = i;
  });
  return index;
}

/** True quando o intervalo escolhido é menor que o mínimo cadastrado no catálogo. */
export function isIntervalBelowMinimum(
  intervalDays: number | null | undefined,
  minIntervalDays: number | null | undefined
): boolean {
  const interval = Number(intervalDays);
  const min = Number(minIntervalDays);
  if (!Number.isFinite(interval) || interval <= 0) return false;
  if (!Number.isFinite(min) || min <= 0) return false;
  return interval < min;
}
