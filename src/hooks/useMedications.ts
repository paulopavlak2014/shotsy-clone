import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import {
  medications,
  userMedications,
  injections,
  sideEffects,
  reminders,
  eq,
  desc,
} from '@/db/schema';

export interface UserMedicationWithInfo {
  id: string;
  medicationId: string;
  currentDose: number;
  doseUnit: string;
  frequency: string;
  injectionDay: number | null;
  injectionTime: string | null;
  /** Intervalo entre aplicações em dias (5, 10, 15...). Null = usa a frequência. */
  intervalDays: number | null;
  /** Mantém a dose atual, sem seguir a titulação para cima. */
  holdDose: boolean | null;
  titrationStep: number | null;
  startDate: number;
  endDate: number | null;
  isActive: boolean | null;
  notes: string | null;
  createdAt: number | null;
  updatedAt: number | null;
  /** Dados do catálogo vinculado (nome, cor, ícone, titulação...) */
  name: string;
  brandName: string | null;
  activeIngredient: string;
  concentration: string;
  form: string;
  color: string | null;
  icon: string | null;
  maxDose: number | null;
  titrationSchedule: string | null;
  /** Meia-vida (horas) para a curva estimada de nível. Nulo = indisponível. */
  halfLifeHours: number | null;
  minIntervalDays: number | null;
  /** JSON do catálogo com os locais permitidos (ex.: ["abdomen_left",...]). */
  injectionSites: string | null;
  description: string | null;
  labelSource: string | null;
  isCustom: boolean | null;
}

interface JoinedRow {
  user_medications: typeof userMedications.$inferSelect;
  medications: typeof medications.$inferSelect | null;
}

function toUserMedicationWithInfo(row: JoinedRow): UserMedicationWithInfo {
  const um = row.user_medications;
  const med = row.medications ?? null;
  return {
    id: um.id,
    medicationId: um.medicationId,
    currentDose: um.currentDose,
    doseUnit: um.doseUnit,
    frequency: um.frequency,
    injectionDay: um.injectionDay,
    injectionTime: um.injectionTime,
    intervalDays: um.intervalDays,
    holdDose: um.holdDose,
    titrationStep: um.titrationStep,
    startDate: um.startDate,
    endDate: um.endDate,
    isActive: um.isActive,
    notes: um.notes,
    createdAt: um.createdAt,
    updatedAt: um.updatedAt,
    name: med?.name ?? 'Medicamento',
    brandName: med?.brandName ?? null,
    activeIngredient: med?.activeIngredient ?? '',
    concentration: med?.concentration ?? '',
    form: med?.form ?? 'injection',
    color: med?.color ?? '#16a34a',
    icon: med?.icon ?? '💉',
    maxDose: med?.maxDose ?? null,
    titrationSchedule: med?.titrationSchedule ?? null,
    halfLifeHours: med?.halfLifeHours ?? null,
    minIntervalDays: med?.minIntervalDays ?? null,
    injectionSites: med?.injectionSites ?? null,
    description: med?.description ?? null,
    labelSource: med?.labelSource ?? null,
    isCustom: med?.isCustom ?? false,
  };
}

// ---------------------------------------------------------------------------
// Catálogo de medicamentos (padrão + personalizados)
// ---------------------------------------------------------------------------

/** Toda a lista de medicamentos cadastrados (base + personalizados). */
export function useMedications() {
  return useQuery({
    queryKey: ['medications'],
    queryFn: async (): Promise<(typeof medications.$inferSelect)[]> => {
      return db
        .select()
        .from(medications)
        .orderBy(medications.isCustom, medications.name)
        .all();
    },
  });
}

/** Apenas os medicamentos criados pelo usuário (excluíveis). */
export function useCustomMedications() {
  return useQuery({
    queryKey: ['medications', 'custom'],
    queryFn: async () => {
      return db
        .select()
        .from(medications)
        .where(eq(medications.isCustom, true))
        .orderBy(medications.name)
        .all();
    },
  });
}

/** Cria um medicamento personalizado no catálogo. */
export function useCreateMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof medications.$inferInsert) => {
      const values = {
        ...data,
        isCustom: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      return db
        .insert(medications)
        .values(values)
        .onConflictDoUpdate({
          target: medications.id,
          set: { ...values, isCustom: true },
        })
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['medications'] });
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}

/** Atualiza um medicamento do catálogo (somente personalizados). */
export function useUpdateMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: Partial<typeof medications.$inferInsert>;
    }) => {
      return db
        .update(medications)
        .set({ ...data, updatedAt: Date.now() })
        .where(eq(medications.id, id))
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['medications'] });
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}

