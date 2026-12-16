/**
 * Fases do tratamento (definidas pelo usuário) e acompanhamento pós-tratamento.
 * O app não decide nem sugere quando mudar de fase.
 */

export type TreatmentPhase = 'titration' | 'maintenance' | 'reduction' | 'off';

export const TREATMENT_PHASES: { id: TreatmentPhase; label: string; description: string }[] = [
  { id: 'titration', label: 'Titulação', description: 'Plano de titulação do medicamento.' },
  { id: 'maintenance', label: 'Manutenção', description: 'Plano livre, definido por você.' },
  { id: 'reduction', label: 'Redução', description: 'Plano livre, definido por você.' },
  { id: 'off', label: 'Encerrado/pós-tratamento', description: 'Sem agendamento de doses; acompanhamento continua.' },
];

export const PHASE_DOSE_NOTICE = 'Ajustes de dose devem seguir a orientação do seu médico.';

export function normalizePhase(value: unknown): TreatmentPhase {
  return value === 'maintenance' || value === 'reduction' || value === 'off' || value === 'titration'
    ? value
    : 'titration';
}

export function phaseLabel(phase: unknown): string {
  const id = normalizePhase(phase);
  return TREATMENT_PHASES.find((item) => item.id === id)?.label ?? 'Titulação';
}

export function isFreePlanPhase(phase: unknown): boolean {
  const id = normalizePhase(phase);
  return id === 'maintenance' || id === 'reduction';
}

const DAY = 24 * 60 * 60 * 1000;

export function daysSince(timestamp: number | null | undefined, now = Date.now()): number | null {
  if (timestamp == null || !Number.isFinite(timestamp)) return null;
  return Math.max(0, Math.floor((now - timestamp) / DAY));
}

export type TimelineKind = 'start' | 'phase' | 'dose' | 'lastDose';

export interface TimelineMilestone {
  at: number;
  kind: TimelineKind;
  title: string;
  detail?: string;
}

/**
 * Linha do tempo do tratamento: início, mudanças de fase, mudanças de dose
 * aplicadas e última dose. Apenas marcos registrados (sem sugestões).
 */
export function buildTreatmentTimeline(input: {
  startDate: number;
  administered: { at: number; dose: number; doseUnit?: string }[];
  phaseHistory?: { phase: string; startedAt: number; reason?: string | null }[];
  now?: number;
}): TimelineMilestone[] {
  const milestones: TimelineMilestone[] = [];
  if (Number.isFinite(input.startDate)) {
    milestones.push({ at: input.startDate, kind: 'start', title: 'Início do tratamento' });
  }

  for (const phase of input.phaseHistory ?? []) {
    if (!Number.isFinite(phase.startedAt)) continue;
    milestones.push({
      at: phase.startedAt,
      kind: 'phase',
      title: `Fase: ${phaseLabel(phase.phase)}`,
      detail: phase.reason?.trim() || undefined,
    });
  }

  const doses = [...input.administered]
    .filter((dose) => Number.isFinite(dose.at) && Number.isFinite(dose.dose))
    .sort((a, b) => a.at - b.at);
  let lastDoseValue: number | null = null;
  for (const dose of doses) {
    if (lastDoseValue == null || Math.abs(dose.dose - lastDoseValue) > 0.0001) {
      milestones.push({
        at: dose.at,
        kind: 'dose',
        title:
          lastDoseValue == null
            ? `Dose aplicada: ${String(dose.dose).replace('.', ',')} ${dose.doseUnit ?? 'mg'}`
            : `Dose alterada para ${String(dose.dose).replace('.', ',')} ${dose.doseUnit ?? 'mg'}`,
      });
      lastDoseValue = dose.dose;
    }
  }
  if (doses.length > 0) {
    const last = doses[doses.length - 1];
    milestones.push({
      at: last.at,
      kind: 'lastDose',
      title: `Última dose: ${String(last.dose).replace('.', ',')} ${last.doseUnit ?? 'mg'}`,
    });
  }

  // Remove duplicatas exatas (mesmo instante e título) e ordena por data.
  const seen = new Set<string>();
  return milestones
    .sort((a, b) => a.at - b.at)
    .filter((item) => {
      const key = `${item.at}-${item.kind}-${item.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export interface PostTreatmentChange {
  deltaKg: number;
  fromWeight: number;
  toWeight: number;
  fromAt: number;
  toAt: number;
}

/**
 * Variação de peso em uma janela após a última dose (ex.: 7, 30, 90 dias).
 * Referência = pesagem mais próxima da data da última dose (±7 dias).
 * Alvo = última pesagem dentro da janela. Descritivo, sem alarmes.
 */
export function postTreatmentWeightChange(
  entries: { measuredAt: number; weight: number }[],
  lastDoseAt: number | null | undefined,
  windowDays: number,
  now = Date.now()
): PostTreatmentChange | null {
  if (lastDoseAt == null || !Number.isFinite(lastDoseAt) || !(windowDays > 0)) return null;
  const valid = entries
    .filter((entry) => Number.isFinite(entry.measuredAt) && Number.isFinite(entry.weight) && entry.weight > 0)
    .sort((a, b) => a.measuredAt - b.measuredAt);
  if (valid.length < 2) return null;

  let reference: { measuredAt: number; weight: number } | null = null;
  let bestDiff = Infinity;
  for (const entry of valid) {
    const diff = Math.abs(entry.measuredAt - lastDoseAt);
    if (diff <= 7 * DAY && diff < bestDiff) {
      bestDiff = diff;
      reference = entry;
    }
  }
  if (!reference) return null;

  const windowEnd = Math.min(now, lastDoseAt + windowDays * DAY);
  const targets = valid.filter(
    (entry) => entry.measuredAt >= lastDoseAt && entry.measuredAt <= windowEnd && entry.measuredAt > reference!.measuredAt
  );
  if (targets.length === 0) return null;
  const target = targets[targets.length - 1];
  return {
    deltaKg: Math.round((target.weight - reference.weight) * 10) / 10,
    fromWeight: reference.weight,
    toWeight: target.weight,
    fromAt: reference.measuredAt,
    toAt: target.measuredAt,
  };
}
