import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { bodyMeasurements, eq, desc } from '@/db/schema';
import { refreshAchievements } from '@/services/achievements';

export function useBodyMeasurements() {
  return useQuery({
    queryKey: ['bodyMeasurements'],
    queryFn: async () => db.select().from(bodyMeasurements).orderBy(desc(bodyMeasurements.measuredAt)).all(),
  });
}

export function useCreateBodyMeasurement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof bodyMeasurements.$inferInsert) =>
      db.insert(bodyMeasurements).values(data).run(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bodyMeasurements'] });
      void refreshAchievements(queryClient, { notify: true });
    },
  });
}

export function useUpdateBodyMeasurement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<typeof bodyMeasurements.$inferInsert> }) =>
      db.update(bodyMeasurements).set(data).where(eq(bodyMeasurements.id, id)).run(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bodyMeasurements'] });
      void refreshAchievements(queryClient, { notify: true });
    },
  });
}

export function useDeleteBodyMeasurement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => db.delete(bodyMeasurements).where(eq(bodyMeasurements.id, id)).run(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['bodyMeasurements'] }),
  });
}
