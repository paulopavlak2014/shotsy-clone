/**
 * Alimentação: cálculo por porção, totais por refeição/dia, busca normalizada
 * e séries semanais. Funções puras — sem diagnóstico ou metas clínicas.
 */

export type MealId = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'other';

export const MEALS: { id: MealId; label: string }[] = [
  { id: 'breakfast', label: 'Café da manhã' },
  { id: 'lunch', label: 'Almoço' },
  { id: 'snack', label: 'Lanche' },
  { id: 'dinner', label: 'Jantar' },
  { id: 'other', label: 'Outros' },
];

export interface FoodItem {
  id: string;
  name: string;
  category?: string;
  /** Valores por 100 g. */
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface FoodEntryLike {
  id?: string;
  logDate: string;
  meal: MealId | string;
  foodId?: string | null;
  foodName: string;
  portionLabel?: string | null;
  grams?: number | null;
  kcal: number;
  protein: number;
  carbs?: number | null;
  fat?: number | null;
  fiber?: number | null;
  source?: string | null;
  createdAt?: number | null;
}

export interface NutritionTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Normaliza para busca: minúsculas, sem acentos, espaços colapsados. */
export function normalizeFoodText(text: string | null | undefined): string {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Nutrientes de uma quantidade em gramas, a partir dos valores por 100 g. */
export function nutritionForGrams(food: Pick<FoodItem, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber'>, grams: number): NutritionTotals {
  const factor = Number.isFinite(grams) && grams > 0 ? grams / 100 : 0;
  return {
    kcal: round1(food.kcal * factor),
    protein: round1(food.protein * factor),
    carbs: round1(food.carbs * factor),
    fat: round1(food.fat * factor),
    fiber: round1(food.fiber * factor),
  };
}

/** Converte valores informados por porção para a base de 100 g. */
export function per100FromPortion(values: NutritionTotals, portionGrams: number): NutritionTotals | null {
  if (!Number.isFinite(portionGrams) || portionGrams <= 0) return null;
  const factor = 100 / portionGrams;
  return {
    kcal: round1(values.kcal * factor),
    protein: round1(values.protein * factor),
    carbs: round1(values.carbs * factor),
    fat: round1(values.fat * factor),
    fiber: round1(values.fiber * factor),
  };
}

/**
 * Busca rápida: itens favoritos/recentes primeiro (quando passados), depois
 * correspondência exata/prefixo no nome, depois contém; desempate alfabético.
 */
export function searchFoods(
  foods: FoodItem[],
  query: string,
  options: { limit?: number; pinnedFirst?: string[] } = {}
): FoodItem[] {
  const limit = options.limit ?? 40;
  const q = normalizeFoodText(query);
  const pinned = options.pinnedFirst ?? [];
  const rank = (food: FoodItem) => {
    const pin = pinned.indexOf(food.id);
    if (pin >= 0) return -1000 + pin;
    if (!q) return 0;
    const name = normalizeFoodText(food.name);
    if (name === q) return -100;
    if (name.startsWith(q)) return -50;
    const wordStart = name.split(' ').some((word) => word.startsWith(q));
    if (wordStart) return -25;
    if (name.includes(q)) return 0;
    return Number.POSITIVE_INFINITY;
  };

  const scored = foods
    .map((food) => ({ food, score: rank(food) }))
    .filter((item) => Number.isFinite(item.score));

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.food.name.localeCompare(b.food.name, 'pt-BR');
  });
  return scored.slice(0, limit).map((item) => item.food);
}

/** Soma nutrientes de uma lista de entradas. */
export function sumFoodEntries(
  entries: { kcal?: number | null; protein?: number | null; carbs?: number | null; fat?: number | null; fiber?: number | null }[]
): NutritionTotals {
  const totals = entries.reduce<NutritionTotals>(
    (acc, entry) => ({
      kcal: acc.kcal + (Number(entry.kcal) || 0),
      protein: acc.protein + (Number(entry.protein) || 0),
      carbs: acc.carbs + (Number(entry.carbs) || 0),
      fat: acc.fat + (Number(entry.fat) || 0),
      fiber: acc.fiber + (Number(entry.fiber) || 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );
  return {
    kcal: round1(totals.kcal),
    protein: round1(totals.protein),
    carbs: round1(totals.carbs),
    fat: round1(totals.fat),
    fiber: round1(totals.fiber),
  };
}

/** Agrupa totais por refeição. */
export function totalsByMeal(
  entries: { meal: MealId | string; kcal?: number | null; protein?: number | null; carbs?: number | null; fat?: number | null; fiber?: number | null }[]
): Record<MealId, NutritionTotals> {
  const result = {} as Record<MealId, NutritionTotals>;
  for (const meal of MEALS) {
    result[meal.id] = sumFoodEntries(entries.filter((entry) => entry.meal === meal.id));
  }
  return result;
}

/**
 * Regra de sincronia do Diário:
 * - sem override: o campo Proteína do Diário recebe o total das refeições;
 * - com override: preserva o valor manual (null = automático).
 */
export function resolveDailyProtein(entriesTotal: number, override = false): number {
  return Math.round((Number.isFinite(entriesTotal) ? entriesTotal : 0) * 10) / 10;
}

/** Série dos últimos 7 dias de proteína do diário (ou null quando não registrado). */
export function proteinWeekSeries(
  logs: { logDate: string; proteinG?: number | null }[],
  days = 7,
  now = Date.now()
): { key: string; label: string; value: number | null }[] {
  const byDate = new Map(logs.map((log) => [log.logDate, log]));
  const count = Math.max(1, Math.min(31, days));
  const today = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  const out: { key: string; label: string; value: number | null }[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset, 12);
    const key = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const raw = byDate.get(key)?.proteinG;
    out.push({ key, label: key.slice(8), value: typeof raw === 'number' && Number.isFinite(raw) ? raw : null });
  }
  return out;
}

/** Média simples ignorando dias sem valor. */
export function averageNonNull(values: (number | null | undefined)[]): number | null {
  const valid = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (valid.length === 0) return null;
  return round1(valid.reduce((sum, value) => sum + value, 0) / valid.length);
}

/**
 * Média de proteína por dia após a injeção (D0 = dia da aplicação). Descritivo.
 */
export function proteinByDayAfterInjection(
  logs: { logDate: string; proteinG?: number | null }[],
  doseTimes: number[],
  maxDays = 6
): { label: string; value: number; count: number }[] {
  const doses = doseTimes
    .filter((time) => Number.isFinite(time))
    .map((time) => {
      const date = new Date(time);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    })
    .sort();
  const buckets = Array.from({ length: maxDays + 1 }, () => ({ sum: 0, count: 0 }));
  for (const log of logs) {
    if (typeof log.proteinG !== 'number' || !Number.isFinite(log.proteinG)) continue;
    let lastDose: string | null = null;
    for (const key of doses) {
      if (key <= log.logDate) lastDose = key;
      else break;
    }
    if (!lastDose) continue;
    const a = new Date(`${lastDose}T12:00:00`).getTime();
    const b = new Date(`${log.logDate}T12:00:00`).getTime();
    const diff = Math.round((b - a) / (24 * 60 * 60 * 1000));
    if (diff < 0 || diff > maxDays) continue;
    buckets[diff].sum += log.proteinG;
    buckets[diff].count += 1;
  }
  return buckets.map((bucket, index) => ({
    label: `D${index}`,
    value: bucket.count > 0 ? round1(bucket.sum / bucket.count) : 0,
    count: bucket.count,
  }));
}
