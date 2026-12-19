import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { dailyLogs, eq, desc } from '@/db/schema';
import { refreshAchievements } from '@/services/achievements';

export interface DailyLogInput {
  logDate: string;
  appetite: number | null;
  foodNoise: number | null;
  energy: number | null;
  mood: number | null;
  waterMl: number | null;
  proteinG: number | null;
  calories?: number | null;
  /** true = usuário editou a proteína manualmente no Diário (não sobrescrever com refeições). */
  proteinOverride?: boolean;
  notes: string | null;
}

/** Histórico do diário, do mais recente para o mais antigo. */
export function useDailyLogs(limit = 365) {
  return useQuery({
    queryKey: ['dailyLogs', limit],
    queryFn: async () => {
      return db
        .select()
        .from(dailyLogs)
        .orderBy(desc(dailyLogs.logDate))
        .limit(limit)
        .all();
    },
  });
}

/** Registro de um dia específico (YYYY-MM-DD). */
export function useDailyLog(dateKey: string) {
  return useQuery({
    queryKey: ['dailyLogs', 'day', dateKey],
    queryFn: async () => {
      return (
        db.select().from(dailyLogs).where(eq(dailyLogs.logDate, dateKey)).get() ?? null
      );
    },
    enabled: !!dateKey,
  });
}

/** Cria ou atualiza o registro do dia (a data é única). */
export function useSaveDailyLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: DailyLogInput) => {
      const now = Date.now();
      return db
        .insert(dailyLogs)
        .values({
          id: `daily_${input.logDate}`,
          createdAt: now,
          updatedAt: now,
          ...input,
        })
        .onConflictDoUpdate({
          target: dailyLogs.logDate,
          set: {
            appetite: input.appetite,
            foodNoise: input.foodNoise,
            energy: input.energy,
            mood: input.mood,
            waterMl: input.waterMl,
            proteinG: input.proteinG,
            calories: input.calories ?? null,
            proteinOverride: input.proteinOverride ?? false,
            notes: input.notes,
            updatedAt: now,
          },
        })
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dailyLogs'] });
      void refreshAchievements(queryClient, { notify: true });
    },
  });
}

export function useDeleteDailyLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return db.delete(dailyLogs).where(eq(dailyLogs.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dailyLogs'] });
    },
  });
}
