import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { vitalSigns, desc, eq } from '@/db/schema';

/** Histórico de sinais vitais, do mais recente para o mais antigo. */
export function useVitalSigns(limit = 200) {
  return useQuery({
    queryKey: ['vitalSigns', limit],
    queryFn: async () =>
      db.select().from(vitalSigns).orderBy(desc(vitalSigns.measuredAt)).limit(limit).all(),
  });
}

/** Última pressão e última glicemia registradas (independentes). */
export function useLatestVitalSigns() {
  return useQuery({
    queryKey: ['vitalSigns', 'latest'],
    queryFn: async () => {
      const pressure =
        db
          .select()
          .from(vitalSigns)
          .where(eq(vitalSigns.kind, 'pressure'))
          .orderBy(desc(vitalSigns.measuredAt))
          .limit(1)
          .get() ?? null;
      const glucose =
        db
          .select()
          .from(vitalSigns)
          .where(eq(vitalSigns.kind, 'glucose'))
          .orderBy(desc(vitalSigns.measuredAt))
          .limit(1)
          .get() ?? null;
      return { pressure, glucose };
    },
  });
}

export function useCreateVitalSign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof vitalSigns.$inferInsert) =>
      db.insert(vitalSigns).values(data).run(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vitalSigns'] });
    },
  });
}

export function useDeleteVitalSign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => db.delete(vitalSigns).where(eq(vitalSigns.id, id)).run(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vitalSigns'] });
    },
  });
}

export function useUpdateVitalSign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<typeof vitalSigns.$inferInsert> }) =>
      db.update(vitalSigns).set(data).where(eq(vitalSigns.id, id)).run(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vitalSigns'] });
    },
  });
}
