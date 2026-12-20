import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { injections, userMedications, inventoryItems, eq, and, desc, asc, sql } from '@/db/schema';

import {
  customHoldDoseSequence,
  doseAtTime,
  intervalDaysFor,
  normalizeCustomDoseHold,
  normalizeSteps,
  pendingHoldDoseUpdates,
  TitrationStep,
} from '@/utils/dosing';
import { pickItemToDecrement, pickItemToRestore } from '@/utils/inventory';
import { scopeAdherenceByPhase } from '@/utils/adherence';
import { cancelSnoozedInjectionReminders } from '@/services/notifications';
import { refreshAchievements } from '@/services/achievements';
import { refreshWidgets } from '@/widgets/widgetUpdater';

/**
 * Ajusta o estoque em +1/-1 dose para o tratamento.
 * Mantem a regra de negocio em um so lugar (registrar, editar e excluir).
 */
function adjustInventory(userMedicationId: string, delta: 1 | -1) {
  const items = db
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.userMedicationId, userMedicationId))
    .all();
  const target = delta < 0 ? pickItemToDecrement(items) : pickItemToRestore(items);
  if (!target) return;
  db.update(inventoryItems)
    .set({
      dosesRemaining: Math.max(0, target.dosesRemaining + delta),
      updatedAt: Date.now(),
    })
    .where(eq(inventoryItems.id, target.id))
    .run();
}

export function useInjections(userMedicationId?: string) {
  return useQuery({
    queryKey: ['injections', userMedicationId],
    queryFn: async () => {
      return db.select().from(injections)
        .where(userMedicationId ? eq(injections.userMedicationId, userMedicationId) : sql`1=1`)
        .orderBy(desc(injections.scheduledAt))
        .all();
    },
    enabled: !!userMedicationId,
  });
}

/** Todas as injeções, de todos os tratamentos (usado no backup). */
export function useAllInjections() {
  return useQuery({
    queryKey: ['injections', 'all'],
    queryFn: async () => {
      return db.select().from(injections).orderBy(desc(injections.scheduledAt)).all();
    },
  });
}

export function useUpcomingInjections(userMedicationId?: string, limit = 5) {
  return useQuery({
    queryKey: ['injections', 'upcoming', userMedicationId],
    queryFn: async () => {
      // Inclui pendentes atrasadas (scheduledAt no passado): antes elas não
      // apareciam em nenhuma lista e a dose ficava "presa" sem poder registrar.
      return db.select().from(injections)
        .where(and(
          eq(injections.status, 'pending'),
          userMedicationId ? eq(injections.userMedicationId, userMedicationId) : sql`1=1`
        ))
        .orderBy(asc(injections.scheduledAt))
        .limit(limit)
        .all();
    },
    enabled: !!userMedicationId,
  });
}

export function useNextInjection(userMedicationId?: string) {
  return useQuery({
    queryKey: ['injections', 'next', userMedicationId],
    queryFn: async () => {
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

export function useInjection(id?: string) {
  return useQuery({
    queryKey: ['injections', 'detail', id],
    queryFn: async () => {
      if (!id) return null;
      return db.select().from(injections).where(eq(injections.id, id)).get() || null;
    },
    enabled: !!id,
  });
}

export function useInjectionStats(userMedicationId?: string) {
  return useQuery({
    queryKey: ['injections', 'stats', userMedicationId],
    queryFn: async () => {
      if (!userMedicationId) return { total: 0, administered: 0, missed: 0, skipped: 0, pending: 0, adherence: 0 };
      
      const rawAll = db.select().from(injections).where(eq(injections.userMedicationId, userMedicationId)).all();
      const treatment = db.select().from(userMedications).where(eq(userMedications.id, userMedicationId)).get();
      const all = scopeAdherenceByPhase(rawAll, {
        phase: treatment?.phase ?? 'titration',
        phaseStartedAt: treatment?.phaseStartedAt ?? treatment?.startDate ?? null,
      });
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
      void refreshWidgets();
    },
  });
}

export function useUpdateInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<typeof injections.$inferInsert> }) => {
      const before = db.select().from(injections).where(eq(injections.id, id)).get();
      const result = db.update(injections).set({ ...data, updatedAt: Date.now() }).where(eq(injections.id, id)).run();

      // Edicao de status tambem movimenta o estoque (entrada/saida de dose).
      if (before) {
        const nextStatus = data.status ?? before.status;
        if (before.status !== 'administered' && nextStatus === 'administered') {
          adjustInventory(before.userMedicationId, -1);
        } else if (before.status === 'administered' && nextStatus !== 'administered') {
          adjustInventory(before.userMedicationId, 1);
        }
      }
      return result;
    },
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['injections'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      // Se a edição marcou a dose como aplicada, o lembrete adiado não vale mais.
      if (variables?.data?.status === 'administered') {
        void cancelSnoozedInjectionReminders();
      }
      void refreshAchievements(queryClient, { notify: true });
      void refreshWidgets();
    },
  });
}