/**
 * Remove definitivamente um medicamento personalizado do catálogo.
 * Não é permitido apagar medicamentos padrão nem medicamentos em uso.
 */
export function useDeleteMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const inUse = db
        .select()
        .from(userMedications)
        .where(eq(userMedications.medicationId, id))
        .all();

      if (inUse.length > 0) {
        throw new Error(
          'Este medicamento está vinculado a um tratamento. Remova o tratamento antes de excluí-lo.'
        );
      }

      return db.delete(medications).where(eq(medications.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['medications'] });
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}

// ---------------------------------------------------------------------------
// Tratamentos do usuário (medicamento + dose + agenda)
// ---------------------------------------------------------------------------

export function useUserMedications() {
  return useQuery({
    queryKey: ['userMedications'],
    queryFn: async (): Promise<UserMedicationWithInfo[]> => {
      const rows = await db
        .select()
        .from(userMedications)
        .leftJoin(medications, eq(userMedications.medicationId, medications.id))
        .orderBy(desc(userMedications.startDate))
        .all();
      return rows.map(toUserMedicationWithInfo);
    },
  });
}

export function useActiveMedication() {
  return useQuery({
    queryKey: ['userMedications', 'active'],
    queryFn: async (): Promise<UserMedicationWithInfo | null> => {
      const rows = await db
        .select()
        .from(userMedications)
        .leftJoin(medications, eq(userMedications.medicationId, medications.id))
        .where(eq(userMedications.isActive, true))
        .orderBy(desc(userMedications.startDate), desc(userMedications.createdAt))
        .limit(1)
        .all();
      return rows.length ? toUserMedicationWithInfo(rows[0]) : null;
    },
  });
}

export function useCreateUserMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: typeof userMedications.$inferInsert) => {
      return db
        .insert(userMedications)
        .values({ ...data, createdAt: Date.now(), updatedAt: Date.now() })
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}

export function useUpdateUserMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: Partial<typeof userMedications.$inferInsert>;
    }) => {
      return db
        .update(userMedications)
        .set({ ...data, updatedAt: Date.now() })
        .where(eq(userMedications.id, id))
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
      queryClient.invalidateQueries({ queryKey: ['injections'] });
    },
  });
}

/**
 * Encerra o tratamento (soft delete): ele some das listas ativas,
 * mas o histórico continua preservado.
 */
export function useDeactivateUserMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return db
        .update(userMedications)
        .set({ isActive: false, endDate: Date.now(), updatedAt: Date.now() })
        .where(eq(userMedications.id, id))
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}

/** Reativa um tratamento que estava encerrado. */
export function useReactivateUserMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return db
        .update(userMedications)
        .set({ isActive: true, endDate: null, updatedAt: Date.now() })
        .where(eq(userMedications.id, id))
        .run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
    },
  });
}

/**
 * Exclusão definitiva de um tratamento, apagando em cascata as
 * injeções, efeitos colaterais e lembretes vinculados.
 */
export function useDeleteUserMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // Cascata manual: funciona igualmente em expo-sqlite e sql.js
      db.delete(reminders).where(eq(reminders.userMedicationId, id)).run();
      db.delete(sideEffects).where(eq(sideEffects.userMedicationId, id)).run();
      db.delete(injections).where(eq(injections.userMedicationId, id)).run();
      return db.delete(userMedications).where(eq(userMedications.id, id)).run();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['userMedications'] });
      queryClient.invalidateQueries({ queryKey: ['injections'] });
      queryClient.invalidateQueries({ queryKey: ['sideEffects'] });
      queryClient.invalidateQueries({ queryKey: ['reminders'] });
    },
  });
}

/** Medicamentos do catálogo que ainda não foram usados em nenhum tratamento. */
export function useAvailableMedications() {
  const all = useMedications();
  const used = useUserMedications();

  return useQuery({
    queryKey: ['medications', 'available'],
    enabled: all.isSuccess && used.isSuccess,
    queryFn: async () => {
      const usedIds = new Set((used.data ?? []).map((u) => u.medicationId));
      return (all.data ?? []).filter((m) => !usedIds.has(m.id));
    },
  });
}

/** Estatísticas rápidas para a tela de medicamentos. */
export function useMedicationSummary() {
  const all = useMedications();
  const used = useUserMedications();

  return {
    totalCatalog: all.data?.length ?? 0,
    customCount: all.data?.filter((m) => m.isCustom).length ?? 0,
    activeCount: (used.data ?? []).filter((u) => u.isActive).length,
  };
}
