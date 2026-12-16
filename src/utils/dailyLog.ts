/**
 * Utilitários puros do diário diário.
 * Datas são chaves locais `YYYY-MM-DD` (sem fuso UTC, para não “pular” o dia).
 */

export const SCALE_FIELDS = ['appetite', 'foodNoise', 'energy', 'mood'] as const;
export type ScaleField = (typeof SCALE_FIELDS)[number];

const pad2 = (value: number) => String(value).padStart(2, '0');

/** Data local de um timestamp, no formato YYYY-MM-DD. */
export function dateKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Converte YYYY-MM-DD em timestamp local (meio-dia, evita DST). */
export function parseDateKey(key: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key ?? ''));
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date.getTime();
}

/** Soma (ou subtrai) dias de uma chave de data. */
export function shiftDateKey(key: string, days: number): string {
  const ms = parseDateKey(key);
  if (ms == null) return key;
  const date = new Date(ms);
  date.setDate(date.getDate() + Number(days || 0));
  return dateKey(date.getTime());
}

/**
 * Matriz de 6 semanas × 7 dias do mês (domingo primeiro).
 * Dias fora do mês vêm como `null`.
 */
export function monthMatrix(year: number, monthIndex: number): (string | null)[][] {
  const firstDay = new Date(year, monthIndex, 1, 12).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells: (string | null)[] = Array.from({ length: 42 }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells[firstDay + day - 1] = `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
  }

  const weeks: (string | null)[][] = [];
  for (let index = 0; index < 42; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

/** “dezembro de 2026” */
export function monthLabel(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1, 12).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
}

/** Escala válida: inteiro de 1 a 5. */
export function isValidScale(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

/** Normaliza entrada para escala 1–5 (ou null). */
export function normalizeScale(value: unknown): number | null {
  const number = Number(value);
  return isValidScale(number) ? number : null;
}

/** Normaliza mililitros/gramas: inteiro >= 0 ou null. */
export function normalizeAmount(value: unknown, max = 100000): number | null {
  if (value === '' || value == null) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > max) return null;
  return Math.round(number);
}

/** Rótulo curto de uma nota da escala. */
export function scaleLabel(value: number | null | undefined): string {
  switch (value) {
    case 1:
      return 'Muito baixo';
    case 2:
      return 'Baixo';
    case 3:
      return 'Neutro';
    case 4:
      return 'Bom';
    case 5:
      return 'Muito bom';
    default:
      return 'Não informado';
  }
}

export type DailyScaleField = 'appetite' | 'foodNoise' | 'energy' | 'mood';

export const WEEKLY_FIELDS: { key: DailyScaleField; label: string; color: string }[] = [
  { key: 'appetite', label: 'Apetite', color: '#f97316' },
  { key: 'foodNoise', label: 'Ruído alimentar', color: '#a855f7' },
  { key: 'energy', label: 'Energia', color: '#0ea5e9' },
  { key: 'mood', label: 'Humor', color: '#d946ef' },
];

export interface DailyLogLike {
  logDate: string;
  appetite?: number | null;
  foodNoise?: number | null;
  energy?: number | null;
  mood?: number | null;
  waterMl?: number | null;
  proteinG?: number | null;
  calories?: number | null;
  notes?: string | null;
}

/** Série dos últimos N dias (mais antigo -> hoje), com valor ou null. */
export function weeklySeries<T extends DailyLogLike>(
  logs: T[],
  field: DailyScaleField,
  days = 7,
  now = Date.now()
): { key: string; label: string; value: number | null }[] {
  const count = Math.max(1, Math.min(31, Math.round(days)));
  const byDate = new Map<string, T>();
  for (const log of logs) byDate.set(log.logDate, log);
  const today = dateKey(now);
  const result: { key: string; label: string; value: number | null }[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const key = shiftDateKey(today, -offset);
    const entry = byDate.get(key);
    const raw = entry ? entry[field] : null;
    result.push({
      key,
      label: key.slice(8),
      value: typeof raw === 'number' && Number.isFinite(raw) ? raw : null,
    });
  }
  return result;
}

function dayDiff(fromKey: string, toKey: string): number | null {
  const from = parseDateKey(fromKey);
  const to = parseDateKey(toKey);
  if (from == null || to == null) return null;
  return Math.round((to - from) / (24 * 60 * 60 * 1000));
}

/**
 * Média de um campo por dia após a injeção (dia 0 = dia da aplicação).
 * Cada registro do diário usa a aplicação mais recente até a data do registro.
 * Descritivo apenas; dias sem dados ficam com value 0 e count 0.
 */
export function averageByDayAfterInjection<T extends DailyLogLike>(
  logs: T[],
  field: DailyScaleField,
  doseTimes: number[],
  maxDays = 6
): { label: string; value: number; count: number }[] {
  const doseKeys = doseTimes
    .filter((time) => Number.isFinite(time))
    .map((time) => dateKey(time))
    .sort();
  const buckets = Array.from({ length: maxDays + 1 }, () => ({ sum: 0, count: 0 }));

  for (const log of logs) {
    const value = log[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
    let lastDoseKey: string | null = null;
    for (const key of doseKeys) {
      if (key <= log.logDate) lastDoseKey = key;
      else break;
    }
    if (!lastDoseKey) continue;
    const diff = dayDiff(lastDoseKey, log.logDate);
    if (diff == null || diff < 0 || diff > maxDays) continue;
    buckets[diff].sum += value;
    buckets[diff].count += 1;
  }

  return buckets.map((bucket, index) => ({
    label: `D${index}`,
    value: bucket.count > 0 ? Math.round((bucket.sum / bucket.count) * 100) / 100 : 0,
    count: bucket.count,
  }));
}
