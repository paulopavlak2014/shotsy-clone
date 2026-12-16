/**
 * Regras puras de peso: referência inicial, variação desde o registro anterior,
 * filtro por período e média móvel.
 */

export const WEIGHT_REFERENCE_TOLERANCE_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

export interface WeightEntryLike {
  id?: string;
  measuredAt: number;
  weight: number;
}

function validEntries<T extends WeightEntryLike>(entries: T[]): T[] {
  return entries
    .filter((entry) => Number.isFinite(entry.measuredAt) && Number.isFinite(entry.weight) && entry.weight > 0)
    .sort((a, b) => a.measuredAt - b.measuredAt);
}

/**
 * Escolhe o peso de referência ("peso inicial"):
 * 1. o registro escolhido manualmente (se existir);
 * 2. o registro mais próximo da data de início do tratamento, desde que
 *    esteja dentro de ±14 dias;
 * 3. caso contrário, o primeiro registro cronológico.
 */
export function pickReferenceWeight<T extends WeightEntryLike>(
  entries: T[],
  startDate?: number | null,
  manualId?: string | null
): T | null {
  const sorted = validEntries(entries);
  if (sorted.length === 0) return null;

  if (manualId) {
    const manual = sorted.find((entry) => entry.id === manualId);
    if (manual) return manual;
  }

  if (startDate != null && Number.isFinite(startDate)) {
    let nearest = sorted[0];
    let bestDiff = Math.abs(sorted[0].measuredAt - startDate);
    for (const entry of sorted) {
      const diff = Math.abs(entry.measuredAt - startDate);
      if (diff < bestDiff) {
        bestDiff = diff;
        nearest = entry;
      }
    }
    if (bestDiff <= WEIGHT_REFERENCE_TOLERANCE_DAYS * DAY) return nearest;
  }

  return sorted[0];
}

/**
 * Variação entre o registro mais recente e o imediatamente anterior.
 * `delta` negativo = perda de peso.
 */
export function previousWeightChange<T extends WeightEntryLike>(
  entries: T[]
): { latest: T; previous: T; delta: number; days: number } | null {
  const sorted = validEntries(entries);
  if (sorted.length < 2) return null;
  const latest = sorted[sorted.length - 1];
  const previous = sorted[sorted.length - 2];
  const delta = Math.round((latest.weight - previous.weight) * 10) / 10;
  const days = Math.max(0, Math.round((latest.measuredAt - previous.measuredAt) / DAY));
  return { latest, previous, delta, days };
}

/** Filtra registros pelo período em dias. `days = 0/null` significa tudo. */
export function filterWeightsByPeriod<T extends WeightEntryLike>(
  entries: T[],
  days: number | null | undefined,
  now = Date.now()
): T[] {
  const sorted = validEntries(entries);
  if (days == null || days <= 0) return sorted;
  const since = now - days * DAY;
  return sorted.filter((entry) => entry.measuredAt >= since);
}

/**
 * Média móvel simples (janela em número de registros). Mantém o mesmo
 * comprimento da série; os primeiros pontos usam a média parcial disponível.
 */
export function movingAverage(values: number[], window = 3): number[] {
  if (window < 1) return values.slice();
  return values.map((_, index) => {
    const start = Math.max(0, index - window + 1);
    const slice = values.slice(start, index + 1);
    const sum = slice.reduce((acc, value) => acc + value, 0);
    return Math.round((sum / slice.length) * 100) / 100;
  });
}
