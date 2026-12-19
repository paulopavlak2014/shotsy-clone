import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { weightEntries, eq, desc, asc } from '@/db/schema';
import { refreshAchievements } from '@/services/achievements';

export function useWeightEntries() {
  return useQuery({
    queryKey: ['weightEntries'],
    queryFn: async () => {
      return db.select().from(weightEntries).orderBy(desc(weightEntries.measuredAt)).all();
    },
  });
}

export function useLatestWeight() {
  return useQuery({
    queryKey: ['weightEntries', 'latest'],
    queryFn: async () => {
      return db.select().from(weightEntries).orderBy(desc(weightEntries.measuredAt)).limit(1).get() || null;
    },
  });
}

export function useWeightStats() {
  return useQuery({
    queryKey: ['weightEntries', 'stats'],
    queryFn: async () => {
      const entries = db.select().from(weightEntries).orderBy(asc(weightEntries.measuredAt)).all();
      if (entries.length === 0) return { 
        current: null, start: null, totalLost: 0, totalLostPercent: 0, bmi: null, trend: [] 
      };
      
      const latest = entries[entries.length - 1];
      const first = entries[0];
      const totalLost = first.weight - latest.weight;
      const totalLostPercent = first.weight > 0 ? (totalLost / first.weight) * 100 : 0;
      
      // Últimos 30 dias para tendência
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const recent = entries.filter(e => e.measuredAt >= thirtyDaysAgo);
      
      const trend = recent.map(e => ({
        date: e.measuredAt,
        weight: e.weight,
        bmi: e.bmi,
      }));
      
      return {
        current: latest.weight,
        start: first.weight,
        totalLost: Math.round(totalLost * 10) / 10,
        totalLostPercent: Math.round(totalLostPercent * 10) / 10,
        bmi: latest.bmi,
        trend,
        entriesCount: entries.length,
      };
    },
  });
}

export function useCreateWeightEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof weightEntries.$inferInsert) => {
      // Auto-calculate BMI if height provided
      const entry = { ...data };
      if (entry.height && entry.weight) {
        entry.bmi = Math.round((entry.weight / Math.pow(entry.height / 100, 2)) * 10) / 10;
      }
      return db.insert(weightEntries).values(entry).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['weightEntries'] });
      queryClient.invalidateQueries({ queryKey: ['weightEntries', 'latest'] });
      queryClient.invalidateQueries({ queryKey: ['weightEntries', 'stats'] });
      void refreshAchievements(queryClient, { notify: true });
    },
  });
}

export function useUpdateWeightEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: Partial<typeof weightEntries.$inferInsert>;
    }) => {
      const entry = { ...data };
      if (entry.height && entry.weight) {
        entry.bmi = Math.round((entry.weight / Math.pow(entry.height / 100, 2)) * 10) / 10;
      }
      return db.update(weightEntries).set(entry).where(eq(weightEntries.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['weightEntries'] });
      void refreshAchievements(queryClient, { notify: true });
    },
  });
}

export function useDeleteWeightEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return db.delete(weightEntries).where(eq(weightEntries.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['weightEntries'] });
    },
  });
}