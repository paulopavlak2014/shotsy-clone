import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { medications, userMedications, eq, and, desc } from '@/db/schema';
import { useCallback } from 'react';

export function useMedications() {
  return useQuery({
    queryKey: ['medications'],
    queryFn: async () => {
      return db.select().from(medications).where(eq(medications.isCustom, 0)).all();
    },
  });
}

export function useCustomMedications() {
  return useQuery({
    queryKey: ['medications', 'custom'],
    queryFn: async () => {
      return db.select().from(medications).where(eq(medications.isCustom, 1)).all();
    },
  });
}

export function useUserMedications() {
  return useQuery({
    queryKey: ['userMedications'],
    queryFn: async () => {
      return db.select().from(userMedications).where(eq(userMedications.isActive, 1)).all();
    },
  });
}

export function useActiveMedication() {
  return useQuery({
    queryKey: ['userMedications', 'active'],
    queryFn: async () => {
      const result = db.select().from(userMedications)
        .where(and(eq(userMedications.isActive, 1)))
        .orderBy(desc(userMedications.startDate))
        .limit(1)
        .get();
      return result || null;
    },
  });
}

export function useCreateUserMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof userMedications.$inferInsert) => {
      return db.insert(userMedications).values(data).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}

export function useUpdateUserMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<typeof userMedications.$inferInsert> }) => {
      return db.update(userMedications).set({ ...data, updatedAt: Date.now() }).where(eq(userMedications.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}

export function useDeleteUserMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return db.update(userMedications).set({ isActive: 0, updatedAt: Date.now() }).where(eq(userMedications.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}