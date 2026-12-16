import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { asc, eq, vitalMedications } from '@/db/schema';
import { generateId } from '@/utils/format';
import {
  normalizeMedKind,
  parseMedTimes,
  serializeMedTimes,
  type VitalMedicationKind,
} from '@/utils/vitalMedications';

export interface VitalMedicationInput {
  id?: string;
  name: string;
  dose?: string | null;
  kind: VitalMedicationKind;
  times: string[];
  enabled?: boolean;
  notes?: string | null;
}

/** Remédios de uso diário (pressão/glicemia) cadastrados pelo usuário. */
export function useVitalMedications() {
  return useQuery({
    queryKey: ['vitalMedications'],
    queryFn: async () =>
      db.select().from(vitalMedications).orderBy(asc(vitalMedications.name)).all(),
  });
}

export function useSaveVitalMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: VitalMedicationInput) => {
      const now = Date.now();
      const id = input.id || generateId();
      const values = {
        name: input.name.trim(),
        dose: input.dose?.trim() || null,
        kind: normalizeMedKind(input.kind),
        times: serializeMedTimes(input.times),
        enabled: input.enabled !== false,
        notes: input.notes?.trim() || null,
        updatedAt: now,
      };
      if (input.id) {
        db.update(vitalMedications).set(values).where(eq(vitalMedications.id, input.id)).run();
      } else {
        db.insert(vitalMedications).values({ id, createdAt: now, ...values }).run();
      }
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vitalMedications'] });
    },
  });
}

export function useDeleteVitalMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      db.delete(vitalMedications).where(eq(vitalMedications.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vitalMedications'] });
    },
  });
}

/** Converte o registro do banco em entrada editável (horários já validados). */
export function toVitalMedicationInput(row: {
  id: string;
  name: string;
  dose: string | null;
  kind: string;
  times: string;
  enabled: boolean | null;
  notes: string | null;
}): VitalMedicationInput {
  return {
    id: row.id,
    name: row.name,
    dose: row.dose,
    kind: normalizeMedKind(row.kind),
    times: parseMedTimes(row.times),
    enabled: row.enabled !== false,
    notes: row.notes,
  };
}
