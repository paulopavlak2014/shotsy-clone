/**
 * Estimativa do nível do medicamento no corpo.
 *
 * Modelo: cada aplicação some de forma exponencial conforme a meia-vida
 * informada. O nível é a soma das doses remanescentes — é uma **estimativa
 * matemática**, não uma medição nem orientação médica.
 *
 * Funções puras: não acessam banco nem relógio (recebem timestamps).
 */

export interface DoseEvent {
  /** Momento da aplicação (ms). */
  at: number;
  /** Dose aplicada, na unidade do tratamento. */
  amount: number;
  /** `false` para doses puladas/perdidas (não entram no cálculo). */
  applied?: boolean;
}

export interface LevelPoint {
  at: number;
  level: number;
}

const HOUR_MS = 60 * 60 * 1000;

/** Meia-vida válida: número finito e maior que zero. */
export function isValidHalfLife(hours: number | null | undefined): hours is number {
  return typeof hours === 'number' && Number.isFinite(hours) && hours > 0;
}

/** Fração restante após `elapsedHours` (0,5^(t/meia-vida)). */
export function decayFactor(halfLifeHours: number, elapsedHours: number): number {
  if (!isValidHalfLife(halfLifeHours) || !Number.isFinite(elapsedHours) || elapsedHours < 0) {
    return 0;
  }
  return Math.pow(0.5, elapsedHours / halfLifeHours);
}

/** Nível estimado (soma das doses remanescentes) em um instante. */
export function levelAt(
  doses: DoseEvent[],
  halfLifeHours: number | null | undefined,
  atMs: number
): number {
  if (!isValidHalfLife(halfLifeHours) || !Number.isFinite(atMs)) return 0;

  let total = 0;
  for (const dose of doses) {
    if (dose.applied === false) continue;
    if (!Number.isFinite(dose.at) || !Number.isFinite(dose.amount)) continue;
    if (dose.amount <= 0 || dose.at > atMs) continue;

    total += dose.amount * decayFactor(halfLifeHours, (atMs - dose.at) / HOUR_MS);
  }

  return total;
}

/**
 * Série amostrada para o gráfico, de `fromMs` a `toMs`.
 * Retorna vazio quando não há meia-vida válida (a UI explica o motivo).
 */
export function buildLevelSeries(
  doses: DoseEvent[],
  halfLifeHours: number | null | undefined,
  fromMs: number,
  toMs: number,
  samples = 40
): LevelPoint[] {
  if (!isValidHalfLife(halfLifeHours)) return [];
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return [];
  if (!Number.isInteger(samples) || samples < 2 || samples > 500) return [];

  const step = (toMs - fromMs) / (samples - 1);
  const series: LevelPoint[] = [];
  for (let index = 0; index < samples; index += 1) {
    const at = Math.round(fromMs + step * index);
    series.push({ at, level: Math.round(levelAt(doses, halfLifeHours, at) * 100) / 100 });
  }
  return series;
}

/** Maior valor da série (0 quando vazia). */
export function peakLevel(series: LevelPoint[]): number {
  return series.reduce((max, point) => (point.level > max ? point.level : max), 0);
}
