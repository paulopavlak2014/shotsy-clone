import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { injections, eq, and, desc, asc, sql } from '@/db/schema';
import { formatDate } from '@/utils/format';

export function useInjections(userMedicationId?: string) {
  return useQuery({
    queryKey: ['injections', userMedicationId],
    queryFn: async () => {
      let query = db.select().from(injections);
      if (userMedicationId) {
        query = query.where(eq(injections.userMedicationId, userMedicationId));
      }
      return query.orderBy(desc(injections.scheduledAt)).all();
    },
    enabled: !!userMedicationId,
  });
}

export function useUpcomingInjections(userMedicationId?: string, limit = 5) {
  return useQuery({
    queryKey: ['injections', 'upcoming', userMedicationId],
    queryFn: async () => {
      const now = Date.now();
      let query = db.select().from(injections)
        .where(and(
          eq(injections.status, 'pending'),
          userMedicationId ? eq(injections.userMedicationId, userMedicationId) : sql`1=1`
        ))
        .orderBy(asc(injections.scheduledAt))
        .limit(limit);
      return query.all();
    },
    enabled: !!userMedicationId,
  });
}

export function useNextInjection(userMedicationId?: string) {
  return useQuery({
    queryKey: ['injections', 'next', userMedicationId],
    queryFn: async () => {
      const now = Date.now();
      const result = db.select().from(injections)
        .where(and(
          eq(injections.status, 'pending'),
          userMedicationId ? eq(injections.userMedicationId, userMedicationId) : sql`1=1`
        ))
        .orderBy(asc(injections.scheduledAt))
        .limit(1)
        .get();
      return result || null;
    },
    enabled: !!userMedicationId,
  });
}

export function useInjectionStats(userMedicationId?: string) {
  return useQuery({
    queryKey: ['injections', 'stats', userMedicationId],
    queryFn: async () => {
      if (!userMedicationId) return { total: 0, administered: 0, missed: 0, skipped: 0, pending: 0, adherence: 0 };
      
      const all = db.select().from(injections).where(eq(injections.userMedicationId, userMedicationId)).all();
      const administered = all.filter(i => i.status === 'administered').length;
      const missed = all.filter(i => i.status === 'missed').length;
      const skipped = all.filter(i => i.status === 'skipped').length;
      const pending = all.filter(i => i.status === 'pending').length;
      const total = administered + missed + skipped;
      const adherence = total > 0 ? (administered / total) * 100 : 0;
      
      return { total, administered, missed, skipped, pending, adherence: Math.round(adherence) };
    },
    enabled: !!userMedicationId,
  });
}

export function useCreateInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof injections.$inferInsert) => {
      return db.insert(injections).values(data).run();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['injections', variables.userMedicationId] });
      queryClient.invalidateQueries({ queryKey: ['injections', 'upcoming', variables.userMedicationId] });
      queryClient.invalidateQueries({ queryKey: ['injections', 'next', variables.userMedicationId] });
      queryClient.invalidateQueries({ queryKey: ['injections', 'stats', variables.userMedicationId] });
    },
  });
}

export function useUpdateInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<typeof injections.$inferInsert> }) => {
      return db.update(injections).set({ ...data, updatedAt: Date.now() }).where(eq(injections.id, id)).run();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['injections'] });
    },
  });
}

export function useAdministerInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, administeredAt, site, notes, sideEffects }: { 
      id: string; 
      administeredAt: number; 
      site?: string; 
      notes?: string; 
      sideEffects?: string[] 
    }) => {
      return db.update(injections)
        .set({ 
          status: 'administered', 
          administeredAt, 
          site, 
          notes, 
          sideEffects: JSON.stringify(sideEffects || []),
          updatedAt: Date.now() 
        })
        .where(eq(injections.id, id))
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['injections'] });
    },
  });
}

export function useSkipInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return db.update(injections)
        .set({ status: 'skipped', updatedAt: Date.now() })
        .where(eq(injections.id, id))
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['injections'] });
    },
  });
}

export function useGenerateInjectionSchedule() {
  return useMutation({
    mutationFn: async ({ 
      userMedicationId, 
      startDate, 
      endDate, 
      frequency, 
      injectionDay, 
      injectionTime 
    }: { 
      userMedicationId: string; 
      startDate: number; 
      endDate?: number; 
      frequency: string; 
      injectionDay?: number; 
      injectionTime?: string;
    }) => {
      const schedule = [];
      const [hour, minute] = (injectionTime || '09:00').split(':').map(Number);
      let current = new Date(startDate);
      current.setHours(hour, minute, 0, 0);
      
      const end = endDate ? new Date(endDate) : new Date(startDate + 365 * 24 * 60 * 60 * 1000);
      
      while (current <= end) {
        if (frequency === 'weekly') {
          if (injectionDay !== undefined && current.getDay() !== injectionDay) {
            current.setDate(current.getDate() + 1);
            continue;
          }
          schedule.push({
            userMedicationId,
            scheduledAt: current.getTime(),
            dose: 0, // será preenchido depois
            doseUnit: 'mg',
            status: 'pending' as const,
          });
          current.setDate(current.getDate() + 7);
        } else if (frequency === 'daily') {
          schedule.push({
            userMedicationId,
            scheduledAt: current.getTime(),
            dose: 0,
            doseUnit: 'mg',
            status: 'pending' as const,
          });
          current.setDate(current.getDate() + 1);
        }
      }
      
      if (schedule.length > 0) {
        db.insert(injections).values(schedule).run();
      }
      
      return schedule.length;
    },
  });
}