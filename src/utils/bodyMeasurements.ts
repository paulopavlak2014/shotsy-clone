/**
 * Medidas corporais opcionais (em cm). Funções puras para validação e séries.
 */

export type BodyField = 'waist' | 'hip' | 'chest' | 'arm' | 'thigh';

export const BODY_FIELDS: { key: BodyField; label: string; color: string }[] = [
  { key: 'waist', label: 'Cintura', color: '#0284c7' },
  { key: 'hip', label: 'Quadril', color: '#a855f7' },
  { key: 'chest', label: 'Tórax', color: '#14b8a6' },
  { key: 'arm', label: 'Braço', color: '#f97316' },
  { key: 'thigh', label: 'Coxa', color: '#ec4899' },
];

export interface BodyMeasurementLike {
  id?: string;
  measuredAt: number;
  waist?: number | null;
  hip?: number | null;
  chest?: number | null;
  arm?: number | null;
  thigh?: number | null;
}

export const MIN_BODY_CM = 10;
export const MAX_BODY_CM = 300;

/** Valida um valor em cm (vazio é permitido = null). */
export function parseBodyCm(input: string | null | undefined): { value: number | null; error: string | null } {
  const text = String(input ?? '').replace(',', '.').trim();
  if (!text) return { value: null, error: null };
  const value = Number(text);
  if (!Number.isFinite(value) || value < MIN_BODY_CM || value > MAX_BODY_CM) {
    return { value: null, error: `Informe um valor entre ${MIN_BODY_CM} e ${MAX_BODY_CM} cm.` };
  }
  return { value: Math.round(value * 10) / 10, error: null };
}

/** Medição mais recente (ou null). */
export function latestMeasurement<T extends BodyMeasurementLike>(entries: T[]): T | null {
  const valid = entries.filter((entry) => Number.isFinite(entry.measuredAt));
  if (valid.length === 0) return null;
  return valid.reduce((latest, entry) => (entry.measuredAt > latest.measuredAt ? entry : latest));
}

/** Série cronológica de um campo (ignora registros sem o campo). */
export function seriesForField<T extends BodyMeasurementLike>(
  entries: T[],
  field: BodyField
): { at: number; value: number }[] {
  return entries
    .filter((entry) => {
      const value = entry[field];
      return Number.isFinite(entry.measuredAt) && typeof value === 'number' && Number.isFinite(value) && value > 0;
    })
    .sort((a, b) => a.measuredAt - b.measuredAt)
    .map((entry) => ({ at: entry.measuredAt, value: entry[field] as number }));
}

/** Diferença entre a última e a primeira medição de um campo. */
export function fieldDelta<T extends BodyMeasurementLike>(entries: T[], field: BodyField): number | null {
  const series = seriesForField(entries, field);
  if (series.length < 2) return null;
  const delta = series[series.length - 1].value - series[0].value;
  return Math.round(delta * 10) / 10;
}
