import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import {
  customFoods,
  dailyLogs,
  eq,
  foodEntries,
  foodFavorites,
  foodPortions,
  savedMeals,
} from '@/db/schema';
import { sumFoodEntries } from '@/utils/food';

type FoodEntryRow = typeof foodEntries.$inferSelect;
type DailyLogRow = typeof dailyLogs.$inferSelect;

/**
 * Mantém o campo Proteína do Diário espelhando as refeições, salvo override
 * manual. Devolve o registro do dia atualizado (para atualizar o cache sem
 * precisar refazer todas as consultas de histórico).
 */
function syncDailyProtein(logDate: string): DailyLogRow | null {
  const entries = db.select().from(foodEntries).where(eq(foodEntries.logDate, logDate)).all();
  const total = sumFoodEntries(entries).protein;
  const row = db.select().from(dailyLogs).where(eq(dailyLogs.logDate, logDate)).get();
  const now = Date.now();
  if (row) {
    if (row.proteinOverride) return row;
    db.update(dailyLogs).set({ proteinG: total, updatedAt: now }).where(eq(dailyLogs.logDate, logDate)).run();
  } else {
    db.insert(dailyLogs)
      .values({
        id: `daily_${logDate}`,
        logDate,
        proteinG: total,
        proteinOverride: false,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
  return db.select().from(dailyLogs).where(eq(dailyLogs.logDate, logDate)).get() ?? null;
}

/** Atualiza no cache todas as listas de Diário e o registro do dia afetado. */
function updateDailyLogCaches(queryClient: ReturnType<typeof useQueryClient>, row: DailyLogRow | null) {
  if (!row) return;
  queryClient.setQueryData(['dailyLogs', 'day', row.logDate], row);
  const queries = queryClient.getQueryCache().findAll({ queryKey: ['dailyLogs'] });
  for (const query of queries) {
    const key = query.queryKey;
    const limit = key[1];
    if (typeof limit !== 'number') continue;
    queryClient.setQueryData<DailyLogRow[]>(key, (old) => {
      if (!Array.isArray(old)) return old;
      const others = old.filter((item) => item.logDate !== row.logDate);
      return [row, ...others]
        .sort((a, b) => String(b.logDate).localeCompare(String(a.logDate)))
        .slice(0, limit);
    });
  }
}

/** Insere/atualiza uma refeição no cache das listas de foodEntries. */
function upsertFoodEntryCache(queryClient: ReturnType<typeof useQueryClient>, entry: FoodEntryRow) {
  const queries = queryClient.getQueryCache().findAll({ queryKey: ['foodEntries'] });
  for (const query of queries) {
    const key = query.queryKey;
    const limit = typeof key[1] === 'number' ? (key[1] as number) : null;
    queryClient.setQueryData<FoodEntryRow[]>(key, (old) => {
      if (!Array.isArray(old)) return old;
      const others = old.filter((item) => item.id !== entry.id);
      const merged = [...others, entry].sort(
        (a, b) =>
          String(a.logDate).localeCompare(String(b.logDate)) ||
          Number(a.createdAt ?? 0) - Number(b.createdAt ?? 0)
      );
      return limit ? merged.slice(-limit) : merged;
    });
  }
}

/** Remove uma refeição do cache das listas de foodEntries. */
function removeFoodEntryCache(queryClient: ReturnType<typeof useQueryClient>, id: string) {
  const queries = queryClient.getQueryCache().findAll({ queryKey: ['foodEntries'] });
  for (const query of queries) {
    queryClient.setQueryData<FoodEntryRow[]>(query.queryKey, (old) =>
      Array.isArray(old) ? old.filter((item) => item.id !== id) : old
    );
  }
}

export function useFoodEntries(limit = 1500) {
  return useQuery({
    queryKey: ['foodEntries', limit],
    queryFn: async () => db.select().from(foodEntries).orderBy(foodEntries.logDate, foodEntries.createdAt).limit(limit).all(),
  });
}

export function useCustomFoods() {
  return useQuery({
    queryKey: ['customFoods'],
    queryFn: async () => db.select().from(customFoods).all(),
  });
}

export function useSavedMeals() {
  return useQuery({
    queryKey: ['savedMeals'],
    queryFn: async () => db.select().from(savedMeals).all(),
  });
}

export function useFoodFavorites() {
  return useQuery({
    queryKey: ['foodFavorites'],
    queryFn: async () => db.select().from(foodFavorites).all(),
  });
}

export function useFoodPortions() {
  return useQuery({
    queryKey: ['foodPortions'],
    queryFn: async () => db.select().from(foodPortions).all(),
  });
}

export function useAddFoodEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof foodEntries.$inferInsert) => {
      db.insert(foodEntries).values(data).run();
      const updatedLog = syncDailyProtein(data.logDate);
      const inserted =
        data.id != null
          ? db.select().from(foodEntries).where(eq(foodEntries.id, data.id)).get() ?? null
          : null;
      if (inserted) upsertFoodEntryCache(queryClient, inserted);
      updateDailyLogCaches(queryClient, updatedLog);
    },
  });
}

