/**
 * Composição corporal (bioimpedância) e relações neutras.
 * Valores informados pelo aparelho são mantidos separados dos "calculados"
 * (peso × % gordura) e nunca recebem classificação de risco.
 */

export interface CompositionEntryLike {
  id?: string;
  measuredAt: number;
  weight: number;
  height?: number | null;
  bodyFat?: number | null;
  muscleMass?: number | null;
  fatMassKg?: number | null;
  leanMassKg?: number | null;
  skeletalMuscleKg?: number | null;
  visceralFat?: number | null;
  bodyWaterPct?: number | null;
  boneMassKg?: number | null;
  bmrKcal?: number | null;
  device?: string | null;
  notes?: string | null;
}

export interface DerivedValue {
  value: number;
  /** true quando foi calculado a partir de peso × % gordura (não informado pelo aparelho). */
  computed: boolean;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Massa gorda: usa o valor informado ou calcula peso × % gordura. */
export function derivedFatMass(entry: CompositionEntryLike): DerivedValue | null {
  if (entry.fatMassKg != null && Number.isFinite(entry.fatMassKg) && entry.fatMassKg > 0) {
    return { value: round1(entry.fatMassKg), computed: false };
  }
  if (entry.weight > 0 && entry.bodyFat != null && Number.isFinite(entry.bodyFat) && entry.bodyFat > 0 && entry.bodyFat < 80) {
    return { value: round1((entry.weight * entry.bodyFat) / 100), computed: true };
  }
  return null;
}

/** Massa magra: usa o valor informado ou calcula peso − massa gorda. */
export function derivedLeanMass(entry: CompositionEntryLike): DerivedValue | null {
  if (entry.leanMassKg != null && Number.isFinite(entry.leanMassKg) && entry.leanMassKg > 0) {
    return { value: round1(entry.leanMassKg), computed: false };
  }
  const fat = derivedFatMass(entry);
  if (fat && entry.weight > fat.value) {
    return { value: round1(entry.weight - fat.value), computed: true };
  }
  return null;
}

/** Relação cintura/quadril — número neutro, sem classificação. */
export function waistHipRatio(waistCm: number | null | undefined, hipCm: number | null | undefined): number | null {
  if (!(Number(waistCm) > 0) || !(Number(hipCm) > 0)) return null;
  return Math.round(((waistCm as number) / (hipCm as number)) * 100) / 100;
}

/** Relação cintura/altura — número neutro, sem classificação. */
export function waistHeightRatio(waistCm: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!(Number(waistCm) > 0) || !(Number(heightCm) > 0)) return null;
  return Math.round(((waistCm as number) / (heightCm as number)) * 100) / 100;
}

/** Filtra registros pelo período em dias (0/null = tudo). */
export function filterByPeriod<T extends { measuredAt: number }>(
  entries: T[],
  days: number | null | undefined,
  now = Date.now()
): T[] {
  const sorted = [...entries].sort((a, b) => a.measuredAt - b.measuredAt);
  if (days == null || days <= 0) return sorted;
  const since = now - days * 24 * 60 * 60 * 1000;
  return sorted.filter((entry) => entry.measuredAt >= since);
}

/** Aparelhos/fontes já usados (texto livre, sem duplicar por caixa/espaços). */
export function devicesOf(entries: CompositionEntryLike[]): string[] {
  const seen = new Map<string, string>();
  for (const entry of entries) {
    const text = String(entry.device ?? '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (!seen.has(key)) seen.set(key, text);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function filterByDevice<T extends { device?: string | null }>(entries: T[], device: string | null | undefined): T[] {
  if (!device) return entries;
  const key = device.trim().toLowerCase();
  return entries.filter((entry) => String(entry.device ?? '').trim().toLowerCase() === key);
}

export interface CompositionChange {
  fatDelta: number | null;
  leanDelta: number | null;
  fatComputed: boolean;
  leanComputed: boolean;
  device: string;
  fromAt: number;
  toAt: number;
}

/**
 * "Do que mudou" entre duas datas: só é permitido quando os dois registros
 * têm o MESMO aparelho/fonte informado (comparar aparelhos diferentes não é
 * confiável). Usa massa gorda/magra informadas ou calculadas (sinalizadas).
 */
export function compositionChange(
  from: CompositionEntryLike | null | undefined,
  to: CompositionEntryLike | null | undefined
): CompositionChange | null {
  if (!from || !to) return null;
  const deviceA = String(from.device ?? '').trim();
  const deviceB = String(to.device ?? '').trim();
  if (!deviceA || !deviceB || deviceA.toLowerCase() !== deviceB.toLowerCase()) return null;
  if (to.measuredAt <= from.measuredAt) return null;

  const fatA = derivedFatMass(from);
  const fatB = derivedFatMass(to);
  const leanA = derivedLeanMass(from);
  const leanB = derivedLeanMass(to);
  return {
    fatDelta: fatA && fatB ? round1(fatB.value - fatA.value) : null,
    leanDelta: leanA && leanB ? round1(leanB.value - leanA.value) : null,
    fatComputed: !!(fatA?.computed || fatB?.computed),
    leanComputed: !!(leanA?.computed || leanB?.computed),
    device: deviceB,
    fromAt: from.measuredAt,
    toAt: to.measuredAt,
  };
}
