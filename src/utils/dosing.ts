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

export interface PendingDoseLike {
  id: string;
  dose: number;
  doseUnit?: string | null;
  status?: string | null;
}

/**
 * Doses pendentes que precisam ser reescritas quando "Manter a dose" está
 * ativo: só entram as que ainda estão pendentes e cuja dose/unidade difere da
 * dose mantida. Evita reescrever linhas já iguais ou administradas.
 */
export function pendingHoldDoseUpdates<T extends PendingDoseLike>(
  rows: T[],
  dose: number,
  doseUnit?: string | null
): T[] {
  if (!Number.isFinite(dose) || dose <= 0) return [];
  const targetUnit = doseUnit || 'mg';
  return rows.filter((row) => {
    if ((row.status ?? 'pending') !== 'pending') return false;
    const sameDose = Math.abs(Number(row.dose) - dose) <= 1e-9;
    const sameUnit = (row.doseUnit || 'mg') === targetUnit;
    return !sameDose || !sameUnit;
  });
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

export interface CustomDoseHold {
  dose: number;
  /** Quantidade de aplicações nessa dose antes de retomar a titulação. */
  count: number;
}

/**
 * Valida a "dose personalizada por N aplicações" do Planejador.
 * Retorna null quando dose ou quantidade estão vazias/inválidas.
 */
export function normalizeCustomDoseHold(dose: unknown, count: unknown): CustomDoseHold | null {
  // Aceita número ou texto com vírgula decimal ("0,5").
  const parsedDose =
    typeof dose === 'string' ? Number(dose.trim().replace(',', '.')) : Number(dose);
  if (!Number.isFinite(parsedDose) || parsedDose <= 0) return null;
  const parsedCount = Math.floor(Number(count));
  if (!Number.isFinite(parsedCount) || parsedCount < 1) return null;
  return { dose: parsedDose, count: parsedCount };
}

/**
 * Dose em que a titulação é retomada depois da dose personalizada: primeira
 * etapa do plano com dose maior que a escolhida; se não houver, a última etapa.
 * Sem plano de titulação, retorna null.
 */
export function resumedTitrationDose(
  steps: TitrationStep[] | null | undefined,
  customDose: number
): number | null {
  const ordered = normalizeSteps(steps);
  if (ordered.length === 0) return null;
  const next = ordered.find((step) => step.dose > customDose + 1e-9);
  return (next ?? ordered[ordered.length - 1]).dose;
}

/**
 * Sequência de doses por aplicação quando o usuário escolhe uma dose
 * personalizada por N aplicações antes de retomar a titulação:
 * - aplicações 1..N usam `dose`;
 * - depois a titulação retoma na primeira etapa com dose maior que a escolhida,
 *   respeitando a duração original de cada etapa (em aplicações);
 * - sem etapa maior, fica na última etapa do plano; sem plano, usa `fallbackDose`.
 *
 * `steps` deve estar ancorado no início da agenda (como `effectiveSteps` do
 * Planejador), com os offsets em dias/semana contados a partir da 1ª aplicação.
 */
export function customHoldDoseSequence(params: {
  dose: number;
  count: number;
  totalApplications: number;
  intervalDays: number;
  steps?: TitrationStep[] | null;
  fallbackDose?: number;
}): number[] {
  const total = Math.max(0, Math.floor(Number(params.totalApplications) || 0));
  if (total === 0) return [];
  const fallback =
    Number.isFinite(Number(params.fallbackDose)) && Number(params.fallbackDose) > 0
      ? Number(params.fallbackDose)
      : 0;
  const hold = normalizeCustomDoseHold(params.dose, params.count);
  if (!hold) {
    return fallback > 0 ? Array.from({ length: total }, () => fallback) : [];
  }
  const out = Array.from({ length: total }, () => hold.dose);
  if (total <= hold.count) return out;

  const ordered = normalizeSteps(params.steps);
  if (ordered.length === 0) {
    const rest = fallback > 0 ? fallback : hold.dose;
    for (let i = hold.count; i < total; i++) out[i] = rest;
    return out;
  }

  const interval = Math.max(1, Math.floor(Number(params.intervalDays) || 1));
  // Índice (0-based) da aplicação em que cada etapa começa.
  const starts = ordered.map((step) =>
    Math.max(0, Math.ceil(stepStartDays(step) / interval - 1e-9))
  );

  // Blocos de dose com a duração original em aplicações. Etapas sem nenhuma
  // aplicação (mesmo offset da seguinte) são ignoradas; a última vai até o fim.
  const blocks: { dose: number; duration: number }[] = [];
  for (let i = 0; i < ordered.length; i++) {
    if (i < ordered.length - 1) {
      const span = starts[i + 1] - starts[i];
      if (span > 0) blocks.push({ dose: ordered[i].dose, duration: span });
    } else {
      blocks.push({ dose: ordered[i].dose, duration: Infinity });
    }
  }
  if (blocks.length === 0) blocks.push({ dose: ordered[ordered.length - 1].dose, duration: Infinity });

  // Retoma na primeira etapa com dose maior que a personalizada; senão, na última.
  let resumeIndex = blocks.findIndex((block) => block.dose > hold.dose + 1e-9);
  if (resumeIndex < 0) resumeIndex = blocks.length - 1;

  let index = hold.count;
  for (let b = resumeIndex; b < blocks.length && index < total; b++) {
    const duration = b === blocks.length - 1 ? total - index : blocks[b].duration;
    for (let k = 0; k < duration && index < total; k++, index++) {
      out[index] = blocks[b].dose;
    }
  }
  // Garante preenchimento caso o plano tenha sido inconsistente.
  const lastDose = blocks[blocks.length - 1].dose;
  while (index < total) {
    out[index] = lastDose;
    index++;
  }
  return out;
}
