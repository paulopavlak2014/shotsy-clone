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

/** Mantém o campo Proteína do Diário espelhando as refeições, salvo override manual. */
function syncDailyProtein(logDate: string) {
  const entries = db.select().from(foodEntries).where(eq(foodEntries.logDate, logDate)).all();
  const total = sumFoodEntries(entries).protein;
  const row = db.select().from(dailyLogs).where(eq(dailyLogs.logDate, logDate)).get();
  const now = Date.now();
  if (row) {
    if (row.proteinOverride) return;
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
}

function invalidateFood(queryClient: ReturnType<typeof useQueryClient>, logDate?: string) {
  queryClient.invalidateQueries({ queryKey: ['foodEntries'] });
  queryClient.invalidateQueries({ queryKey: ['dailyLogs'] });
  if (logDate) queryClient.invalidateQueries({ queryKey: ['dailyLogs', 'day', logDate] });
  queryClient.invalidateQueries({ queryKey: ['settings'] });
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
      syncDailyProtein(data.logDate);
    },
    onSuccess: (_, variables) => invalidateFood(queryClient, variables.logDate),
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
      if (logDate) syncDailyProtein(logDate);
      if (before && logDate && before.logDate !== logDate) syncDailyProtein(before.logDate);
      return before ?? null;
    },
    onSuccess: () => invalidateFood(queryClient),
  });
}

export function useDeleteFoodEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const before = db.select().from(foodEntries).where(eq(foodEntries.id, id)).get();
      db.delete(foodEntries).where(eq(foodEntries.id, id)).run();
      if (before) syncDailyProtein(before.logDate);
      return before ?? null;
    },
    onSuccess: () => invalidateFood(queryClient),
  });
}

export function useRestoreFoodEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (entry: typeof foodEntries.$inferInsert) => {
      db.insert(foodEntries).values(entry).run();
      if (entry.logDate) syncDailyProtein(entry.logDate);
    },
    onSuccess: () => invalidateFood(queryClient),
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
