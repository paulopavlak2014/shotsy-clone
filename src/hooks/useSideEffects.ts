import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { sideEffects, eq, and, desc, sql } from '@/db/schema';

const COMMON_SIDE_EFFECTS = [
  'Náusea', 'Vômito', 'Diarreia', 'Constipação', 'Dor abdominal',
  'Dor de cabeça', 'Tontura', 'Fadiga', 'Sonolência',
  'Reação no local da injeção', 'Coceira', 'Vermelhidão', 'Inchaço',
  'Hipoglicemia', 'Perda de apetite', 'Azazia', 'Gases',
  'Boca seca', 'Alteração do paladar', 'Insônia', 'Ansiedade',
];

export function useSideEffects(userMedicationId?: string, injectionId?: string) {
  return useQuery({
    queryKey: ['sideEffects', userMedicationId, injectionId],
    queryFn: async () => {
      const condition = injectionId
        ? eq(sideEffects.injectionId, injectionId)
        : userMedicationId
        ? eq(sideEffects.userMedicationId, userMedicationId)
        : sql`1=1`;
      return db.select().from(sideEffects)
        .where(condition)
        .orderBy(desc(sideEffects.startedAt))
        .all();
    },
    enabled: !!userMedicationId || !!injectionId,
  });
}

export function useActiveSideEffects(userMedicationId?: string) {
  return useQuery({
    queryKey: ['sideEffects', 'active', userMedicationId],
    queryFn: async () => {
      if (!userMedicationId) return [];
      const now = Date.now();
      return db.select().from(sideEffects)
        .where(and(
          eq(sideEffects.userMedicationId, userMedicationId),
          // Parênteses obrigatórios: sem eles o OR escapava do filtro e
          // efeitos de OUTROS tratamentos apareciam como ativos.
          sql`(${sideEffects.endedAt} IS NULL OR ${sideEffects.endedAt} > ${now})`
        ))
        .orderBy(desc(sideEffects.startedAt))
        .all();
    },
    enabled: !!userMedicationId,
  });
}

export function useSideEffectStats(userMedicationId?: string) {
  return useQuery({
    queryKey: ['sideEffects', 'stats', userMedicationId],
    queryFn: async () => {
      if (!userMedicationId) return { total: 0, bySeverity: {}, mostCommon: [] };
      
      const all = db.select().from(sideEffects).where(eq(sideEffects.userMedicationId, userMedicationId)).all();
      
      const bySeverity = { mild: 0, moderate: 0, severe: 0 };
      const countByName: Record<string, number> = {};
      
      all.forEach(se => {
        bySeverity[se.severity as keyof typeof bySeverity]++;
        countByName[se.name] = (countByName[se.name] || 0) + 1;
      });
      
      const mostCommon = Object.entries(countByName)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => ({ name, count }));
      
      return { total: all.length, bySeverity, mostCommon };
    },
    enabled: !!userMedicationId,
  });
}

export function useCreateSideEffect() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof sideEffects.$inferInsert) => {
      return db.insert(sideEffects).values(data).run();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['sideEffects', variables.userMedicationId] });
      queryClient.invalidateQueries({ queryKey: ['sideEffects', 'active', variables.userMedicationId] });
      queryClient.invalidateQueries({ queryKey: ['sideEffects', 'stats', variables.userMedicationId] });
    },
  });
}

export function useUpdateSideEffect() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<typeof sideEffects.$inferInsert> }) => {
      return db.update(sideEffects).set(data).where(eq(sideEffects.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sideEffects'] });
    },
  });
}

export function useDeleteSideEffect() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return db.delete(sideEffects).where(eq(sideEffects.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sideEffects'] });
      queryClient.invalidateQueries({ queryKey: ['injections'] });
    },
  });
}

export function useResolveSideEffect() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const endedAt = Date.now();
      const se = db.select().from(sideEffects).where(eq(sideEffects.id, id)).get();
      const durationHours = se ? Math.round((endedAt - se.startedAt) / 3600000) : 0;
      
      return db.update(sideEffects)
        .set({ endedAt, durationHours })
        .where(eq(sideEffects.id, id))
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sideEffects'] });
    },
  });
}

export function useCommonSideEffects() {
  return { data: COMMON_SIDE_EFFECTS };
}

/** Todos os efeitos, de todos os tratamentos (usado no backup). */
export function useAllSideEffects() {
  return useQuery({
    queryKey: ['sideEffects', 'all'],
    queryFn: async () => {
      return db.select().from(sideEffects).orderBy(desc(sideEffects.startedAt)).all();
    },
  });
}