export function useUpdateFoodEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<typeof foodEntries.$inferInsert> }) => {
      const before = db.select().from(foodEntries).where(eq(foodEntries.id, id)).get();
      const logDate = data.logDate ?? before?.logDate;
      db.update(foodEntries)
        .set({ ...data, updatedAt: Date.now() })
        .where(eq(foodEntries.id, id))
        .run();
      const updated = db.select().from(foodEntries).where(eq(foodEntries.id, id)).get() ?? null;
      if (updated) upsertFoodEntryCache(queryClient, updated);
      if (logDate) updateDailyLogCaches(queryClient, syncDailyProtein(logDate));
      if (before && logDate && before.logDate !== logDate) {
        updateDailyLogCaches(queryClient, syncDailyProtein(before.logDate));
      }
      return before ?? null;
    },
  });
}

export function useDeleteFoodEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const before = db.select().from(foodEntries).where(eq(foodEntries.id, id)).get();
      db.delete(foodEntries).where(eq(foodEntries.id, id)).run();
      removeFoodEntryCache(queryClient, id);
      if (before) updateDailyLogCaches(queryClient, syncDailyProtein(before.logDate));
      return before ?? null;
    },
  });
}

export function useRestoreFoodEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entry: typeof foodEntries.$inferInsert) => {
      db.insert(foodEntries).values(entry).run();
      const inserted =
        entry.id != null
          ? db.select().from(foodEntries).where(eq(foodEntries.id, entry.id)).get() ?? null
          : null;
      if (inserted) upsertFoodEntryCache(queryClient, inserted);
      if (entry.logDate) updateDailyLogCaches(queryClient, syncDailyProtein(entry.logDate));
    },
  });
}

export function useSaveCustomFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof customFoods.$inferInsert) => {
      db.insert(customFoods).values(data).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['customFoods'] }),
  });
}

export function useDeleteCustomFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      db.delete(customFoods).where(eq(customFoods.id, id)).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['customFoods'] }),
  });
}

export function useToggleFoodFavorite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ foodId, favorite }: { foodId: string; favorite: boolean }) => {
      if (favorite) {
        db.delete(foodFavorites).where(eq(foodFavorites.foodId, foodId)).run();
      } else {
        db.insert(foodFavorites).values({ foodId, createdAt: Date.now() }).onConflictDoNothing().run();
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['foodFavorites'] }),
  });
}

export function useSaveSavedMeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof savedMeals.$inferInsert) => {
      db.insert(savedMeals).values(data).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['savedMeals'] }),
  });
}

export function useDeleteSavedMeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      db.delete(savedMeals).where(eq(savedMeals.id, id)).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['savedMeals'] }),
  });
}

export function useSaveFoodPortion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof foodPortions.$inferInsert) => {
      db.insert(foodPortions).values(data).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['foodPortions'] }),
  });
}

export function useDeleteFoodPortion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      db.delete(foodPortions).where(eq(foodPortions.id, id)).run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['foodPortions'] }),
  });
}
