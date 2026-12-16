import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { inventoryItems, eq, desc } from '@/db/schema';

export interface InventoryInput {
  id?: string;
  userMedicationId: string;
  dosesTotal: number | null;
  dosesRemaining: number;
  expiryDate: number | null;
  price: number | null;
  purchaseDate: number;
  doseAmount?: number | null;
  doseUnit?: string | null;
  archivedAt?: number | null;
  notes: string | null;
}

export function useInventory(userMedicationId?: string) {
  return useQuery({
    queryKey: ['inventory', userMedicationId],
    queryFn: async () => {
      return db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.userMedicationId, userMedicationId as string))
        .orderBy(desc(inventoryItems.purchaseDate))
        .all();
    },
    enabled: !!userMedicationId,
  });
}

export function useSaveInventoryItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: InventoryInput) => {
      const now = Date.now();
      const values = {
        userMedicationId: input.userMedicationId,
        dosesTotal: input.dosesTotal,
        dosesRemaining: input.dosesRemaining,
        expiryDate: input.expiryDate,
        price: input.price,
        purchaseDate: input.purchaseDate,
        doseAmount: input.doseAmount ?? null,
        doseUnit: input.doseUnit ?? null,
        archivedAt: input.archivedAt ?? null,
        notes: input.notes,
        updatedAt: now,
      };

      if (input.id) {
        return db.update(inventoryItems).set(values).where(eq(inventoryItems.id, input.id)).run();
      }

      return db
        .insert(inventoryItems)
        .values({ id: `inv_${now}_${Math.random().toString(36).slice(2, 7)}`, createdAt: now, ...values })
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
}

export function useDeleteInventoryItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return db.delete(inventoryItems).where(eq(inventoryItems.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
}

export function useSetInventoryArchived() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, archived }: { ids: string[]; archived: boolean }) => {
      const now = Date.now();
      for (const id of ids) {
        db.update(inventoryItems)
          .set({ archivedAt: archived ? now : null, updatedAt: now })
          .where(eq(inventoryItems.id, id))
          .run();
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['inventory'] }),
  });
}
