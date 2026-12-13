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
