import type { ReportData } from './export';
import { formatDateOnly } from './format';
import { formatGlucose, formatPressure, type GlucoseUnit } from './vitals';

const DAY = 24 * 60 * 60 * 1000;

export interface ConsultationWeight {
  measuredAt: number;
  weight: number;
}

export interface ConsultationInjection {
  scheduledAt: number;
  administeredAt?: number | null;
  dose: number;
  doseUnit: string;
  status: string;
}

export interface ConsultationEffect {
  startedAt: number;
  name: string;
  severity: 'mild' | 'moderate' | 'severe';
}

export interface ConsultationBodyMeasurement {
  measuredAt: number;
  waist?: number | null;
  hip?: number | null;
  abdomen?: number | null;
  neck?: number | null;
  chest?: number | null;
  arm?: number | null;
  thigh?: number | null;
}

export interface ConsultationVital {
  measuredAt: number;
  kind: 'pressure' | 'glucose';
  systolic?: number | null;
  diastolic?: number | null;
  glucose?: number | null;
  unit?: string | null;
}

export interface ConsultationNote {
  logDate: string;
  notes?: string | null;
  proteinG?: number | null;
  calories?: number | null;
  waterMl?: number | null;
}

export interface ConsultationInput {
  periodDays: number;
  now?: number;
  medicationName?: string | null;
  weights: ConsultationWeight[];
  injections: ConsultationInjection[];
  sideEffects: ConsultationEffect[];
  notes?: ConsultationNote[];
  bodyMeasurements?: ConsultationBodyMeasurement[];
  vitals?: ConsultationVital[];
  phases?: { phase: string; startedAt: number; reason?: string | null }[];
}

const STATUS_LABEL: Record<string, string> = {
  administered: 'Aplicada',
  skipped: 'Pulada',
  missed: 'Perdida',
  pending: 'Pendente',
};

const SEVERITY_LABEL: Record<'mild' | 'moderate' | 'severe', string> = {
  mild: 'Leve',
  moderate: 'Moderado',
  severe: 'Severo',
};

/**
 * Monta o relatório de uma página para levar à consulta.
 * Só usa dados registrados; não inclui sugestão de conduta.
 */