export function useAdministerInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, administeredAt, site, notes, sideEffects, dose, doseUnit }: {
      id: string;
      administeredAt: number;
      site?: string;
      notes?: string;
      sideEffects?: string[];
      /** Dose realmente aplicada, quando difere da programada. */
      dose?: number;
      doseUnit?: string;
    }) => {
      const before = db.select().from(injections).where(eq(injections.id, id)).get();
      const alreadyAdministered = before?.status === 'administered';

      const result = db.update(injections)
        .set({
          status: 'administered',
          administeredAt,
          site,
          notes,
          ...(dose != null && Number.isFinite(dose) ? { dose } : {}),
          ...(doseUnit ? { doseUnit } : {}),
          sideEffects: JSON.stringify(sideEffects || []),
          updatedAt: Date.now()
        })
        .where(eq(injections.id, id))
        .run();

      // Desconta uma dose apenas na primeira vez (evita duplo desconto ao
      // reabrir o modal de uma aplicacao ja registrada).
      if (before && !alreadyAdministered) {
        adjustInventory(before.userMedicationId, -1);
      }

      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['injections'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      // Dose registrada por qualquer tela: cancela um lembrete que estava adiado.
      void cancelSnoozedInjectionReminders();
      void refreshAchievements(queryClient, { notify: true });
      void refreshWidgets();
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
      void refreshWidgets();
    },
  });
}

export function useDeleteInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const before = db.select().from(injections).where(eq(injections.id, id)).get();
      const result = db.delete(injections).where(eq(injections.id, id)).run();
      // Excluir uma aplicacao ja registrada devolve a dose ao estoque.
      if (before?.status === 'administered') {
        adjustInventory(before.userMedicationId, 1);
      }
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['injections'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void refreshWidgets();
    },
  });
}

/**
 * Apaga várias doses de uma vez (seleção em massa na tela Injeções).
 * Cada aplicação já registrada devolve 1 unidade ao estoque, igual à exclusão
 * individual; doses pendentes apenas saem da agenda.
 */
export function useDeleteInjections() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      let deleted = 0;
      let stockReturned = 0;
      for (const id of ids) {
        const before = db.select().from(injections).where(eq(injections.id, id)).get();
        if (!before) continue;
        db.delete(injections).where(eq(injections.id, id)).run();
        deleted += 1;
        if (before.status === 'administered') {
          adjustInventory(before.userMedicationId, 1);
          stockReturned += 1;
        }
      }
      return { deleted, stockReturned };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['injections'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void refreshWidgets();
    },
  });
}

