'use client';

import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { useRouter } from 'expo-router';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Modal,
  Pressable,
  TouchableOpacity,
  Image,
  ImageSourcePropType,
  useWindowDimensions,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Card,
  Button,
  Input,
  Badge,
  WeightTrendChart,
  WeightJourneyChart,
  MedicationLevelChart,
  AppAlert,
  DateField,
  EmptyState,
  ProgressBar,
  HistoryFooter,
  HistoryMonthHeader,
  useProgressiveList,
} from '@/components/ui';
import { groupByMonth } from '@/utils/history';
import { formatDateOnly, formatDose, formatTimeAgo } from '@/utils/format';
import { formatGlucose, formatPressure, type GlucoseUnit } from '@/utils/vitals';
import {
  useWeightEntries,
  useLatestWeight,
  useCreateWeightEntry,
  useUpdateWeightEntry,
  useDeleteWeightEntry,
  useActiveMedication,
  useInjections,
  useSettings,
  useUpdateSetting,
  useSideEffects,
  useDailyLogs,
  useBodyMeasurements,
  useVitalSigns,
  useTreatmentPhaseHistory,
  useAchievements,
} from '@/hooks';
import { computeAdherenceStreak, normalizeToleranceDays } from '@/utils/adherence';
import { exportReportCsv, exportReportPdf, dateOnly } from '@/utils/export';
import { buildConsultationReport } from '@/utils/consultationReport';
import { buildLevelSeries, isValidHalfLife, levelAt, peakLevel, resolveHalfLifeHours, type DoseEvent } from '@/utils/medicationLevel';
import { filterWeightsByPeriod, pickReferenceWeight, previousWeightChange } from '@/utils/weight';
import { buildTreatmentTimeline, normalizePhase, phaseLabel, postTreatmentWeightChange } from '@/utils/treatmentPhase';
import { forecastGoalDate, goalProgress, validateWeightGoal, weeklyTrend } from '@/utils/weightGoal';
import { themed, useTheme, type ThemeColors } from '@/theme';
import { categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';

const DAY = 24 * 60 * 60 * 1000;

/** Ícones Flaticon (coloridos) usados nos pontos-chave da tela. */
const ICONS = {
  weight: require('../../assets/flaticon/measure.png') as ImageSourcePropType,
  goal: require('../../assets/flaticon/trophy.png') as ImageSourcePropType,
  measures: require('../../assets/flaticon/tape.png') as ImageSourcePropType,
  pressure: require('../../assets/flaticon/pressure.png') as ImageSourcePropType,
  glucose: require('../../assets/flaticon/blood-drop.png') as ImageSourcePropType,
  food: require('../../assets/flaticon/salad.png') as ImageSourcePropType,
  dose: require('../../assets/flaticon/syringe.png') as ImageSourcePropType,
  journey: require('../../assets/flaticon/progress.png') as ImageSourcePropType,
  level: require('../../assets/flaticon/water.png') as ImageSourcePropType,
  body: require('../../assets/flaticon/tape.png') as ImageSourcePropType,
  history: require('../../assets/flaticon/diary.png') as ImageSourcePropType,
  phases: require('../../assets/flaticon/calendar.png') as ImageSourcePropType,
  info: require('../../assets/flaticon/info.png') as ImageSourcePropType,
};

type PeriodValue = 7 | 30 | 90 | 0;
type JourneyValue = 30 | 90 | 180 | 0;
type LevelValue = 30 | 90;

const PERIOD_OPTIONS: { value: PeriodValue; label: string; accessibilityLabel: string }[] = [
  { value: 7, label: '7 dias', accessibilityLabel: 'Últimos 7 dias' },
  { value: 30, label: '30 dias', accessibilityLabel: 'Últimos 30 dias' },
  { value: 90, label: '90 dias', accessibilityLabel: 'Últimos 90 dias' },
  { value: 0, label: 'Tudo', accessibilityLabel: 'Todo o período' },
];

const JOURNEY_OPTIONS: { value: JourneyValue; label: string; accessibilityLabel: string }[] = [
  { value: 30, label: '30d', accessibilityLabel: 'Últimos 30 dias' },
  { value: 90, label: '90d', accessibilityLabel: 'Últimos 90 dias' },
  { value: 180, label: '180d', accessibilityLabel: 'Últimos 180 dias' },
  { value: 0, label: 'Tudo', accessibilityLabel: 'Todo o período' },
];

const LEVEL_OPTIONS: { value: LevelValue; label: string; accessibilityLabel: string }[] = [
  { value: 30, label: '30d', accessibilityLabel: 'Últimos 30 dias' },
  { value: 90, label: '90d', accessibilityLabel: 'Últimos 90 dias' },
];

/** Tom de texto/ícone legível (AA) por categoria, respeitando o tema. */
function toneInk(tone: CategoryTone, colors: ThemeColors, isDark: boolean): string {
  if (!isDark) return categoryInk[tone];
  switch (tone) {
    case 'effect':
    case 'glucose':
      return colors.warningDark;
    case 'mood':
    case 'pressure':
    case 'goal':
      return colors.purple;
    case 'stock':
    case 'money':
      return colors.successDark;
    case 'alert':
      return colors.dangerDark;
    default:
      return colors.primaryDark;
  }
}

export default function ProgressScreen() {
  const { colors, isDark } = useTheme(); // assina mudanças de tema — as cores vêm de themed()
  const { width } = useWindowDimensions();
  const isWide = width >= 1200;
  const isNarrow = width < 600;

  const router = useRouter();
  const { data: entries = [] } = useWeightEntries();
  const { data: latestWeight } = useLatestWeight();
  const { data: activeMed } = useActiveMedication();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: settings } = useSettings();
  const updateSetting = useUpdateSetting();
  const { data: sideEffects = [] } = useSideEffects(activeMed?.id);
  const { data: dailyLogs = [] } = useDailyLogs(180);
  const { data: bodyMeasurements = [] } = useBodyMeasurements();
  const { data: vitalSigns = [] } = useVitalSigns();
  const { data: phaseHistory = [] } = useTreatmentPhaseHistory(activeMed?.id);
  const { data: achievementStates = [] } = useAchievements();
  const unlockedAchievements = useMemo(
    () => achievementStates.filter((item) => item.unlocked).length,
    [achievementStates]
  );
  const adherenceStreak = useMemo(
    () =>
      computeAdherenceStreak(injections, {
        now: Date.now(),
        toleranceDays: normalizeToleranceDays(settings?.adherenceToleranceDays),
      }),
    [injections, settings?.adherenceToleranceDays]
  );
  const weightHistoryPage = useProgressiveList(entries, { pageSize: 6 });
  const groupedWeightHistory = useMemo(
    () => groupByMonth(weightHistoryPage.visibleItems, (entry) => entry.measuredAt),
    [weightHistoryPage.visibleItems]
  );
  const treatmentPhase = normalizePhase(activeMed?.phase);
  const administeredDoses = injections
    .filter((injection) => injection.status === 'administered')
    .map((injection) => ({
      at: injection.administeredAt ?? injection.scheduledAt,
      dose: injection.dose,
      doseUnit: injection.doseUnit,
    }))
    .sort((a, b) => a.at - b.at);
  const lastDoseAt = administeredDoses.length ? administeredDoses[administeredDoses.length - 1].at : null;
  const timeline = buildTreatmentTimeline({
    startDate: activeMed?.startDate ?? 0,
    administered: administeredDoses,
    phaseHistory,
  });
  const postChanges = [7, 30, 90].map((days) => ({
    days,
    change: postTreatmentWeightChange(entries, lastDoseAt, days),
  }));
  const createEntry = useCreateWeightEntry();
  const updateEntry = useUpdateWeightEntry();
  const deleteEntry = useDeleteWeightEntry();

  const [exporting, setExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [levelPeriod, setLevelPeriod] = useState<LevelValue>(30);
  const [journeyDays, setJourneyDays] = useState<JourneyValue>(90);

  const journey = useMemo(() => {
    const since = journeyDays === 0 ? 0 : Date.now() - journeyDays * DAY;
    return {
      weights: entries
        .filter((entry) => entry.measuredAt >= since)
        .sort((a, b) => a.measuredAt - b.measuredAt)
        .map((entry) => ({ date: entry.measuredAt, weight: entry.weight })),
      doses: injections
        .filter(
          (injection) =>
            injection.status === 'administered' &&
            (injection.administeredAt ?? injection.scheduledAt) >= since
        )
        .map((injection) => ({
          date: injection.administeredAt ?? injection.scheduledAt,
          dose: injection.dose,
        }))
        .sort((a, b) => a.date - b.date),
    };
  }, [entries, injections, journeyDays]);
  const [goalVisible, setGoalVisible] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [goalDateInput, setGoalDateInput] = useState<number | null>(null);
  const [weightPeriod, setWeightPeriod] = useState<PeriodValue>(30);
  const [refModalVisible, setRefModalVisible] = useState(false);

  const goalKgRaw = Number(settings?.weightGoalKg);
  const savedGoalKg = Number.isFinite(goalKgRaw) && goalKgRaw > 0 ? goalKgRaw : null;
  const goalDateRaw = Number(settings?.weightGoalDate);
  const savedGoalDate = Number.isFinite(goalDateRaw) && goalDateRaw > 0 ? goalDateRaw : null;
  // Peso de referência: escolha manual > mais próximo da startDate (±14d) > primeiro registro.
  const manualRefId = typeof settings?.weightReferenceId === 'string' ? settings.weightReferenceId : '';
  const referenceEntry = pickReferenceWeight(entries, activeMed?.startDate, manualRefId);
  const referenceWeight = referenceEntry?.weight ?? null;
  const currentWeightValue = latestWeight?.weight ?? null;
  const totalLostKg =
    referenceWeight != null && currentWeightValue != null
      ? Math.round((referenceWeight - currentWeightValue) * 10) / 10
      : null;
  const totalLostPct =
    referenceWeight != null && totalLostKg != null && referenceWeight > 0
      ? Math.round((totalLostKg / referenceWeight) * 1000) / 10
      : null;
  const prevChange = previousWeightChange(entries);
  const weeklyRate = useMemo(() => weeklyTrend(entries), [entries]);
  const chartWeights = filterWeightsByPeriod(entries, weightPeriod === 0 ? null : weightPeriod).map((entry) => ({
    measuredAt: entry.measuredAt,
    weight: entry.weight,
  }));

  const goalPct = goalProgress(referenceWeight, currentWeightValue, savedGoalKg);
  const goalForecast = forecastGoalDate(currentWeightValue, savedGoalKg, weeklyRate);
  const goalRemainingKg =
    currentWeightValue != null && savedGoalKg != null
      ? Math.max(0, Math.round((currentWeightValue - savedGoalKg) * 10) / 10)
      : null;

  // ---- Dados de apoio para o cabeçalho, estatísticas e "Outras visões" ----
  const chartRangeLabel = useMemo(() => {
    if (chartWeights.length === 0) return 'Nenhum registro no período';
    const first = formatDateOnly(chartWeights[0].measuredAt).slice(0, 5);
    const last = formatDateOnly(chartWeights[chartWeights.length - 1].measuredAt).slice(0, 5);
    return chartWeights.length === 1 ? `Registro de ${first}` : `Registros de ${first} a ${last}`;
  }, [chartWeights]);

  const latestMeasurement = useMemo(() => {
    return [...bodyMeasurements].sort((a, b) => b.measuredAt - a.measuredAt)[0] ?? null;
  }, [bodyMeasurements]);

  const lastPressure = useMemo(() => {
    return vitalSigns
      .filter((vital) => vital.kind === 'pressure')
      .sort((a, b) => b.measuredAt - a.measuredAt)[0] ?? null;
  }, [vitalSigns]);

  const lastGlucose = useMemo(() => {
    return vitalSigns
      .filter((vital) => vital.kind === 'glucose')
      .sort((a, b) => b.measuredAt - a.measuredAt)[0] ?? null;
  }, [vitalSigns]);

  const lastProteinLog = useMemo(() => {
    return (
      [...dailyLogs]
        .filter((log) => log.proteinG != null)
        .sort((a, b) => (a.logDate < b.logDate ? 1 : -1))[0] ?? null
    );
  }, [dailyLogs]);

  const lastAdministered = useMemo(() => {
    return (
      [...injections]
        .filter((injection) => injection.status === 'administered')
        .sort((a, b) => (b.administeredAt ?? b.scheduledAt) - (a.administeredAt ?? a.scheduledAt))[0] ?? null
    );
  }, [injections]);

  const measurementSummary = latestMeasurement
    ? latestMeasurement.waist != null
      ? `Cintura · ${formatDose(latestMeasurement.waist, 'cm')}`
      : latestMeasurement.hip != null
      ? `Quadril · ${formatDose(latestMeasurement.hip, 'cm')}`
      : latestMeasurement.abdomen != null
      ? `Abdômen · ${formatDose(latestMeasurement.abdomen, 'cm')}`
      : `Medida · ${formatDateOnly(latestMeasurement.measuredAt).slice(0, 5)}`
    : 'Sem registros';

  const pressureText = lastPressure ? formatPressure(lastPressure.systolic, lastPressure.diastolic) : null;
  const pressureSummary = lastPressure && pressureText
    ? `${pressureText.replace(' mmHg', '')} · ${formatDateOnly(lastPressure.measuredAt).slice(0, 5)}`
    : 'Sem registros';

  const glucoseText = lastGlucose
    ? formatGlucose(lastGlucose.glucose, (lastGlucose.unit as GlucoseUnit) ?? 'mg/dL')
    : null;
  const glucoseSummary = lastGlucose && glucoseText
    ? `${glucoseText} · ${formatDateOnly(lastGlucose.measuredAt).slice(0, 5)}`
    : 'Sem registros';

  const foodSummary =
    lastProteinLog?.proteinG != null ? `${lastProteinLog.proteinG} g de proteína` : 'Sem registros';

  const doseSummary = lastAdministered
    ? `${formatDateOnly(lastAdministered.administeredAt ?? lastAdministered.scheduledAt).slice(0, 5)} · Aplicada`
    : 'Sem registros';

  const otherViews: { key: string; label: string; icon: ImageSourcePropType; tone: CategoryTone; summary: string; href: string }[] = [
    { key: 'medidas', label: 'Medidas', icon: ICONS.measures, tone: 'mood', summary: measurementSummary, href: '/measurements' },
    { key: 'pressao', label: 'Pressão', icon: ICONS.pressure, tone: 'pressure', summary: pressureSummary, href: '/vitals' },
    { key: 'glicemia', label: 'Glicemia', icon: ICONS.glucose, tone: 'glucose', summary: glucoseSummary, href: '/vitals' },
    { key: 'alimentacao', label: 'Alimentação', icon: ICONS.food, tone: 'stock', summary: foodSummary, href: '/food' },
    { key: 'doses', label: 'Doses', icon: ICONS.dose, tone: 'dose', summary: doseSummary, href: '/injections' },
  ];

  // Fases registradas: fase atual do tratamento + fases anteriores anotadas por você.
  const phaseRows = useMemo(() => {
    const rows: { key: string; label: string; detail: string; badge: string; current: boolean }[] = [];
    const history = [...phaseHistory].sort((a, b) => a.startedAt - b.startedAt);
    if (activeMed) {
      const currentPhase = normalizePhase(activeMed.phase);
      const startedAt = activeMed.phaseStartedAt ?? activeMed.startDate;
      rows.push({
        key: 'current',
        label: phaseLabel(currentPhase),
        detail: Number.isFinite(startedAt) ? `Fase atual · desde ${formatDateOnly(startedAt)}` : 'Fase atual',
        badge: 'Atual',
        current: true,
      });
      history
        .filter((row) => !(normalizePhase(row.phase) === currentPhase && row.startedAt === startedAt))
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, 4)
        .forEach((row) => {
          rows.push({
            key: `hist-${row.id ?? row.startedAt}`,
            label: phaseLabel(row.phase),
            detail: `Registrada em ${formatDateOnly(row.startedAt)}`,
            badge: 'Anterior',
            current: false,
          });
        });
    } else {
      history
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, 4)
        .forEach((row) => {
          rows.push({
            key: `hist-${row.id ?? row.startedAt}`,
            label: phaseLabel(row.phase),
            detail: `Registrada em ${formatDateOnly(row.startedAt)}`,
            badge: 'Anterior',
            current: false,
          });
        });
    }
    return rows;
  }, [activeMed, phaseHistory]);

  const saveReference = async (id: string) => {
    try {
      await updateSetting.mutateAsync({ key: 'weightReferenceId', value: id });
      setRefModalVisible(false);
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const openGoalModal = () => {
    setGoalInput(savedGoalKg != null ? String(savedGoalKg).replace('.', ',') : '');
    setGoalDateInput(savedGoalDate);
    setGoalVisible(true);
  };

  const saveGoal = async () => {
    const kg = Number(goalInput.replace(',', '.'));
    const error = validateWeightGoal(kg, goalDateInput);
    if (error) {
      AppAlert.alert('Meta inválida', error);
      return;
    }

    try {
      await updateSetting.mutateAsync({ key: 'weightGoalKg', value: kg });
      await updateSetting.mutateAsync({ key: 'weightGoalDate', value: goalDateInput });
      setGoalVisible(false);
      AppAlert.alert('Salvo', 'Meta de peso atualizada.');
    } catch (errorSave) {
      AppAlert.alert('Erro ao salvar', errorSave instanceof Error ? errorSave.message : 'Tente novamente.');
    }
  };

  const clearGoal = async () => {
    try {
      await updateSetting.mutateAsync({ key: 'weightGoalKg', value: null });
      await updateSetting.mutateAsync({ key: 'weightGoalDate', value: null });
      setGoalVisible(false);
    } catch {
      AppAlert.alert('Erro', 'Não foi possível remover a meta.');
    }
  };

  const levelData = useMemo(() => {
    const overrideRaw = Number(settings?.[`halfLifeOverride:${activeMed?.id ?? ''}`]);
    const halfLife = resolveHalfLifeHours({
      override: Number.isFinite(overrideRaw) && overrideRaw > 0 ? overrideRaw : null,
      medicationHalfLife: activeMed?.halfLifeHours ?? null,
      catalogId: activeMed?.medicationId ?? null,
    });
    const now = Date.now();
    const from = now - levelPeriod * DAY;

    // Todas as aplicações realizadas entram no cálculo (inclusive antigas,
    // que ainda podem ter resíduo no período exibido).
    const doses: DoseEvent[] = injections
      .filter((injection) => injection.status === 'administered')
      .map((injection) => ({
        at: injection.administeredAt ?? injection.scheduledAt,
        amount: injection.dose,
        applied: true,
      }));

    const series = isValidHalfLife(halfLife)
      ? buildLevelSeries(doses, halfLife, from, now, 60)
      : [];

    return {
      halfLife,
      unit: activeMed?.doseUnit ?? 'mg',
      series,
      current: levelAt(doses, halfLife, now),
      peak: peakLevel(series),
    };
  }, [activeMed, injections, levelPeriod, settings]);

  const reportData = () => ({
    title: 'Relatório de Progresso',
    subtitle: [activeMed?.name, activeMed?.currentDose ? `${activeMed.currentDose} ${activeMed.doseUnit}` : null]
      .filter(Boolean)
      .join(' • ') || 'VITRACK — acompanhamento GLP-1',
    sections: [
      {
        title: 'Peso e composição corporal',
        columns: ['Data', 'Peso (kg)', 'IMC', '% Gordura', 'Musc. aparelho (kg)', 'Massa gorda (kg)', 'Massa magra (kg)', 'Musc. esquelética (kg)', 'Aparelho', 'Observações'],
        rows: [...entries]
          .sort((a, b) => a.measuredAt - b.measuredAt)
          .map((e) => [
            dateOnly(e.measuredAt),
            e.weight,
            e.bmi ?? '—',
            e.bodyFat ?? '—',
            e.muscleMass ?? '—',
            e.fatMassKg ?? '—',
            e.leanMassKg ?? '—',
            e.skeletalMuscleKg ?? '—',
            e.device ?? '',
            e.notes ?? '',
          ]),
      },
      {
        title: 'Medidas corporais (cm)',
        columns: ['Data', 'Cintura', 'Quadril', 'Abdômen', 'Tórax', 'Braço', 'Coxa', 'Pescoço', 'Observações'],
        rows: [...bodyMeasurements]
          .sort((a, b) => a.measuredAt - b.measuredAt)
          .map((m) => [
            dateOnly(m.measuredAt),
            m.waist ?? '—',
            m.hip ?? '—',
            m.abdomen ?? '—',
            m.chest ?? '—',
            m.arm ?? '—',
            m.thigh ?? '—',
            m.neck ?? '—',
            m.notes ?? '',
          ]),
      },
      {
        title: 'Alimenta\u00e7\u00e3o (prote\u00edna e calorias)',
        columns: ['Data', 'Prote\u00edna (g)', 'Calorias (kcal)'],
        rows: [...dailyLogs]
          .filter((entry) => entry.proteinG != null || entry.calories != null)
          .sort((a, b) => (a.logDate < b.logDate ? -1 : 1))
          .map((entry) => [entry.logDate.split('-').reverse().join('/'), entry.proteinG ?? '\u2014', entry.calories ?? '\u2014']),
      },
      {
        title: 'Fases do tratamento',
        columns: ['Fase', 'In\u00edcio', 'Motivo / observa\u00e7\u00e3o'],
        rows: phaseHistory.map((row) => [
          phaseLabel(row.phase),
          formatDateOnly(row.startedAt),
          row.reason ?? '',
        ]),
      },
      {
        title: 'Press\u00e3o e glicemia',
        columns: ['Data', 'Tipo', 'Valor', 'Observa\u00e7\u00f5es'],
        rows: [...vitalSigns]
          .sort((a, b) => a.measuredAt - b.measuredAt)
          .map((v) => [
            dateOnly(v.measuredAt),
            v.kind === 'pressure' ? 'Press\u00e3o' : 'Glicemia',
            v.kind === 'pressure'
              ? formatPressure(v.systolic, v.diastolic) ?? '\u2014'
              : formatGlucose(v.glucose, (v.unit as GlucoseUnit) ?? 'mg/dL') ?? '\u2014',
            v.notes ?? '',
          ]),
      },
      {
        title: 'Doses aplicadas',
        columns: ['Data', 'Dose', 'Local', 'Status', 'Observações'],
        rows: injections
          .filter((i) => i.status !== 'pending')
          .sort((a, b) => (a.administeredAt ?? a.scheduledAt) - (b.administeredAt ?? b.scheduledAt))
          .map((i) => [
            dateOnly(i.administeredAt ?? i.scheduledAt),
            `${i.dose} ${i.doseUnit}`,
            i.site ?? '—',
            i.status === 'administered' ? 'Aplicada' : i.status === 'skipped' ? 'Pulada' : 'Perdida',
            i.notes ?? '',
          ]),
      },
    ],
  });

  const handleConsultationReport = async () => {
    setExporting(true);
    setExportFeedback('Gerando relatório de consulta…');
    try {
      const report = buildConsultationReport({
        periodDays: 90,
        medicationName: activeMed?.name ?? null,
        weights: entries.map((entry) => ({ measuredAt: entry.measuredAt, weight: entry.weight })),
        injections: injections.map((injection) => ({
          scheduledAt: injection.scheduledAt,
          administeredAt: injection.administeredAt,
          dose: injection.dose,
          doseUnit: injection.doseUnit,
          status: injection.status ?? 'pending',
        })),
        sideEffects,
        notes: dailyLogs,
        phases: phaseHistory.map((row) => ({ phase: row.phase, startedAt: row.startedAt, reason: row.reason })),
        vitals: vitalSigns.map((v) => ({
          measuredAt: v.measuredAt,
          kind: v.kind as 'pressure' | 'glucose',
          systolic: v.systolic,
          diastolic: v.diastolic,
          glucose: v.glucose,
          unit: v.unit,
        })),
        bodyMeasurements: bodyMeasurements.map((m) => ({
          measuredAt: m.measuredAt,
          waist: m.waist,
          hip: m.hip,
          abdomen: m.abdomen,
          neck: m.neck,
          chest: m.chest,
          arm: m.arm,
          thigh: m.thigh,
        })),
      });
      await exportReportPdf(report);
      setExportFeedback('Relatório de consulta gerado em PDF com os registros dos últimos 90 dias.');
    } catch (error) {
      setExportFeedback(null);
      AppAlert.alert(
        'Não foi possível gerar',
        error instanceof Error ? error.message : 'Tente novamente.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    setExportFeedback('Gerando PDF…');
    try {
      await exportReportPdf(reportData());
      setExportFeedback('PDF gerado neste dispositivo com os seus registros.');
    } catch (error) {
      setExportFeedback(null);
      AppAlert.alert('Não foi possível exportar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    setExportFeedback('Gerando CSV…');
    try {
      await exportReportCsv(reportData());
      setExportFeedback('CSV gerado neste dispositivo com os seus registros.');
    } catch (error) {
      setExportFeedback(null);
      AppAlert.alert('Não foi possível exportar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setExporting(false);
    }
  };

  const [showModal, setShowModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<typeof entries[0] | null>(null);
  const [formData, setFormData] = useState({
    weight: '',
    height: '',
    bodyFat: '',
    muscleMass: '',
    measuredAt: Date.now(),
    notes: '',
  });

  const resetForm = () => {
    setFormData({ weight: '', height: '', bodyFat: '', muscleMass: '', measuredAt: Date.now(), notes: '' });
    setEditingEntry(null);
  };

  const handleSave = async () => {
    if (!formData.weight) {
      AppAlert.alert('Erro', 'Informe o peso');
      return;
    }

    // Aceita vírgula (padrão pt-BR) e ponto; texto inválido vira NaN.
    const toNumber = (v: string) => {
      const n = parseFloat(v.replace(',', '.'));
      return Number.isFinite(n) ? n : NaN;
    };

    const weight = toNumber(formData.weight);
    if (!(weight > 0)) {
      AppAlert.alert('Peso inválido', 'Digite um número, por exemplo 82,4.');
      return;
    }
    const height = formData.height ? toNumber(formData.height) : null;
    const bmi = height && weight ? Math.round((weight / Math.pow(height / 100, 2)) * 10) / 10 : null;

    const payload = {
      weight,
      height,
      bmi,
      bodyFat: formData.bodyFat ? toNumber(formData.bodyFat) : null,
      muscleMass: formData.muscleMass ? toNumber(formData.muscleMass) : null,
      measuredAt: formData.measuredAt,
      source: 'manual' as const,
      notes: formData.notes || null,
    };

    try {
      if (editingEntry) {
        await updateEntry.mutateAsync({ id: editingEntry.id, data: payload });
      } else {
        await createEntry.mutateAsync({
          id: `weight_${Date.now()}`,
          ...payload,
        });
      }
      setShowModal(false);
      resetForm();
    } catch (error) {
      AppAlert.alert('Não foi possível salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const handleDelete = (entry: typeof entries[0]) => {
    AppAlert.alert('Excluir', `Excluir registro de ${formatDose(entry.weight, 'kg')}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', onPress: () => deleteEntry.mutate(entry.id), style: 'destructive' },
    ]);
  };

  const openEditModal = (entry: typeof entries[0]) => {
    setEditingEntry(entry);
    setFormData({
      weight: String(entry.weight),
      height: entry.height ? String(entry.height) : '',
      bodyFat: entry.bodyFat ? String(entry.bodyFat) : '',
      muscleMass: entry.muscleMass ? String(entry.muscleMass) : '',
      measuredAt: entry.measuredAt,
      notes: entry.notes || '',
    });
    setShowModal(true);
  };

  const closeWeightModal = () => {
    setShowModal(false);
    resetForm();
  };

  const viewCols = width < 420 ? 3 : 5;
  const showViewSummary = width >= 460;
  const deltaColor =
    prevChange == null || prevChange.delta === 0
      ? colors.textMuted
      : prevChange.delta < 0
      ? toneInk('stock', colors, isDark)
      : toneInk('alert', colors, isDark);

  return (
    <ScrollView style={[styles.scroll, { backgroundColor: colors.background }]} contentContainerStyle={styles.scrollContent}>
      <View
        style={[
          styles.page,
          { maxWidth: isWide ? 1120 : 760, paddingHorizontal: isNarrow ? 16 : 24, paddingTop: isNarrow ? 20 : 28 },
        ]}
      >
        {/* Cabeçalho */}
        <View style={[styles.pageHead, isNarrow && styles.pageHeadNarrow]}>
          <View style={styles.pageHeadCopy}>
            <Text style={[styles.pageTitle, { color: colors.text }]} accessibilityRole="header">
              Progresso
            </Text>
            <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
              Sua evolução a partir dos registros que você adicionou.
            </Text>
          </View>
          <View style={[styles.headActions, isNarrow && styles.headActionsNarrow]}>
            <Segmented
              options={PERIOD_OPTIONS}
              value={weightPeriod}
              onChange={setWeightPeriod}
              label="Período do gráfico de peso"
              fullWidth={isNarrow}
            />
            <Button
              variant="primary"
              onPress={() => setShowModal(true)}
              leftIcon={<Ionicons name="add" size={18} color="#ffffff" />}
              style={isNarrow ? styles.registerBtnNarrow : undefined}
              accessibilityLabel="Registrar peso"
            >
              Registrar peso
            </Button>
          </View>
        </View>

        {/* Sequência de adesão + atalho para Conquistas */}
        <View style={[styles.progressInsightsRow, isNarrow && styles.progressInsightsRowNarrow]}>
          <View
            style={[styles.progressInsightCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
            accessibilityLabel={`Sequência de adesão: ${adherenceStreak.current} ${
              adherenceStreak.current === 1 ? 'semana seguida' : 'semanas seguidas'
            }`}
          >
            <View style={styles.progressInsightHead}>
              <IconTile source={ICONS.phases} tone="dose" size={34} />
              <Text style={[styles.progressInsightLabel, { color: colors.textMuted }]}>Sequência de adesão</Text>
            </View>
            <Text style={[styles.progressInsightValue, { color: colors.text }]}>
              {adherenceStreak.current} {adherenceStreak.current === 1 ? 'semana' : 'semanas'}
            </Text>
            <Text style={[styles.progressInsightHint, { color: colors.textMuted }]}>
              Semanas seguidas com registro dentro da tolerância configurada.
            </Text>
          </View>
          <View style={[styles.progressInsightCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.progressInsightHead}>
              <IconTile source={ICONS.goal} tone="goal" size={34} />
              <Text style={[styles.progressInsightLabel, { color: colors.textMuted }]}>Conquistas</Text>
            </View>
            <Text style={[styles.progressInsightValue, { color: colors.text }]}>
              {unlockedAchievements} de {achievementStates.length}
            </Text>
            <Text style={[styles.progressInsightHint, { color: colors.textMuted }]}>
              Marcos desbloqueados a partir dos seus registros.
            </Text>
            <Button
              variant="secondary"
              size="small"
              onPress={() => router.push('/achievements' as never)}
              accessibilityLabel="Abrir tela de conquistas"
              style={{ alignSelf: 'flex-start' }}
            >
              Ver conquistas
            </Button>
          </View>
        </View>

        <View style={[styles.grid, !isWide && styles.gridStack]}>
          {/* Coluna principal */}
          <View style={[styles.colMain, isWide && styles.colMainWide]}>
            {/* Gráfico de peso */}
            <SurfaceCard>
              <SectionHeading
                icon={ICONS.weight}
                tone="weight"
                title="Peso (kg)"
                subtitle={chartRangeLabel}
                right={
                  <View style={styles.legend}>
                    <View style={[styles.legendLine, { backgroundColor: colors.primary }]} />
                    <Text style={[styles.legendText, { color: colors.textMuted }]}>Peso registrado por você</Text>
                  </View>
                }
              />

              <View style={[styles.referenceRow, { backgroundColor: isDark ? colors.cardAlt : colors.card }]}>
                <IconTile source={ICONS.weight} tone="weight" size={34} />
                <View style={styles.flex1}>
                  <Text style={[styles.referenceLabel, { color: toneInk('weight', colors, isDark) }]}>
                    Peso de referência
                  </Text>
                  <Text style={[styles.referenceValue, { color: colors.text }]}>
                    {referenceEntry
                      ? `${formatDose(referenceEntry.weight, 'kg')} · ${formatDateOnly(referenceEntry.measuredAt)}`
                      : 'Sem registros'}
                  </Text>
                  <Text style={[styles.referenceHint, { color: colors.textMuted }]}>
                    {manualRefId
                      ? 'Escolhido manualmente'
                      : activeMed
                      ? `Mais próximo do início do tratamento (${formatDateOnly(activeMed.startDate)})`
                      : 'Primeiro registro'}
                  </Text>
                </View>
                {entries.length > 0 && (
                  <Button
                    variant="outline"
                    size="small"
                    onPress={() => setRefModalVisible(true)}
                    accessibilityLabel="Alterar peso de referência"
                  >
                    Alterar
                  </Button>
                )}
              </View>

              {entries.length === 0 ? (
                <EmptyState
                  icon="scale-outline"
                  title="Nenhuma pesagem ainda"
                  description="Registre seu peso para acompanhar a evolução."
                  actionLabel="Registrar peso"
                  onAction={() => setShowModal(true)}
                  tone="weight"
                />
              ) : entries.length === 1 ? (
                <EmptyState
                  icon="analytics-outline"
                  title="Só há uma pesagem"
                  description="Adicione mais um registro para desenhar a linha de evolução."
                  actionLabel="Registrar peso"
                  onAction={() => setShowModal(true)}
                  tone="weight"
                />
              ) : chartWeights.length < 2 ? (
                <EmptyState
                  icon="calendar-outline"
                  title="Poucos pontos neste período"
                  description="Amplie o filtro para ver a linha com seus registros."
                  actionLabel="Ver tudo"
                  onAction={() => setWeightPeriod(0)}
                  tone="weight"
                />
              ) : (
                <WeightTrendChart entries={chartWeights} height={200} goal={savedGoalKg} unit="kg" />
              )}

              {chartWeights.length > 1 && prevChange != null && (
                <Text style={[styles.chartFootnote, { color: colors.textMuted }]}>
                  Última variação: {prevChange.delta > 0 ? '+' : ''}
                  {formatDose(prevChange.delta, 'kg')} vs {formatDateOnly(prevChange.previous.measuredAt)} (
                  {formatTimeAgo(prevChange.previous.measuredAt)})
                </Text>
              )}

              <Text style={[styles.panelNote, { borderTopColor: colors.border, color: colors.textMuted }]}>
                Cada ponto é um peso registrado por você. A linha apenas liga os registros em ordem de data; não é uma
                previsão.
              </Text>
            </SurfaceCard>

            {/* Estatísticas */}
            <View style={styles.statsGrid} accessibilityLabel="Estatísticas do peso">
              <StatTile
                label="Peso atual"
                tone="weight"
                value={currentWeightValue != null ? formatDose(currentWeightValue, 'kg') : '—'}
                meta={
                  prevChange
                    ? `${prevChange.delta > 0 ? '+' : ''}${formatDose(prevChange.delta, 'kg')} vs ${formatDateOnly(
                        prevChange.previous.measuredAt
                      ).slice(0, 5)} (${formatTimeAgo(prevChange.previous.measuredAt)})`
                    : 'Sem registro anterior'
                }
                metaColor={deltaColor}
                icon={<Ionicons name="scale-outline" size={17} color={toneInk('weight', colors, isDark)} />}
              />
              <StatTile
                label="Perda total"
                tone={totalLostKg != null && totalLostKg < 0 ? 'alert' : 'stock'}
                value={
                  totalLostKg != null
                    ? `${formatDose(Math.abs(totalLostKg), 'kg')}${totalLostKg < 0 ? ' (ganho)' : ''}`
                    : '—'
                }
                meta={
                  totalLostPct != null
                    ? `${String(Math.abs(totalLostPct)).replace('.', ',')}% do peso de referência`
                    : 'Sem registros suficientes'
                }
                icon={
                  <Ionicons
                    name={totalLostKg != null && totalLostKg < 0 ? 'trending-up-outline' : 'trending-down-outline'}
                    size={17}
                    color={toneInk(totalLostKg != null && totalLostKg < 0 ? 'alert' : 'stock', colors, isDark)}
                  />
                }
              />
              <StatTile
                label="Média semanal"
                tone="dose"
                value={weeklyRate != null ? `${weeklyRate > 0 ? '+' : ''}${formatDose(weeklyRate, 'kg')}` : '—'}
                meta={
                  weeklyRate != null
                    ? 'Ritmo médio recente (4 semanas)'
                    : 'Precisa de registros em pelo menos 7 dias'
                }
                icon={<Ionicons name="pulse-outline" size={17} color={toneInk('dose', colors, isDark)} />}
              />
              <StatTile
                label="IMC"
                tone="effect"
                value={latestWeight?.bmi ? latestWeight.bmi.toFixed(1).replace('.', ',') : '—'}
                meta="Calculado com seu último peso e altura"
                icon={<Ionicons name="body-outline" size={17} color={toneInk('effect', colors, isDark)} />}
              />
            </View>

            {/* Outras visões */}
            <Card style={styles.viewsPanel} padding={isNarrow ? 14 : 18}>
              <View style={styles.panelTitleRow}>
                <Text style={[styles.panelTitle, { color: colors.text }]} accessibilityRole="header">
                  Outras visões
                </Text>
                <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>Registros complementares</Text>
              </View>
              <View style={styles.viewsGrid}>
                {otherViews.map((view) => (
                  <Pressable
                    key={view.key}
                    onPress={() => router.push(view.href as never)}
                    style={({ pressed }) => [
                      styles.viewLink,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                      { flexBasis: viewCols === 5 ? '16.5%' : '29%' },
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Abrir ${view.label}. ${view.summary}`}
                  >
                    <IconTile source={view.icon} tone={view.tone} size={34} />
                    <Text style={[styles.viewLinkLabel, { color: colors.text }]} numberOfLines={1}>
                      {view.label}
                    </Text>
                    {showViewSummary ? (
                      <Text style={[styles.viewLinkMeta, { color: colors.textMuted }]} numberOfLines={1}>
                        {view.summary}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            </Card>

            {/* Jornada: peso + doses */}
            <SurfaceCard>
              <SectionHeading
                icon={ICONS.journey}
                tone="dose"
                title="Peso + doses"
                subtitle="Peso registrado e aplicações no mesmo período"
                right={
                  <Segmented
                    options={JOURNEY_OPTIONS}
                    value={journeyDays}
                    onChange={setJourneyDays}
                    label="Período do gráfico de peso e doses"
                  />
                }
              />
              {journey.weights.length > 1 ? (
                <WeightJourneyChart
                  weights={journey.weights}
                  doses={journey.doses}
                  doseUnit={activeMed?.doseUnit ?? 'mg'}
                  goal={savedGoalKg}
                  height={210}
                />
              ) : (
                <EmptyState
                  icon="trending-up-outline"
                  title={entries.length >= 2 ? 'Sem dados neste período' : 'Ainda faltam pesagens'}
                  description={
                    entries.length >= 2
                      ? 'Amplie o filtro para incluir registros mais antigos.'
                      : 'Registre pelo menos duas pesagens para ver a jornada.'
                  }
                  actionLabel={
                    entries.length >= 2 && journeyDays !== 0
                      ? 'Ver tudo'
                      : entries.length < 2
                      ? 'Registrar peso'
                      : undefined
                  }
                  onAction={
                    entries.length >= 2 && journeyDays !== 0
                      ? () => setJourneyDays(0)
                      : entries.length < 2
                      ? () => setShowModal(true)
                      : undefined
                  }
                  tone="dose"
                />
              )}
            </SurfaceCard>

            {/* Nível estimado do medicamento */}
            <SurfaceCard>
              <SectionHeading
                icon={ICONS.level}
                tone="pressure"
                title="Nível estimado"
                subtitle="Curva estimada pela meia-vida — não é medição"
                right={
                  <Segmented
                    options={LEVEL_OPTIONS}
                    value={levelPeriod}
                    onChange={setLevelPeriod}
                    label="Período da curva de nível estimado"
                  />
                }
              />
              {!isValidHalfLife(levelData.halfLife) ? (
                <View style={styles.chartEmpty}>
                  <IconTile source={ICONS.level} tone="pressure" size={46} />
                  <Text style={[styles.chartEmptyTitle, { color: colors.text }]}>Curva indisponível</Text>
                  <Text style={[styles.chartEmptyDesc, { color: colors.textMuted }]}>
                    Este medicamento não tem meia-vida cadastrada. Você pode informar a meia-vida em Ajustes → Adesão e
                    referências. É apenas uma estimativa, não uma medição.
                  </Text>
                </View>
              ) : levelData.series.length === 0 || levelData.peak === 0 ? (
                <View style={styles.chartEmpty}>
                  <IconTile source={ICONS.level} tone="pressure" size={46} />
                  <Text style={[styles.chartEmptyTitle, { color: colors.text }]}>Sem aplicações no período</Text>
                  <Text style={[styles.chartEmptyDesc, { color: colors.textMuted }]}>
                    Registre uma aplicação para ver a curva estimada de nível.
                  </Text>
                </View>
              ) : (
                <MedicationLevelChart points={levelData.series} unit={levelData.unit} height={150} />
              )}
            </SurfaceCard>

            {/* Composição corporal */}
            {(latestWeight?.bodyFat || latestWeight?.muscleMass) && (
              <View style={styles.sectionBlock}>
                <SectionHeading
                  icon={ICONS.body}
                  tone="mood"
                  title="Composição corporal"
                  subtitle="Do último registro de peso"
                />
                <View style={styles.statsGrid}>
                  {latestWeight?.bodyFat ? (
                    <StatTile
                      label="% Gordura"
                      tone="effect"
                      value={`${latestWeight.bodyFat}%`}
                      meta="Último registro"
                      icon={<Ionicons name="flame-outline" size={17} color={toneInk('effect', colors, isDark)} />}
                    />
                  ) : null}
                  {latestWeight?.muscleMass ? (
                    <StatTile
                      label="Massa muscular"
                      tone="mood"
                      value={`${latestWeight.muscleMass} kg`}
                      meta="Último registro"
                      icon={<Ionicons name="barbell-outline" size={17} color={toneInk('mood', colors, isDark)} />}
                    />
                  ) : null}
                </View>
              </View>
            )}

            {/* Histórico */}
            <View style={styles.sectionBlock}>
              <SectionHeading
                icon={ICONS.history}
                tone="calendar"
                title={`Histórico (${entries.length})`}
                subtitle="Mais recentes primeiro"
              />
              {entries.length === 0 ? (
                <Card style={styles.emptyCard} tone="weight">
                  <IconTile source={ICONS.weight} tone="weight" size={48} />
                  <Text style={[styles.emptyText, { color: colors.text }]}>Nenhum registro de peso</Text>
                  <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
                    Toque em “Registrar peso” para começar
                  </Text>
                </Card>
              ) : (
                <>
                  {groupedWeightHistory.map((group) => (
                    <View key={group.key} style={styles.historyGroup}>
                      <HistoryMonthHeader label={group.label} count={group.items.length} tone="weight" />
                      <View style={styles.list}>
                        {group.items.map((entry) => (
                          <View
                            key={entry.id}
                            style={[styles.entryCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                          >
                            <View style={styles.entryRow}>
                              <View style={styles.entryDate}>
                                <Text style={[styles.entryDay, { color: colors.text }]}>
                                  {new Date(entry.measuredAt).getDate()}
                                </Text>
                                <Text style={[styles.entryMonth, { color: colors.textMuted }]}>
                                  {new Date(entry.measuredAt).toLocaleDateString('pt-BR', { month: 'short' })}
                                </Text>
                              </View>
                              <View style={styles.entryInfo}>
                                <View style={styles.entryMain}>
                                  <Text style={[styles.entryWeight, { color: colors.text }]}>
                                    {formatDose(entry.weight, 'kg')}
                                  </Text>
                                  {entry.bmi && (
                                    <Text style={[styles.entryBMI, { color: colors.textMuted }]}>IMC: {entry.bmi}</Text>
                                  )}
                                </View>
                                {(entry.bodyFat || entry.muscleMass) && (
                                  <View style={styles.entryMeta}>
                                    {entry.bodyFat && (
                                      <Badge variant="default" size="small">
                                        {entry.bodyFat}% gordura
                                      </Badge>
                                    )}
                                    {entry.muscleMass && (
                                      <Badge variant="default" size="small">
                                        {entry.muscleMass} kg músculo
                                      </Badge>
                                    )}
                                  </View>
                                )}
                                {entry.notes && (
                                  <Text style={[styles.entryNotes, { color: colors.textBody }]}>{entry.notes}</Text>
                                )}
                              </View>
                              <View style={styles.entryActions}>
                                <RowIconButton
                                  name="create-outline"
                                  color={toneInk('dose', colors, isDark)}
                                  onPress={() => openEditModal(entry)}
                                  label="Editar registro de peso"
                                />
                                <RowIconButton
                                  name="trash-outline"
                                  color={toneInk('alert', colors, isDark)}
                                  onPress={() => handleDelete(entry)}
                                  label="Excluir registro de peso"
                                />
                              </View>
                            </View>
                          </View>
                        ))}
                      </View>
                    </View>
                  ))}
                  <HistoryFooter
                    shown={weightHistoryPage.shownCount}
                    total={weightHistoryPage.total}
                    onShowMore={weightHistoryPage.showMore}
                    onCollapse={weightHistoryPage.collapse}
                    pageSize={6}
                  />
                </>
              )}
            </View>
          </View>

          {/* Coluna lateral */}
          <View style={[styles.colSide, isWide && styles.colSideWide]}>
            {/* Meta de peso */}
            <SurfaceCard>
              <View style={styles.goalHead}>
                <IconTile source={ICONS.goal} tone="effect" size={40} />
                <View style={styles.flex1}>
                  <Text style={[styles.panelTitle, { color: colors.text }]} accessibilityRole="header">
                    Meta de peso
                  </Text>
                  <View
                    style={[
                      styles.pill,
                      { backgroundColor: isDark ? colors.cardAlt : '#e9edf3', alignSelf: 'flex-start' },
                    ]}
                  >
                    <Text style={[styles.pillText, { color: colors.textBody }]}>Definida por você</Text>
                  </View>
                </View>
                {savedGoalKg != null && (
                  <Button
                    variant="secondary"
                    size="small"
                    onPress={openGoalModal}
                    accessibilityLabel="Editar meta de peso"
                  >
                    Editar
                  </Button>
                )}
              </View>

              {savedGoalKg == null ? (
                <View style={styles.goalEmpty}>
                  <Text style={[styles.goalEmptyText, { color: colors.textBody }]}>
                    Nenhuma meta definida. Você pode definir um peso-alvo pessoal para comparar com os seus próprios
                    registros.
                  </Text>
                  <Button variant="primary" size="small" onPress={openGoalModal}>
                    Definir meta
                  </Button>
                </View>
              ) : (
                <>
                  <View style={styles.goalValues}>
                    <View style={styles.flex1}>
                      <Text style={[styles.goalLabel, { color: colors.textMuted }]}>META</Text>
                      <Text style={[styles.goalBig, { color: colors.text }]}>{formatDose(savedGoalKg, 'kg')}</Text>
                      {savedGoalDate != null && (
                        <Text style={[styles.goalMeta, { color: colors.textMuted }]}>
                          até {formatDateOnly(savedGoalDate)}
                        </Text>
                      )}
                    </View>
                    <View style={styles.goalRemaining}>
                      <Text style={[styles.goalLabel, { color: colors.textMuted }]}>FALTAM</Text>
                      <Text style={[styles.goalRemainingValue, { color: toneInk('goal', colors, isDark) }]}>
                        {goalRemainingKg != null ? formatDose(goalRemainingKg, 'kg') : '—'}
                      </Text>
                    </View>
                  </View>

                  <ProgressBar
                    value={(goalPct ?? 0) / 100}
                    height={9}
                    color={colors.primary}
                    trackColor={isDark ? colors.cardPressed : '#e4eaf2'}
                    accessibilityLabel="Progresso da meta de peso definida por você"
                  />
                  <View style={styles.goalFoot}>
                    <Text style={[styles.goalFootText, { color: colors.textMuted }]}>
                      <Text style={[styles.goalFootStrong, { color: colors.textSecondary }]}>
                        {goalPct != null ? `${goalPct}%` : '—'}
                      </Text>{' '}
                      da meta
                    </Text>
                    <Text style={[styles.goalFootText, { color: colors.textMuted }]}>
                      {referenceWeight != null ? formatDose(referenceWeight, 'kg') : '—'} → {formatDose(savedGoalKg, 'kg')}
                    </Text>
                  </View>

                  <View style={[styles.goalFacts, { borderTopColor: colors.border }]}>
                    <Text style={[styles.goalMetaStrong, { color: colors.textBody }]}>
                      Peso de referência: {referenceWeight != null ? formatDose(referenceWeight, 'kg') : '—'}
                    </Text>
                    <Text style={[styles.goalMetaStrong, { color: colors.textBody }]}>
                      Peso atual: {currentWeightValue != null ? formatDose(currentWeightValue, 'kg') : '—'}
                    </Text>
                    {goalForecast != null ? (
                      <Text style={[styles.goalMetaStrong, { color: colors.textBody }]}>
                        Previsão: {formatDateOnly(goalForecast)}
                      </Text>
                    ) : (
                      <Text style={[styles.goalMetaStrong, { color: colors.textBody }]}>
                        Sem dados suficientes para prever uma data.
                      </Text>
                    )}
                    <Text style={[styles.goalNote, { color: colors.textMuted }]}>
                      Previsão matemática baseada nos seus registros; não é promessa nem orientação médica.
                    </Text>
                  </View>
                </>
              )}

              <Text style={[styles.panelNote, { borderTopColor: colors.border, color: colors.textMuted }]}>
                A meta foi definida por você. O VITRACK apenas compara o peso atual
                {currentWeightValue != null
                  ? ` (${formatDose(currentWeightValue, 'kg')}${
                      latestWeight ? ` em ${formatDateOnly(latestWeight.measuredAt).slice(0, 5)}` : ''
                    })`
                  : ''}{' '}
                aos seus próprios registros; não é diagnóstico nem recomendação.
              </Text>
            </SurfaceCard>

            {/* Fases do tratamento */}
            <SurfaceCard>
              <SectionHeading
                icon={ICONS.phases}
                tone="pressure"
                title="Fases do tratamento"
                subtitle="Histórico resumido"
              />
              {phaseRows.length === 0 ? (
                <Text style={[styles.phaseEmpty, { color: colors.textBody }]}>
                  Nenhuma fase registrada. As fases são anotações suas, definidas em Ajustes.
                </Text>
              ) : (
                <View style={styles.phaseList}>
                  {phaseRows.map((row, index) => (
                    <View key={row.key} style={styles.phaseRow}>
                      {index < phaseRows.length - 1 && (
                        <View style={[styles.phaseConnector, { backgroundColor: colors.borderStrong }]} />
                      )}
                      <View
                        style={[
                          styles.phaseDot,
                          {
                            borderColor: row.current ? toneInk('stock', colors, isDark) : colors.borderStrong,
                            backgroundColor: row.current ? toneInk('stock', colors, isDark) : colors.surface,
                          },
                        ]}
                      />
                      <View style={styles.flex1}>
                        <Text style={[styles.phaseName, { color: colors.text }]}>{row.label}</Text>
                        <Text style={[styles.phaseMeta, { color: colors.textMuted }]}>{row.detail}</Text>
                      </View>
                      <View
                        style={[
                          styles.badgePill,
                          {
                            backgroundColor: row.current
                              ? categoryTintFor('stock', isDark)
                              : isDark
                              ? colors.cardAlt
                              : '#e9edf3',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgePillText,
                            { color: row.current ? toneInk('stock', colors, isDark) : colors.textBody },
                          ]}
                        >
                          {row.badge}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {activeMed && timeline.length > 0 ? (
                <>
                  <Text style={[styles.subPanelLabel, { color: colors.textBody, borderTopColor: colors.border }]}>
                    Linha do tempo do tratamento
                  </Text>
                  {timeline.slice(-8).map((item, index) => (
                    <View key={`${item.at}-${item.kind}-${index}`} style={styles.timelineRow}>
                      <View
                        style={[
                          styles.timelineDot,
                          {
                            backgroundColor:
                              item.kind === 'phase'
                                ? toneInk('mood', colors, isDark)
                                : item.kind === 'lastDose'
                                ? toneInk('stock', colors, isDark)
                                : toneInk('dose', colors, isDark),
                          },
                        ]}
                      />
                      <View style={styles.flex1}>
                        <Text style={[styles.timelineItemTitle, { color: colors.text }]}>{item.title}</Text>
                        {item.detail ? (
                          <Text style={[styles.timelineItemDetail, { color: colors.textMuted }]}>{item.detail}</Text>
                        ) : null}
                      </View>
                      <Text style={[styles.timelineDate, { color: colors.textMuted }]}>
                        {formatDateOnly(item.at).slice(0, 5)}
                      </Text>
                    </View>
                  ))}
                </>
              ) : null}

              <Text style={[styles.panelNote, { borderTopColor: colors.border, color: colors.textMuted }]}>
                As fases são anotações suas para organizar o acompanhamento. Elas não indicam dose, ajuste ou conduta
                clínica.
              </Text>
            </SurfaceCard>

            {/* Pós-tratamento (descritivo) */}
            {treatmentPhase === 'off' && (
              <SurfaceCard>
                <SectionHeading
                  icon={ICONS.phases}
                  tone="diary"
                  title="Pós-tratamento (descritivo)"
                  subtitle="Variação de peso desde a última dose, sem interpretação clínica"
                />
                <Text style={[styles.referenceHint, { color: colors.textBody }]}>
                  {lastDoseAt
                    ? `Última dose: ${formatDateOnly(lastDoseAt)}. Variação de peso desde a última dose, sem interpretação clínica.`
                    : 'Nenhuma dose registrada até o momento.'}
                </Text>
                <View style={styles.postRow}>
                  {postChanges.map(({ days, change }) => (
                    <View
                      key={days}
                      style={[styles.postBox, { backgroundColor: isDark ? colors.cardAlt : colors.card }]}
                    >
                      <Text style={[styles.postDays, { color: colors.textMuted }]}>{days} dias</Text>
                      <Text style={[styles.postValue, { color: colors.text }]}>
                        {change ? `${change.deltaKg > 0 ? '+' : ''}${formatDose(change.deltaKg, 'kg')}` : '—'}
                      </Text>
                      <Text style={[styles.postHint, { color: colors.textMuted }]}>
                        {change
                          ? `${formatDateOnly(change.fromAt).slice(0, 5)} → ${formatDateOnly(change.toAt).slice(0, 5)}`
                          : 'sem pesagens na janela'}
                      </Text>
                    </View>
                  ))}
                </View>
              </SurfaceCard>
            )}

            {/* Exportar */}
            <SurfaceCard>
              <SectionHeading title="Exportar" subtitle="Para planilhas ou consulta" />
              <View style={styles.exportGrid}>
                <Button
                  variant="outline"
                  disabled={exporting}
                  onPress={handleExportPdf}
                  style={styles.exportBtn}
                  leftIcon={<Ionicons name="download-outline" size={17} color={colors.primary} />}
                  accessibilityLabel="Exportar PDF"
                >
                  Exportar PDF
                </Button>
                <Button
                  variant="outline"
                  disabled={exporting}
                  onPress={handleExportCsv}
                  style={styles.exportBtn}
                  leftIcon={<Ionicons name="grid-outline" size={17} color={colors.primary} />}
                  accessibilityLabel="Exportar CSV"
                >
                  Exportar CSV
                </Button>
              </View>
              <Button
                variant="primary"
                fullWidth
                disabled={exporting}
                onPress={handleConsultationReport}
                style={styles.exportReportBtn}
                leftIcon={<Ionicons name="document-text-outline" size={17} color="#ffffff" />}
                accessibilityLabel="Gerar relatório de consulta em PDF"
              >
                Relatório de consulta
              </Button>
              {exportFeedback ? (
                <View
                  style={[
                    styles.exportFeedback,
                    { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
                  ]}
                >
                  <Text
                    style={[styles.exportFeedbackText, { color: colors.textBody }]}
                    accessibilityLiveRegion="polite"
                    role="status"
                  >
                    {exportFeedback}
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.panelNote, { borderTopColor: colors.border, color: colors.textMuted }]}>
                O relatório de consulta reúne os registros que você escolher em um documento para levar a uma consulta. O
                VITRACK não interpreta os dados nem faz recomendações.
              </Text>
            </SurfaceCard>
          </View>
        </View>

        {/* Nota de privacidade / registro pessoal */}
        <View
          style={[
            styles.infoNote,
            { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
          ]}
          accessibilityRole="text"
        >
          <Image source={ICONS.info} style={styles.infoNoteIcon} resizeMode="contain" alt="" />
          <Text style={[styles.infoNoteText, { color: colors.textBody }]}>
            <Text style={[styles.infoNoteStrong, { color: colors.text }]}>Registro pessoal, sem interpretação clínica.</Text>{' '}
            Os gráficos, médias, metas e fases apenas organizam os dados que você registrou. Eles não são diagnóstico,
            não avaliam o efeito de nenhum medicamento e não orientam tratamento. Leve suas dúvidas a um profissional de
            saúde.
          </Text>
        </View>

        <Text style={[styles.credits, { color: colors.textMuted }]}>
          Ícones: Designed by Flat Icons, Magnific, Flat-icons-com, bqlqn and Royyan Wijaya from Flaticon
          (www.flaticon.com).
        </Text>

        {/* ------------------------------- Modais ------------------------------- */}
        <Modal visible={showModal} animationType="slide" transparent onRequestClose={closeWeightModal}>
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeWeightModal} accessibilityLabel="Fechar" />
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                  {editingEntry ? 'Editar Peso' : 'Registrar Peso'}
                </Text>
                <ModalCloseButton onPress={closeWeightModal} />
              </View>

              <ScrollView
                style={styles.modalScroll}
                contentContainerStyle={styles.modalBody}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.formRow}>
                  <Input
                    label="Peso (kg) *"
                    value={formData.weight}
                    onChangeText={(v) => setFormData({ ...formData, weight: v })}
                    placeholder="Ex.: 75,5"
                    keyboardType="decimal-pad"
                    style={styles.formField}
                  />
                  <Input
                    label="Altura (cm)"
                    value={formData.height}
                    onChangeText={(v) => setFormData({ ...formData, height: v })}
                    placeholder="Ex.: 175"
                    keyboardType="numeric"
                    style={styles.formField}
                  />
                </View>

                <View style={styles.formRow}>
                  <Input
                    label="% Gordura"
                    value={formData.bodyFat}
                    onChangeText={(v) => setFormData({ ...formData, bodyFat: v })}
                    placeholder="Ex.: 25"
                    keyboardType="decimal-pad"
                    style={styles.formField}
                  />
                  <Input
                    label="Massa Muscular (kg)"
                    value={formData.muscleMass}
                    onChangeText={(v) => setFormData({ ...formData, muscleMass: v })}
                    placeholder="Ex.: 55"
                    keyboardType="decimal-pad"
                    style={styles.formField}
                  />
                </View>

                <DateField
                  label="Data"
                  value={formData.measuredAt}
                  onChange={(ms) => setFormData({ ...formData, measuredAt: ms })}
                />

                <Input
                  label="Observações"
                  value={formData.notes}
                  onChangeText={(v) => setFormData({ ...formData, notes: v })}
                  placeholder="Como você se sente, notas..."
                  multiline
                  numberOfLines={3}
                />
              </ScrollView>

              <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
                <Button variant="outline" onPress={closeWeightModal}>
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  onPress={handleSave}
                  loading={createEntry.isPending || updateEntry.isPending}
                >
                  {editingEntry ? 'Salvar' : 'Registrar'}
                </Button>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={goalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setGoalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setGoalVisible(false)}
              accessibilityLabel="Fechar"
            />
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                  Meta de peso
                </Text>
                <ModalCloseButton onPress={() => setGoalVisible(false)} />
              </View>
              <ScrollView
                style={styles.modalScroll}
                contentContainerStyle={styles.modalBody}
                keyboardShouldPersistTaps="handled"
              >
                <Input
                  label="Peso-alvo (kg)"
                  value={goalInput}
                  onChangeText={setGoalInput}
                  placeholder="Ex.: 72,5"
                  keyboardType="decimal-pad"
                />
                <DateField
                  label="Data-alvo (opcional)"
                  value={goalDateInput}
                  onChange={(ms) => setGoalDateInput(ms)}
                />
                <Text style={[styles.goalNote, { color: colors.textMuted }]}>
                  A meta é um alvo pessoal definido por você e não substitui orientação médica. O app apenas compara seus
                  registros.
                </Text>
              </ScrollView>
              <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
                {savedGoalKg != null && (
                  <Button variant="ghost" onPress={clearGoal}>
                    Remover meta
                  </Button>
                )}
                <Button variant="outline" onPress={() => setGoalVisible(false)}>
                  Cancelar
                </Button>
                <Button variant="primary" onPress={saveGoal} loading={updateSetting.isPending}>
                  Salvar
                </Button>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={refModalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setRefModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setRefModalVisible(false)}
              accessibilityLabel="Fechar"
            />
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                  Peso de referência
                </Text>
                <ModalCloseButton onPress={() => setRefModalVisible(false)} />
              </View>
              <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
                <Text style={[styles.goalNote, { color: colors.textMuted }]}>
                  Escolha qual pesagem representa o início do seu acompanhamento. A variação total e a meta passam a usar
                  esse registro.
                </Text>
                <TouchableOpacity
                  style={[
                    styles.refOption,
                    { backgroundColor: isDark ? colors.card : colors.card, borderColor: 'transparent' },
                    !manualRefId && {
                      borderColor: colors.primary,
                      backgroundColor: colors.primarySoft,
                    },
                  ]}
                  onPress={() => saveReference('')}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !manualRefId }}
                >
                  <View style={styles.flex1}>
                    <Text style={[styles.refOptionTitle, { color: colors.text }]}>Automático</Text>
                    <Text style={[styles.refOptionHint, { color: colors.textBody }]}>
                      Mais próximo do início do tratamento (±14 dias) ou o primeiro registro
                    </Text>
                  </View>
                  {!manualRefId && (
                    <Ionicons name="checkmark-circle" size={22} color={toneInk('dose', colors, isDark)} />
                  )}
                </TouchableOpacity>
                {[...entries]
                  .sort((a, b) => a.measuredAt - b.measuredAt)
                  .map((entry) => {
                    const active = manualRefId === entry.id;
                    return (
                      <TouchableOpacity
                        key={entry.id}
                        style={[
                          styles.refOption,
                          { backgroundColor: colors.card, borderColor: 'transparent' },
                          active && { borderColor: colors.primary, backgroundColor: colors.primarySoft },
                        ]}
                        onPress={() => saveReference(entry.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${formatDose(entry.weight, 'kg')}, ${formatDateOnly(entry.measuredAt)}`}
                      >
                        <View style={styles.flex1}>
                          <Text style={[styles.refOptionTitle, { color: colors.text }]}>
                            {formatDose(entry.weight, 'kg')}
                          </Text>
                          <Text style={[styles.refOptionHint, { color: colors.textBody }]}>
                            {formatDateOnly(entry.measuredAt)}
                          </Text>
                        </View>
                        {active && <Ionicons name="checkmark-circle" size={22} color={toneInk('dose', colors, isDark)} />}
                      </TouchableOpacity>
                    );
                  })}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Componentes auxiliares da tela
// ---------------------------------------------------------------------------

function IconTile({ source, tone, size = 38 }: { source: ImageSourcePropType; tone: CategoryTone; size?: number }) {
  const { isDark } = useTheme();
  const glyph = Math.round(size * 0.72);
  return (
    <View
      style={[
        styles.iconTile,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          backgroundColor: categoryTintFor(tone, isDark),
        },
      ]}
    >
      <Image
        source={source}
        style={{ width: glyph, height: glyph }}
        resizeMode="contain"
        alt=""
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    </View>
  );
}

function SurfaceCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 600;
  return (
    <View
      style={[
        styles.surfaceCard,
        { backgroundColor: colors.surface, borderColor: colors.border, padding: compact ? 14 : 18 },
        style,
      ]}
    >
      {children}
    </View>
  );
}

function SectionHeading({
  icon,
  tone = 'dose',
  title,
  subtitle,
  right,
}: {
  icon?: ImageSourcePropType;
  tone?: CategoryTone;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHead}>
      <View style={styles.sectionHeadCopy}>
        {icon ? <IconTile source={icon} tone={tone} size={36} /> : null}
        <View style={styles.flex1}>
          <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? <Text style={[styles.sectionSubtitle, { color: colors.textMuted }]}>{subtitle}</Text> : null}
        </View>
      </View>
      {right ? <View style={styles.sectionHeadRight}>{right}</View> : null}
    </View>
  );
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  fullWidth = false,
}: {
  options: { value: T; label: string; accessibilityLabel?: string }[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  fullWidth?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const activeBg = isDark ? colors.primary : colors.primaryDark;
  const activeText = isDark ? colors.background : '#ffffff';
  return (
    <View
      style={[
        styles.segmented,
        { backgroundColor: isDark ? colors.cardAlt : '#e9eef5' },
        fullWidth && styles.segmentedFull,
      ]}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.segBtn,
              fullWidth && styles.segBtnFull,
              active && { backgroundColor: activeBg },
              pressed && !active && styles.pressedSoft,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, selected: active }}
            accessibilityLabel={option.accessibilityLabel ?? option.label}
          >
            <Text
              style={[
                styles.segBtnText,
                { color: active ? activeText : colors.textMuted },
                active && styles.segBtnTextActive,
              ]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function StatTile({
  label,
  value,
  meta,
  metaColor,
  icon,
  tone,
}: {
  label: string;
  value: string;
  meta: string;
  metaColor?: string;
  icon: ReactNode;
  tone: CategoryTone;
}) {
  const { colors, isDark } = useTheme();
  return (
    <Card style={styles.statTile}>
      <View style={styles.statTileHead}>
        <Text style={[styles.statTileLabel, { color: colors.textMuted }]} numberOfLines={1}>
          {label}
        </Text>
        <View style={[styles.statTileIcon, { backgroundColor: categoryTintFor(tone, isDark) }]}>{icon}</View>
      </View>
      <Text style={[styles.statTileValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.statTileMeta, { color: metaColor ?? colors.textMuted }]}>{meta}</Text>
    </Card>
  );
}

function RowIconButton({
  name,
  color,
  onPress,
  label,
}: {
  name: ComponentProps<typeof Ionicons>['name'];
  color: string;
  onPress: () => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.rowIconBtn,
        { backgroundColor: colors.surface, borderColor: colors.border },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
    >
      <Ionicons name={name} size={18} color={color} />
    </Pressable>
  );
}

function ModalCloseButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.modalClose, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel="Fechar"
      hitSlop={8}
    >
      <Ionicons name="close" size={22} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f4f5f7' },
  scrollContent: { flexGrow: 1 },
  page: { width: '100%', alignSelf: 'center', paddingBottom: 96, gap: 16 },

  // Cabeçalho da página
  pageHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 2,
  },
  pageHeadNarrow: { flexDirection: 'column', alignItems: 'stretch' },
  pageHeadCopy: { flexShrink: 1, minWidth: 200 },
  pageTitle: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6, color: '#14243b' },
  pageSubtitle: { fontSize: 13.5, lineHeight: 20, color: '#52657e', marginTop: 4 },
  headActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  headActionsNarrow: { width: '100%', flexDirection: 'column', alignItems: 'stretch' },
  registerBtnNarrow: { width: '100%' },

  // Grade principal
  progressInsightsRow: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  progressInsightsRowNarrow: { flexDirection: 'column' },
  progressInsightCard: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 18, padding: 14, gap: 4 },
  progressInsightHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressInsightLabel: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.3 },
  progressInsightValue: { fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.4, marginTop: 2 },
  progressInsightHint: { fontSize: 11.5, lineHeight: 16, fontWeight: '600', marginBottom: 2 },
  grid: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  gridStack: { flexDirection: 'column', alignItems: 'stretch' },
  colMain: { minWidth: 0, gap: 16 },
  colMainWide: { flex: 1.42 },
  colSide: { minWidth: 0, gap: 16 },
  colSideWide: { flex: 0.78 },
  sectionBlock: { gap: 10 },
  flex1: { flex: 1, minWidth: 0 },

  // Painéis
  surfaceCard: { borderRadius: 18, borderWidth: 1, gap: 12, overflow: 'hidden' },
  sectionHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionHeadCopy: { flexDirection: 'row', alignItems: 'center', gap: 10, flexGrow: 1, flexShrink: 1, minWidth: 180 },
  sectionHeadRight: { marginLeft: 'auto' },
  sectionTitle: { fontSize: 16.5, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3, color: '#14243b' },
  sectionSubtitle: { fontSize: 12, lineHeight: 17, color: '#6b7a90', marginTop: 1 },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  panelTitle: { fontSize: 15.5, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  panelSubtitle: { fontSize: 12, fontWeight: '600', color: '#6b7a90' },
  panelNote: {
    marginTop: 2,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#e6e9ee',
    fontSize: 11.5,
    lineHeight: 17,
    color: '#6b7a90',
  },
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  pressedSoft: { opacity: 0.7 },

  // Segmentado
  segmented: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    padding: 4,
    borderRadius: 13,
    backgroundColor: '#e9eef5',
  },
  segmentedFull: { width: '100%' },
  segBtn: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnFull: { flex: 1, paddingHorizontal: 4 },
  segBtnText: { fontSize: 12.5, fontWeight: '700', color: '#6b7a90' },
  segBtnTextActive: { fontWeight: '800' },

  // Gráfico de peso
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendLine: { width: 18, height: 3, borderRadius: 2, backgroundColor: '#2e86eb' },
  legendText: { fontSize: 11.5, fontWeight: '600', color: '#6b7a90' },
  referenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    backgroundColor: '#f5f5f5',
  },
  referenceLabel: { fontSize: 12, fontWeight: '700', color: '#1b6fd6' },
  referenceValue: { fontSize: 14.5, fontWeight: '700', color: '#14243b', marginTop: 1 },
  referenceHint: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90', marginTop: 2 },
  chartFootnote: { fontSize: 12, lineHeight: 17, color: '#6b7a90', textAlign: 'center' },
  chartEmpty: { alignItems: 'center', paddingVertical: 28, paddingHorizontal: 16, gap: 8 },
  chartEmptyTitle: { fontSize: 15.5, fontWeight: '700', color: '#14243b', textAlign: 'center' },
  chartEmptyDesc: { fontSize: 13, lineHeight: 19, color: '#6b7a90', textAlign: 'center', maxWidth: 360 },

  // Estatísticas
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  statTile: { flexGrow: 1, flexBasis: '45%', minWidth: 148, padding: 14, gap: 0 },
  statTileHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statTileLabel: { fontSize: 12.5, fontWeight: '700', color: '#6b7a90', flexShrink: 1 },
  statTileIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  statTileValue: { fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.6, color: '#14243b', marginTop: 8 },
  statTileMeta: { fontSize: 11.5, lineHeight: 16, fontWeight: '600', color: '#6b7a90', marginTop: 5 },

  // Outras visões
  viewsPanel: { padding: 18, borderRadius: 18, gap: 12 },
  viewsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  viewLink: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 82,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#e6e9ee',
    backgroundColor: '#ffffff',
  },
  viewLinkLabel: { fontSize: 11, fontWeight: '800', color: '#14243b', textAlign: 'center' },
  viewLinkMeta: { fontSize: 9.5, fontWeight: '600', color: '#6b7a90', textAlign: 'center' },

  // Meta
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 3, alignSelf: 'flex-start' },
  pillText: { fontSize: 10.5, fontWeight: '800' },
  goalEmpty: { gap: 10, alignItems: 'flex-start' },
  goalEmptyText: { fontSize: 13, lineHeight: 19, color: '#52657e' },
  goalValues: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  goalLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8, color: '#6b7a90' },
  goalBig: { fontSize: 28, lineHeight: 33, fontWeight: '800', letterSpacing: -0.8, color: '#14243b', marginTop: 2 },
  goalRemaining: { alignItems: 'flex-end' },
  goalRemainingValue: { fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3, marginTop: 2 },
  goalFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  goalFootText: { fontSize: 11.5, fontWeight: '700', color: '#6b7a90' },
  goalFootStrong: { fontWeight: '800', color: '#344862' },
  goalFacts: { gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#e6e9ee' },
  goalMeta: { fontSize: 12, lineHeight: 17, color: '#6b7a90' },
  goalMetaStrong: { fontSize: 12.5, lineHeight: 18, color: '#52657e' },
  goalNote: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90' },

  // Fases do tratamento
  phaseEmpty: { fontSize: 13, lineHeight: 19, color: '#52657e' },
  phaseList: { gap: 14 },
  phaseRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 22 },
  phaseConnector: { position: 'absolute', left: 5, top: 16, bottom: -16, width: 1.5, backgroundColor: '#cfd6df' },
  phaseDot: {
    position: 'absolute',
    left: 0,
    top: 4,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#cfd6df',
    backgroundColor: '#ffffff',
  },
  phaseName: { fontSize: 13.5, fontWeight: '800', color: '#14243b' },
  phaseMeta: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90', marginTop: 2 },
  badgePill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  badgePillText: { fontSize: 10.5, fontWeight: '800' },
  subPanelLabel: {
    marginTop: 2,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e6e9ee',
    fontSize: 12.5,
    fontWeight: '800',
    color: '#52657e',
  },
  timelineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  timelineDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#2e86eb' },
  timelineItemTitle: { fontSize: 13, fontWeight: '600', color: '#14243b' },
  timelineItemDetail: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90' },
  timelineDate: { fontSize: 11.5, fontWeight: '600', color: '#6b7a90' },

  // Pós-tratamento
  postRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  postBox: {
    flex: 1,
    minWidth: 92,
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#f5f5f5',
  },
  postDays: { fontSize: 11.5, fontWeight: '600', color: '#6b7a90' },
  postValue: { fontSize: 17, fontWeight: '700', color: '#14243b' },
  postHint: { fontSize: 10.5, lineHeight: 14, color: '#6b7a90', textAlign: 'center' },

  // Exportar
  exportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  exportBtn: { flexGrow: 1, flexBasis: '45%', minWidth: 130, paddingHorizontal: 10 },
  exportReportBtn: { minHeight: 46 },
  exportFeedback: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: '#eaf3ff',
    borderColor: '#cfe2fb',
  },
  exportFeedbackText: { fontSize: 12, lineHeight: 17, fontWeight: '600', color: '#52657e' },

  // Nota informativa + créditos
  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: '#eaf3ff',
    borderColor: '#cfe2fb',
  },
  infoNoteIcon: { width: 26, height: 26, marginTop: 1 },
  infoNoteText: { flex: 1, fontSize: 12.5, lineHeight: 19, color: '#52657e' },
  infoNoteStrong: { fontWeight: '800', color: '#14243b' },
  credits: { fontSize: 11, lineHeight: 16, textAlign: 'center', color: '#6b7a90', paddingHorizontal: 8 },

  // Histórico
  emptyCard: { paddingVertical: 28, paddingHorizontal: 16, alignItems: 'center', gap: 6 },
  emptyText: { fontSize: 16, fontWeight: '700', color: '#14243b', marginTop: 4 },
  emptyDesc: { fontSize: 13, lineHeight: 18, color: '#6b7a90', textAlign: 'center' },
  historyGroup: { gap: 8 },
  list: { gap: 10 },
  entryCard: { borderRadius: 16, borderWidth: 1, padding: 14, backgroundColor: '#ffffff', borderColor: '#e6e9ee' },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  entryDate: { alignItems: 'center', paddingVertical: 6, minWidth: 44 },
  entryDay: { fontSize: 20, lineHeight: 24, fontWeight: '800', color: '#14243b' },
  entryMonth: { fontSize: 11, fontWeight: '600', color: '#6b7a90', textTransform: 'uppercase' },
  entryInfo: { flex: 1, minWidth: 0 },
  entryMain: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8, rowGap: 2 },
  entryWeight: { fontSize: 18, fontWeight: '800', color: '#14243b' },
  entryBMI: { fontSize: 13, color: '#6b7a90', flexShrink: 1 },
  entryMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  entryNotes: { fontSize: 12, lineHeight: 17, color: '#52657e', marginTop: 4, fontStyle: 'italic' },
  entryActions: { flexDirection: 'row', gap: 8 },
  rowIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e6e9ee',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },

  // Modais
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(8, 18, 34, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    alignSelf: 'stretch',
  },
  modalContent: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e6e9ee',
    borderRadius: 20,
    width: '100%',
    maxHeight: '88%',
    maxWidth: 520,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e6e9ee',
  },
  modalTitle: { flex: 1, fontSize: 18, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  modalClose: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 14 },
  modalFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#e6e9ee',
  },
  formRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  formField: { flex: 1, minWidth: 130 },

  refOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#f5f5f5',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  refOptionTitle: { fontSize: 14.5, fontWeight: '700', color: '#14243b' },
  refOptionHint: { fontSize: 12, lineHeight: 17, color: '#52657e', marginTop: 2 },
});