export function buildConsultationReport(input: ConsultationInput): ReportData {
  const now = input.now ?? Date.now();
  const cutoff = now - Math.max(1, input.periodDays) * DAY;

  const weights = input.weights
    .filter((point) => point.measuredAt >= cutoff)
    .sort((a, b) => a.measuredAt - b.measuredAt);

  const startWeight = weights[0]?.weight ?? null;
  const currentWeight = weights[weights.length - 1]?.weight ?? null;
  const weightChange =
    startWeight != null && currentWeight != null
      ? Math.round((currentWeight - startWeight) * 10) / 10
      : null;

  const injections = input.injections
    .filter((injection) => (injection.administeredAt ?? injection.scheduledAt) >= cutoff)
    .sort(
      (a, b) =>
        (a.administeredAt ?? a.scheduledAt) - (b.administeredAt ?? b.scheduledAt)
    );

  const applied = injections.filter((injection) => injection.status === 'administered').length;
  const missed = injections.filter(
    (injection) => injection.status === 'skipped' || injection.status === 'missed'
  ).length;
  const adherence = applied + missed > 0 ? Math.round((applied / (applied + missed)) * 100) : null;

  const effects = input.sideEffects.filter((effect) => effect.startedAt >= cutoff);
  const severityCounts = effects.reduce(
    (acc, effect) => {
      acc[effect.severity] += 1;
      return acc;
    },
    { mild: 0, moderate: 0, severe: 0 }
  );

  const notes = (input.notes ?? [])
    .filter((note) => note.notes && note.notes.trim().length > 0)
    .filter((note) => Date.parse(`${note.logDate}T12:00:00`) >= cutoff)
    .sort((a, b) => (a.logDate < b.logDate ? 1 : -1))
    .slice(0, 12);

  return {
    title: 'Relatório para consulta',
    subtitle: [
      `Últimos ${input.periodDays} dias`,
      input.medicationName ? `Tratamento: ${input.medicationName}` : null,
      `Emitido em ${formatDateOnly(now)}`,
    ]
      .filter(Boolean)
      .join(' • '),
    sections: [
      {
        title: 'Resumo',
        columns: ['Indicador', 'Valor'],
        rows: [
          ['Peso inicial no período', startWeight != null ? `${startWeight} kg` : '—'],
          ['Peso atual', currentWeight != null ? `${currentWeight} kg` : '—'],
          [
            'Variação de peso',
            weightChange != null ? `${weightChange > 0 ? '+' : ''}${weightChange} kg` : '—',
          ],
          ['Aplicações registradas', applied],
          ['Doses puladas/perdidas', missed],
          ['Adesão', adherence != null ? `${adherence}%` : '—'],
          ['Efeitos registrados', effects.length],
        ],
      },
      {
        title: 'Peso',
        columns: ['Data', 'Peso (kg)'],
        rows: weights.map((point) => [formatDateOnly(point.measuredAt), point.weight]),
      },
      {
        title: 'Medidas corporais (cm)',
        columns: ['Data', 'Cintura', 'Quadril', 'Abdômen', 'Tórax', 'Braço', 'Coxa', 'Pescoço'],
        rows: (input.bodyMeasurements ?? [])
          .filter((m) => m.measuredAt >= cutoff)
          .sort((a, b) => a.measuredAt - b.measuredAt)
          .map((m) => [
            formatDateOnly(m.measuredAt),
            m.waist ?? '—',
            m.hip ?? '—',
            m.abdomen ?? '—',
            m.chest ?? '—',
            m.arm ?? '—',
            m.thigh ?? '—',
            m.neck ?? '—',
          ]),
      },
      {
        title: 'Fases do tratamento',
        columns: ['Fase', 'In\u00edcio', 'Motivo / observa\u00e7\u00e3o'],
        rows: (input.phases ?? [])
          .filter((phase) => phase.startedAt >= cutoff)
          .sort((a, b) => a.startedAt - b.startedAt)
          .map((phase) => {
            const labels: Record<string, string> = { titration: 'Titula\u00e7\u00e3o', maintenance: 'Manuten\u00e7\u00e3o', reduction: 'Redu\u00e7\u00e3o', off: 'Encerrado/p\u00f3s-tratamento' };
            return [labels[phase.phase] ?? phase.phase, formatDateOnly(phase.startedAt), phase.reason ?? ''];
          }),
      },
      {
        title: 'Alimenta\u00e7\u00e3o (prote\u00edna e calorias)',
        columns: ['Data', 'Prote\u00edna (g)', 'Calorias (kcal)'],
        rows: (input.notes ?? [])
          .filter((note) => (note.proteinG != null || note.calories != null) && new Date(note.logDate + 'T12:00:00').getTime() >= cutoff)
          .sort((a, b) => (a.logDate < b.logDate ? -1 : 1))
          .map((note) => [note.logDate.split('-').reverse().join('/'), note.proteinG ?? '\u2014', note.calories ?? '\u2014']),
      },
      {
        title: 'Press\u00e3o e glicemia',
        columns: ['Data', 'Tipo', 'Valor'],
        rows: (input.vitals ?? [])
          .filter((v) => v.measuredAt >= cutoff)
          .sort((a, b) => a.measuredAt - b.measuredAt)
          .map((v) => [
            formatDateOnly(v.measuredAt),
            v.kind === 'pressure' ? 'Press\u00e3o' : 'Glicemia',
            v.kind === 'pressure'
              ? formatPressure(v.systolic, v.diastolic) ?? '\u2014'
              : formatGlucose(v.glucose, (v.unit as GlucoseUnit) ?? 'mg/dL') ?? '\u2014',
          ]),
      },
      {
        title: 'Aplicações',
        columns: ['Data', 'Dose', 'Status'],
        rows: injections.map((injection) => [
          formatDateOnly(injection.administeredAt ?? injection.scheduledAt),
          `${injection.dose} ${injection.doseUnit}`,
          STATUS_LABEL[injection.status] ?? injection.status,
        ]),
      },
      {
        title: 'Efeitos por gravidade',
        columns: ['Gravidade', 'Quantidade'],
        rows: (['mild', 'moderate', 'severe'] as const).map((severity) => [
          SEVERITY_LABEL[severity],
          severityCounts[severity],
        ]),
      },
      {
        title: 'Observações do diário',
        columns: ['Data', 'Observação'],
        rows: notes.map((note) => [note.logDate, note.notes ?? '']),
      },
    ],
  };
}