export function useGenerateInjectionSchedule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ 
      userMedicationId, 
      startDate, 
      endDate, 
      frequency, 
      injectionDay, 
      injectionTime,
      dose,
      doseUnit = 'mg',
      titrationSteps,
      intervalDays,
      holdDose,
      customDose,
      customDoseCount,
      skipExisting,
    }: { 
      userMedicationId: string; 
      startDate: number; 
      endDate?: number; 
      frequency: string; 
      injectionDay?: number; 
      injectionTime?: string;
      dose?: number;
      doseUnit?: string;
      /** Plano de titulação do medicamento, para agendar a dose certa em cada semana. */
      titrationSteps?: TitrationStep[];
      /** Intervalo em dias (5, 10, 15...). Sobrepõe a frequência. */
      intervalDays?: number | null;
      /** Mantém a dose atual sem aumentar. */
      holdDose?: boolean;
      /** Dose personalizada usada nas primeiras `customDoseCount` aplicações. */
      customDose?: number | null;
      /** Quantidade de aplicações na dose personalizada antes de retomar a titulação. */
      customDoseCount?: number | null;
      /** Se true, não apaga pendentes e ignora doses já agendadas no mesmo horário. */
      skipExisting?: boolean;
    }) => {
      // Usa a dose do tratamento quando ela não é informada explicitamente.
      let resolvedDose = dose;
      let resolvedUnit = doseUnit;
      if (resolvedDose === undefined) {
        const um = db.select().from(userMedications)
          .where(eq(userMedications.id, userMedicationId))
          .get();
        resolvedDose = um?.currentDose ?? 0;
        resolvedUnit = um?.doseUnit ?? doseUnit;
      }
      const baseDose = resolvedDose ?? 0;
      // "Manter dose": ignora a titulação, sempre a dose atual.
      const steps = holdDose ? [] : normalizeSteps(titrationSteps);
      // Dose personalizada por N aplicações: só vale quando não está "mantendo".
      const customHold = !holdDose ? normalizeCustomDoseHold(customDose, customDoseCount) : null;
      const stepDays = intervalDaysFor(frequency, intervalDays);

      const [hour, minute] = (injectionTime || '09:00').split(':').map(Number);
      const start = new Date(startDate);
      start.setHours(hour, minute, 0, 0);
      let current = new Date(start);
      
      const end = endDate ? new Date(endDate) : new Date(startDate + 365 * 24 * 60 * 60 * 1000);
      // Protege contra laços infinitos em configs malformadas.
      let guard = 0;
      const times: number[] = [];

      while (current <= end && guard++ < 800) {
        if (frequency === 'weekly' && stepDays === 7) {
          if (injectionDay !== undefined && current.getDay() !== injectionDay) {
            current.setDate(current.getDate() + 1);
            continue;
          }
          times.push(current.getTime());
          current.setDate(current.getDate() + 7);
        } else if (frequency === 'twice-daily') {
          // Duas aplicações no mesmo dia, ~6 h apartadas (padrão da bula).
          times.push(current.getTime());
          const second = new Date(current);
          second.setHours(current.getHours() + 6, current.getMinutes(), 0, 0);
          times.push(second.getTime());
          current.setDate(current.getDate() + 1);
        } else if (stepDays > 0) {
          // Intervalo personalizado (5, 10, 15, 30 dias...): uma aplicação a
          // cada N dias, contando a partir da data inicial.
          times.push(current.getTime());
          current.setDate(current.getDate() + stepDays);
        } else {
          break;
        }
      }

      const customDoses = customHold
        ? customHoldDoseSequence({
            dose: customHold.dose,
            count: customHold.count,
            totalApplications: times.length,
            intervalDays: stepDays,
            steps,
            fallbackDose: baseDose,
          })
        : null;

      const schedule: (typeof injections.$inferInsert)[] = times.map((at, index) => ({
        id: `inj_${at}_${Math.random().toString(36).slice(2, 7)}`,
        userMedicationId,
        scheduledAt: at,
        dose: customDoses
          ? customDoses[index] ?? baseDose
          : steps.length
          ? doseAtTime(steps, start.getTime(), at, baseDose)
          : baseDose,
        doseUnit: resolvedUnit,
        status: 'pending',
      }));
      
      let replaced = 0;
      const createdIds: string[] = [];
      let ignored = 0;
      if (skipExisting) {
        const existing = db
          .select()
          .from(injections)
          .where(and(eq(injections.userMedicationId, userMedicationId), eq(injections.status, 'pending')))
          .all();
        const existingTimes = new Set(existing.map((row) => row.scheduledAt));
        const fresh = schedule.filter((item) => !existingTimes.has(item.scheduledAt));
        let updated = 0;
        let updatedInSchedule = 0;
        if (holdDose) {
          // Regenerar com "Manter a dose" também corrige doses pendentes que
          // tinham ficado com valores antigos da titulação.
          const now = Date.now();
          const updates = pendingHoldDoseUpdates(existing, baseDose, resolvedUnit);
          for (const row of updates) {
            db.update(injections)
              .set({ dose: baseDose, doseUnit: resolvedUnit, updatedAt: now })
              .where(eq(injections.id, row.id))
              .run();
            updated += 1;
            if (existingTimes.has(row.scheduledAt)) updatedInSchedule += 1;
          }
        } else if (customHold) {
          // Dose personalizada: doses pendentes já agendadas nos mesmos
          // horários são atualizadas para refletir a prévia (N aplicações na
          // dose escolhida e depois a retomada da titulação).
          const now = Date.now();
          const byTime = new Map(existing.map((row) => [row.scheduledAt, row]));
          for (const item of schedule) {
            const row = byTime.get(item.scheduledAt);
            if (!row) continue;
            const sameDose = Math.abs(Number(row.dose) - Number(item.dose)) <= 1e-9;
            const sameUnit = (row.doseUnit || 'mg') === (item.doseUnit || 'mg');
            if (sameDose && sameUnit) continue;
            db.update(injections)
              .set({ dose: item.dose, doseUnit: item.doseUnit, updatedAt: now })
              .where(eq(injections.id, row.id))
              .run();
            updated += 1;
            updatedInSchedule += 1;
          }
        }
        ignored = Math.max(0, schedule.length - fresh.length - updatedInSchedule);
        if (fresh.length > 0) {
          db.insert(injections).values(fresh).run();
          createdIds.push(...fresh.map((item) => item.id));
        }
        return { created: fresh.length, ignored, updated, replaced: 0, firstPendingId: fresh[0]?.id ?? null, createdIds };
      }
      if (schedule.length > 0) {
        // Substitui a agenda pendente em vez de acumular: gerar duas vezes
        // criava doses duplicadas no mesmo dia.
        const pending = db.select().from(injections)
          .where(and(
            eq(injections.userMedicationId, userMedicationId),
            eq(injections.status, 'pending')
          ))
          .all();
        for (const row of pending) {
          db.delete(injections).where(eq(injections.id, row.id)).run();
          replaced++;
        }
        db.insert(injections).values(schedule).run();
        createdIds.push(...schedule.map((item) => item.id));
      }

      return { created: schedule.length, ignored, updated: 0, replaced, firstPendingId: schedule[0]?.id ?? null, createdIds };
    },
    // Sem invalidar, a lista de agendadas continuava vazia depois de gerar.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['injections'] });
      void refreshWidgets();
    },
  });
}