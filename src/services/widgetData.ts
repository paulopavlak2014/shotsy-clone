import { Appearance } from 'react-native';
import { db } from '@/db';
import { and, asc, desc, eq, injections, medications, settings, userMedications } from '@/db/schema';
import { isValidHalfLife, levelAt, resolveHalfLifeHours, type DoseEvent } from '@/utils/medicationLevel';
import {
  createEmptyWidgetSnapshot,
  resolveWidgetTheme,
  type LevelSnapshot,
  type NextDoseSnapshot,
  type WidgetSnapshot,
} from '@/utils/widgetData';

/**
 * Leitura dos dados dos widgets direto do mesmo SQLite do app.
 * Reaproveita `levelAt`/`resolveHalfLifeHours` (curva estimada) e a mesma regra
 * de "próxima dose" dos hooks (pendente mais antiga dos tratamentos ativos).
 */

function currentSystemScheme(): string | null {
  try {
    return Appearance.getColorScheme() ?? null;
  } catch {
    return null;
  }
}

function readSettingValue(key: string): string | null {
  const row = db.select().from(settings).where(eq(settings.key, key)).get();
  return row?.value ?? null;
}

function readSettingBool(key: string, fallback: boolean): boolean {
  const raw = readSettingValue(key);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function readSettingNumber(key: string): number | null {
  const raw = readSettingValue(key);
  if (raw == null || raw === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function loadNextDose(): NextDoseSnapshot | null {
  const activeTreatments = db.select().from(userMedications).where(eq(userMedications.isActive, true)).all();
  if (activeTreatments.length === 0) return null;

  let best: { injection: typeof injections.$inferSelect; treatment: typeof userMedications.$inferSelect } | null = null;
  for (const treatment of activeTreatments) {
    const pending = db
      .select()
      .from(injections)
      .where(and(eq(injections.userMedicationId, treatment.id), eq(injections.status, 'pending')))
      .orderBy(asc(injections.scheduledAt))
      .limit(1)
      .get();
    if (pending && (!best || pending.scheduledAt < best.injection.scheduledAt)) {
      best = { injection: pending, treatment };
    }
  }
  if (!best) return null;

  const medication = db.select().from(medications).where(eq(medications.id, best.treatment.medicationId)).get();
  return {
    injectionId: best.injection.id,
    medicationName: medication?.name ?? 'Medicamento',
    scheduledAt: best.injection.scheduledAt,
    dose: best.injection.dose,
    doseUnit: best.injection.doseUnit ?? best.treatment.doseUnit ?? 'mg',
  };
}

/** Mesmo critério de `useActiveMedication`: tratamento ativo mais recente; senão o último encerrado (off). */
function loadTreatmentForLevel(): typeof userMedications.$inferSelect | null {
  const active = db
    .select()
    .from(userMedications)
    .where(eq(userMedications.isActive, true))
    .orderBy(desc(userMedications.startDate), desc(userMedications.createdAt))
    .limit(1)
    .get();
  if (active) return active;
  const off = db
    .select()
    .from(userMedications)
    .where(eq(userMedications.phase, 'off'))
    .orderBy(desc(userMedications.phaseStartedAt), desc(userMedications.startDate))
    .limit(1)
    .get();
  return off ?? null;
}

function loadLevel(treatment: typeof userMedications.$inferSelect | null, now: number): LevelSnapshot {
  if (!treatment) return { hasApplications: false, hasHalfLife: false, value: null, unit: 'mg' };

  const medication = db.select().from(medications).where(eq(medications.id, treatment.medicationId)).get();
  const rows = db
    .select()
    .from(injections)
    .where(and(eq(injections.userMedicationId, treatment.id), eq(injections.status, 'administered')))
    .all();
  const events: DoseEvent[] = rows
    .map((row) => ({
      at: row.administeredAt ?? row.scheduledAt,
      amount: row.dose,
      applied: true,
    }))
    .filter((event) => Number.isFinite(event.at) && Number.isFinite(event.amount));

  const override = readSettingNumber(`halfLifeOverride:${treatment.id}`);
  const halfLife = resolveHalfLifeHours({
    override: override != null && override > 0 ? override : null,
    medicationHalfLife: medication?.halfLifeHours ?? null,
    catalogId: treatment.medicationId ?? null,
  });
  const unit = treatment.doseUnit || 'mg';
  const hasHalfLife = isValidHalfLife(halfLife);
  if (events.length === 0) {
    return { hasApplications: false, hasHalfLife, value: null, unit };
  }
  if (!hasHalfLife) {
    return { hasApplications: true, hasHalfLife: false, value: null, unit };
  }
  return {
    hasApplications: true,
    hasHalfLife: true,
    value: levelAt(events, halfLife, now),
    unit,
  };
}

export async function loadWidgetSnapshot(now = Date.now()): Promise<WidgetSnapshot> {
  const themeSetting = readSettingValue('theme');
  const themeMode = resolveWidgetTheme(themeSetting, currentSystemScheme());
  const hideMedicationName = readSettingBool('widgetHideMedicationName', true);
  const nextDose = loadNextDose();
  const level = loadLevel(loadTreatmentForLevel(), now);
  return {
    nextDose,
    level,
    hideMedicationName,
    themeMode,
    generatedAt: now,
  };
}

/** Usado pelo handler se o banco ainda não estiver disponível: widget mostra estado vazio. */
export function fallbackWidgetSnapshot(): WidgetSnapshot {
  return createEmptyWidgetSnapshot(resolveWidgetTheme(null, currentSystemScheme()));
}
