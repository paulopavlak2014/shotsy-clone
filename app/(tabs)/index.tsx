'use client';

import { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, TouchableOpacity, Pressable, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import {
  Card,
  Button,
  WeightChart,
  BodySiteMap,
  BODY_SITES,
  AppIcon,
  medIconName,
  type AppIconName,
  MetricCard,
  ProgressBar,
  ProgressRing,
  LineChart,
  BarChart,
  WeekStrip,
  FAB,
  Skeleton,
  Badge,
  WaterTracker,
  AppAlert,
  Reveal,
  ToneIcon,
} from '@/components/ui';
import { useActiveMedication, useNextInjection, useLatestWeight, useActiveSideEffects, useWeightEntries, useInjections, useSideEffects, useDailyLogs, useSaveDailyLog, useSettings, useUpdateSetting, useInventory, useLatestVitalSigns, useGenerateInjectionSchedule } from '@/hooks';
import { formatCurrency, formatDate, formatDateOnly, formatDose, formatTimeAgo, frequencyLabel, parseJson } from '@/utils/format';
import { formatGlucose, formatPressure, glucoseStatus, normalizeVitalRanges, pressureStatus } from '@/utils/vitals';
import { pickReferenceWeight, previousWeightChange } from '@/utils/weight';
import { normalizeToleranceDays, scopeAdherenceByPhase, summarizeAdherence } from '@/utils/adherence';
import { daysSince, normalizePhase } from '@/utils/treatmentPhase';
import { costPerAppliedDose, restockAlerts, spendingInMonth, totalSpent } from '@/utils/inventory';
import { buildInsights } from '@/utils/insights';
import { dateKey, shiftDateKey } from '@/utils/dailyLog';
import { themed, useTheme } from '@/theme';
import { category, categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';

const DAY = 24 * 60 * 60 * 1000;

function todayKeyStart(): number {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}
const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];

const SEVERITY_LABEL: Record<string, string> = {
  mild: 'Leve',
  moderate: 'Moderado',
  severe: 'Severo',
};

export default function Dashboard() {
  const { colors, isDark } = useTheme();
  const softTrack = isDark ? colors.cardPressed : '#ffffff';
  const { width } = useWindowDimensions();
  const showFAB = width < 960;

  const router = useRouter();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState<Period>(30);

  const { data: activeMed, isLoading: medLoading } = useActiveMedication();
  const { data: nextInjection, isLoading: injLoading } = useNextInjection(activeMed?.id);
  const { data: latestWeight } = useLatestWeight();
  const { data: activeSideEffects } = useActiveSideEffects(activeMed?.id);
  const { data: entries = [] } = useWeightEntries();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: sideEffects = [] } = useSideEffects(activeMed?.id);
  const { data: dailyLogs = [] } = useDailyLogs(180);
  const { data: settings } = useSettings();
  const updateSetting = useUpdateSetting();
  const { data: inventory = [] } = useInventory(activeMed?.id);
  const { data: latestVitals } = useLatestVitalSigns();
  const saveDailyLog = useSaveDailyLog();
  const generateSchedule = useGenerateInjectionSchedule();

  // Atualização real: invalida as consultas em vez de esperar 1 segundo fixo.
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setRefreshing(false);
    }
  };

  const periodData = useMemo(() => {
    const since = Date.now() - period * DAY;

    const periodInjections = injections.filter(
      (i) => (i.administeredAt ?? i.scheduledAt) >= since
    );
    const done = periodInjections.filter((i) => i.status === 'administered').length;
    const missed = periodInjections.filter(
      (i) => i.status === 'missed' || i.status === 'skipped'
    ).length;
    const adherence = done + missed > 0 ? Math.round((done / (done + missed)) * 100) : null;

    const weights = entries
      .filter((e) => e.measuredAt >= since)
      .sort((a, b) => a.measuredAt - b.measuredAt);
    const change =
      weights.length > 1 ? Math.round((weights[weights.length - 1].weight - weights[0].weight) * 10) / 10 : null;
    const changePercent =
      change != null && weights[0].weight > 0
        ? Math.round((change / weights[0].weight) * 1000) / 10
        : null;

    const events = [
      ...periodInjections
        .filter((i) => i.status !== 'pending')
        .map((i) => ({
          key: `inj-${i.id}`,
          at: i.administeredAt ?? i.scheduledAt,
          icon: 'water',
          title: i.status === 'administered' ? 'Injeção registrada' : 'Injeção pulada',
          detail: `${formatDose(i.dose, i.doseUnit)}${i.site ? ` • ${i.site.replace('_', ' ')}` : ''}`,
        })),
      ...sideEffects
        .filter((se) => se.startedAt >= since)
        .map((se) => ({
          key: `se-${se.id}`,
          at: se.startedAt,
          icon: 'alert-circle',
          title: `Efeito: ${se.name}`,
          detail: SEVERITY_LABEL[se.severity] ?? se.severity,
        })),
      ...weights.map((w) => ({
        key: `weight-${w.id}`,
        at: w.measuredAt,
        icon: 'scale',
        title: 'Peso registrado',
        detail: formatDose(w.weight, 'kg'),
      })),
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, 8);

    return { periodInjections, done, missed, adherence, weights, change, changePercent, events };
  }, [period, injections, sideEffects, entries]);

  const siteStats = useMemo(
    () =>
      BODY_SITES.map((site) => {
        const applications = injections.filter(
          (injection) => injection.status === 'administered' && injection.site === site.id
        );
        const lastAt = applications.reduce(
          (max, injection) => Math.max(max, injection.administeredAt ?? 0),
          0
        );
        return { ...site, count: applications.length, lastAt };
      }),
    [injections]
  );

  const recommendedSite = useMemo(
    () => siteStats.reduce((least, site) => (site.count < least.count ? site : least), siteStats[0]),
    [siteStats]
  );

  const lastUsedSite = useMemo(
    () =>
      siteStats
        .filter((site) => site.lastAt > 0)
        .sort((a, b) => b.lastAt - a.lastAt)[0] ?? null,
    [siteStats]
  );

  const insights = useMemo(
    () =>
      buildInsights({
        injections: injections.map((injection) => ({
          at: injection.administeredAt ?? injection.scheduledAt,
          dose: injection.dose,
          status: injection.status ?? 'pending',
        })),
        sideEffects,
        weights: entries.map((entry) => ({ measuredAt: entry.measuredAt, weight: entry.weight })),
        dailyLogs,
      }),
    [injections, sideEffects, entries, dailyLogs]
  );


  const timeUntilNext = nextInjection ? nextInjection.scheduledAt - Date.now() : null;
  const isOverdue = timeUntilNext !== null && timeUntilNext < 0;
  const hoursUntil = timeUntilNext !== null ? Math.floor(timeUntilNext / 3600000) : null;
  const daysUntil = hoursUntil !== null ? Math.floor(hoursUntil / 24) : null;
  const countdown =
    hoursUntil === null
      ? null
      : hoursUntil < 1
      ? 'em menos de 1 hora'
      : hoursUntil < 24
      ? `em ${hoursUntil} h`
      : `em ${daysUntil} d ${hoursUntil % 24} h`;

  const sortedWeights = [...entries].sort((a, b) => a.measuredAt - b.measuredAt);
  const manualRefId = typeof settings?.weightReferenceId === 'string' ? settings.weightReferenceId : '';
  const referenceEntry = pickReferenceWeight(entries, activeMed?.startDate, manualRefId);
  const startWeight = referenceEntry?.weight ?? null;
  const currentWeight = latestWeight?.weight ?? sortedWeights[sortedWeights.length - 1]?.weight ?? null;
  const totalLost =
    startWeight != null && currentWeight != null
      ? Math.round((startWeight - currentWeight) * 10) / 10
      : null;
  const goalRaw = Number(settings?.weightGoalKg);
  const goalKg = Number.isFinite(goalRaw) && goalRaw > 0 ? goalRaw : null;
  const toGoal =
    goalKg != null && currentWeight != null
      ? Math.round((currentWeight - goalKg) * 10) / 10
      : null;
  const prevChange = previousWeightChange(entries);
  const weekChange = prevChange?.delta ?? null;
  const weekLabel = prevChange
    ? `vs ${formatDateOnly(prevChange.previous.measuredAt).slice(0, 5)} (${formatTimeAgo(prevChange.previous.measuredAt)})`
    : 'sem registro anterior';

  // Adesão: aplicadas / previstas até hoje, com tolerância configurável.
  const toleranceDays = normalizeToleranceDays(settings?.adherenceToleranceDays);
  const medPhase = normalizePhase(activeMed?.phase);
  const isOffPhase = medPhase === 'off';
  const scopedForAdherence = scopeAdherenceByPhase(injections, {
    phase: medPhase,
    phaseStartedAt: activeMed?.phaseStartedAt ?? activeMed?.startDate ?? null,
  });
  const adherenceSummary = summarizeAdherence(scopedForAdherence, { toleranceDays });
  const lastAdministeredAt = injections
    .filter((injection) => injection.status === 'administered')
    .reduce((max, injection) => Math.max(max, injection.administeredAt ?? injection.scheduledAt), 0);
  const daysSinceLastDose = lastAdministeredAt > 0 ? daysSince(lastAdministeredAt) : null;
  const hasAppliedDose = injections.some((injection) => injection.status === 'administered');
  const treatmentStartedInPast = !!activeMed && activeMed.startDate < todayKeyStart();
  const needsRetroactive = treatmentStartedInPast && !hasAppliedDose;

  const handleRetroactive = async () => {
    if (!activeMed) return;
    try {
      const result = await generateSchedule.mutateAsync({
        userMedicationId: activeMed.id,
        startDate: activeMed.startDate,
        endDate: Date.now(),
        frequency: activeMed.frequency,
        injectionDay: activeMed.frequency === 'weekly' ? activeMed.injectionDay ?? undefined : undefined,
        injectionTime: activeMed.injectionTime ?? '09:00',
        dose: activeMed.currentDose,
        doseUnit: activeMed.doseUnit,
        titrationSteps: parseJson(activeMed.titrationSchedule, []),
        intervalDays: activeMed.intervalDays,
        holdDose: !!activeMed.holdDose,
      });
      if (result.firstPendingId) {
        router.push(`/injection/${result.firstPendingId}` as never);
      }
    } catch (error) {
      AppAlert.alert('Erro ao gerar agenda', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const treatmentDays = activeMed
    ? Math.max(0, Math.floor((Date.now() - activeMed.startDate) / DAY))
    : null;
  const treatmentLabel =
    treatmentDays == null
      ? ''
      : treatmentDays < 1
      ? 'Iniciado hoje'
      : treatmentDays === 1
      ? '1 dia em tratamento'
      : `${Math.floor(treatmentDays / 30)} meses e ${treatmentDays % 30} dias em tratamento`;
  const nextLabel = !nextInjection
    ? 'Sem agenda'
    : isOverdue
    ? 'Atrasada'
    : daysUntil === 0
    ? 'Hoje'
    : daysUntil === 1
    ? 'Amanhã'
    : `em ${daysUntil} dias`;
  const spent = totalSpent(inventory);
  const treatmentIntervalDays = activeMed
    ? activeMed.intervalDays ?? (activeMed.frequency === 'weekly' ? 7 : activeMed.frequency === 'daily' ? 1 : null)
    : null;
  const pendingStockInjections = injections
    .filter((injection) => injection.status === 'pending')
    .sort((a, b) => a.scheduledAt - b.scheduledAt);
  const stockAlerts = isOffPhase ? [] : restockAlerts(inventory, treatmentIntervalDays, Date.now(), {
    expiryDays: Number(settings?.expiryAlertDays) > 0 ? Number(settings?.expiryAlertDays) : 30,
    upcomingDoses: Number(settings?.lowStockUpcomingDoses) > 0 ? Number(settings?.lowStockUpcomingDoses) : 3,
    pendingTimes: pendingStockInjections.map((injection) => injection.scheduledAt),
    pendingDoses: pendingStockInjections.map((injection) => ({ scheduledAt: injection.scheduledAt, dose: injection.dose })),
    doseUnit: activeMed?.doseUnit ?? 'mg',
  });
  const monthSpent = spendingInMonth(inventory);
  const appliedDosesCount = injections.filter((injection) => injection.status === 'administered').length;
  const costPerApplied = costPerAppliedDose(inventory, appliedDosesCount);
  const dosesApplied = injections.filter((injection) => injection.status === 'administered').length;
  const moodPoints = [...dailyLogs]
    .filter((entry) => entry.mood != null)
    .slice(0, 14)
    .reverse();

  // --- Dados derivados apenas para apresentação (sem alterar regra de negócio) ---
  const todayKey = dateKey(Date.now());
  const weekDays = useMemo(() => {
    const logged = new Set(dailyLogs.map((entry) => entry.logDate));
    const injected = new Set(
      injections
        .filter((injection) => injection.status === 'administered')
        .map((injection) => dateKey(injection.administeredAt ?? injection.scheduledAt))
    );
    const letters = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
    return Array.from({ length: 7 }, (_, index) => {
      const ts = Date.now() - (6 - index) * DAY;
      const key = dateKey(ts);
      return {
        key,
        label: letters[new Date(ts).getDay()],
        done: logged.has(key) || injected.has(key),
        today: key === todayKey,
      };
    });
  }, [dailyLogs, injections, todayKey]);

  const streak = useMemo(() => {
    const logged = new Set(dailyLogs.map((entry) => entry.logDate));
    const injected = new Set(
      injections
        .filter((injection) => injection.status === 'administered')
        .map((injection) => dateKey(injection.administeredAt ?? injection.scheduledAt))
    );
    let count = 0;
    for (let back = 0; back < 60; back += 1) {
      const key = dateKey(Date.now() - back * DAY);
      if (logged.has(key) || injected.has(key)) count += 1;
      else if (back > 0) break;
    }
    return count;
  }, [dailyLogs, injections]);

  const weightValues = periodData.weights.map((point) => point.weight);
  const weightValueText =
    currentWeight != null ? currentWeight.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—';
  const goalFraction =
    goalKg != null && currentWeight != null && startWeight != null && startWeight > goalKg
      ? Math.max(0, Math.min(1, (startWeight - currentWeight) / (startWeight - goalKg)))
      : null;

  // Série fixa dos últimos 7 dias: cada barra corresponde ao dia, mesmo sem registro (valor 0).
  const moodByDay = new Map(
    dailyLogs
      .filter((entry) => entry.mood != null && Number.isFinite(entry.mood))
      .map((entry) => [entry.logDate, entry.mood as number])
  );
  const moodBars = Array.from({ length: 7 }, (_, index) => {
    const key = shiftDateKey(todayKey, index - 6);
    return { label: key.slice(8), value: moodByDay.get(key) ?? 0 };
  });
  const moodDaysWithData = moodBars.filter((bar) => bar.value > 0).length;
  const moodAverage =
    moodPoints.length > 0
      ? moodPoints.reduce((sum, entry) => sum + (entry.mood ?? 0), 0) / moodPoints.length
      : null;

  const pressureText = formatPressure(latestVitals?.pressure?.systolic, latestVitals?.pressure?.diastolic);
  const pressureMatch = pressureText ? pressureText.match(/^([\d/]+)\s+(.+)$/) : null;
  const pressureValue = pressureMatch ? pressureMatch[1] : '—';
  const pressureUnit = pressureMatch ? pressureMatch[2] : undefined;

  const glucoseText = latestVitals?.glucose
    ? formatGlucose(latestVitals.glucose.glucose, (latestVitals.glucose.unit as 'mg/dL' | 'mmol/L') ?? 'mg/dL')
    : null;
  const glucoseMatch = glucoseText ? glucoseText.match(/^([\d.,-]+)\s+(.+)$/) : null;
  const glucoseValue = glucoseMatch ? glucoseMatch[1] : '—';
  const glucoseUnit = glucoseMatch ? glucoseMatch[2] : undefined;

  const vitalRanges = normalizeVitalRanges({
    pressureSystolicMin: Number(settings?.pressureSystolicMin) || undefined,
    pressureSystolicMax: Number(settings?.pressureSystolicMax) || undefined,
    pressureDiastolicMin: Number(settings?.pressureDiastolicMin) || undefined,
    pressureDiastolicMax: Number(settings?.pressureDiastolicMax) || undefined,
    glucoseMin: Number(settings?.glucoseMin) || undefined,
    glucoseMax: Number(settings?.glucoseMax) || undefined,
  });
  const rangesActive = settings?.vitalRangesEnabled === true;
  const pStatus = rangesActive
    ? pressureStatus(latestVitals?.pressure?.systolic, latestVitals?.pressure?.diastolic, vitalRanges)
    : null;
  const gStatus = rangesActive && latestVitals?.glucose
    ? glucoseStatus(
        latestVitals.glucose.glucose,
        (latestVitals.glucose.unit as 'mg/dL' | 'mmol/L') ?? 'mg/dL',
        vitalRanges
      )
    : null;
  const vitalStatusLabel = (status: 'low' | 'ok' | 'high' | null) =>
    status == null ? undefined : status === 'low' ? 'Abaixo da faixa' : status === 'high' ? 'Acima da faixa' : 'Na faixa';
  const vitalStatusColors = (status: 'low' | 'ok' | 'high' | null) =>
    status == null
      ? { color: undefined as string | undefined, background: undefined as string | undefined }
      : status === 'ok'
      ? { color: '#15803d', background: '#dcfce7' }
      : status === 'low'
      ? { color: '#1d4ed8', background: '#dbeafe' }
      : { color: '#b91c1c', background: '#fee2e2' };
  const pressureMeasuredAt = latestVitals?.pressure?.measuredAt ?? null;
  const glucoseMeasuredAt = latestVitals?.glucose?.measuredAt ?? null;
  const pressureAcknowledged =
    pressureMeasuredAt != null && Number(settings?.homeDismissedPressureMeasuredAt) === pressureMeasuredAt;
  const glucoseAcknowledged =
    glucoseMeasuredAt != null && Number(settings?.homeDismissedGlucoseMeasuredAt) === glucoseMeasuredAt;
  const pStatusShown = pressureAcknowledged ? null : pStatus;
  const gStatusShown = glucoseAcknowledged ? null : gStatus;
  const pHigh = pStatusShown === 'high';
  const gHigh = gStatusShown === 'high';

  const stockAlertSignature = stockAlerts
    .map((alert) => `${alert.kind}:${alert.itemId ?? ''}:${alert.message}`)
    .join('|');
  const stockAlertsDismissed =
    stockAlertSignature.length > 0 &&
    String(settings?.homeDismissedStockSignature ?? '') === stockAlertSignature;

  // Quando o estoque é resolvido, limpa o "dispensado" para que um aviso
  // futuro do mesmo tipo volte a aparecer.
  useEffect(() => {
    if (stockAlerts.length === 0 && settings?.homeDismissedStockSignature) {
      updateSetting.mutate({ key: 'homeDismissedStockSignature', value: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stockAlerts.length, settings?.homeDismissedStockSignature]);

  const dismissStockAlerts = () => {
    updateSetting.mutate({ key: 'homeDismissedStockSignature', value: stockAlertSignature });
  };
  const dismissPressureAlert = () => {
    if (pressureMeasuredAt != null) {
      updateSetting.mutate({ key: 'homeDismissedPressureMeasuredAt', value: pressureMeasuredAt });
    }
  };
  const dismissGlucoseAlert = () => {
    if (glucoseMeasuredAt != null) {
      updateSetting.mutate({ key: 'homeDismissedGlucoseMeasuredAt', value: glucoseMeasuredAt });
    }
  };

  const quickActions: { icon: AppIconName; title: string; to: string; tone: CategoryTone }[] = [
    { icon: 'water', title: 'Nova dose', to: '/injections', tone: 'dose' },
    { icon: 'scale', title: 'Novo peso', to: '/progress', tone: 'weight' },
    { icon: 'alert-circle', title: 'Sintomas', to: '/side-effects', tone: 'alert' },
    { icon: 'book', title: 'Diário', to: '/daily-log', tone: 'diary' },
    { icon: 'cube', title: 'Estoque', to: '/inventory', tone: 'stock' },
    { icon: 'sync', title: 'Rotação', to: '/injection-sites', tone: 'calendar' },
    { icon: 'body', title: 'Medidas', to: '/measurements', tone: 'pressure' },
    { icon: 'restaurant', title: 'Alimentação', to: '/food', tone: 'effect' },
  ];

  const rawDateLabel = new Date().toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
  const dateLabel = rawDateLabel.charAt(0).toUpperCase() + rawDateLabel.slice(1);

  const todayLog = dailyLogs.find((entry) => entry.logDate === todayKey) ?? null;
  const waterMl = todayLog?.waterMl ?? 0;
  const waterGoal = Number(settings?.dailyWaterGoalMl) > 0 ? Number(settings?.dailyWaterGoalMl) : 2000;
  const proteinToday = todayLog?.proteinG ?? 0;
  const caloriesToday = todayLog?.calories ?? 0;
  const proteinGoal = Number(settings?.dailyProteinGoalG) > 0 ? Number(settings?.dailyProteinGoalG) : 0;
  const calorieGoal = Number(settings?.dailyCalorieGoalKcal) > 0 ? Number(settings?.dailyCalorieGoalKcal) : 0;

  const saveTodayLog = (patch: { waterMl?: number; proteinG?: number; calories?: number }) => {
    saveDailyLog.mutate({
      logDate: todayKey,
      appetite: todayLog?.appetite ?? null,
      foodNoise: todayLog?.foodNoise ?? null,
      energy: todayLog?.energy ?? null,
      mood: todayLog?.mood ?? null,
      waterMl: patch.waterMl ?? (todayLog?.waterMl ?? 0),
      proteinG: patch.proteinG ?? (todayLog?.proteinG ?? null),
      calories: patch.calories ?? (todayLog?.calories ?? null),
      proteinOverride: todayLog?.proteinOverride ?? false,
      notes: todayLog?.notes ?? null,
    });
  };
  const updateWater = (next: number) => saveTodayLog({ waterMl: Math.max(0, Math.min(20000, Math.round(next))) });
  const updateProtein = (next: number) => saveTodayLog({ proteinG: Math.max(0, Math.min(1000, Math.round(next))) });
  const updateCalories = (next: number) => saveTodayLog({ calories: Math.max(0, Math.min(20000, Math.round(next))) });

  if (medLoading || injLoading) {
    return (
      <View style={styles.root}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
          <View style={styles.topRow}>
            <View style={styles.topInfo}>
              <Skeleton width={150} height={28} radius={10} />
              <Skeleton width={110} height={14} />
            </View>
          </View>
          <Skeleton width="100%" height={72} radius={22} />
          <Skeleton width="100%" height={150} radius={22} />
          <View style={styles.masonry}>
            <View style={styles.col}>
              <Skeleton width="100%" height={190} radius={22} />
              <Skeleton width="100%" height={130} radius={22} />
            </View>
            <View style={styles.col}>
              <Skeleton width="100%" height={180} radius={22} />
              <Skeleton width="100%" height={140} radius={22} />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#0284c7']} />}
        contentContainerStyle={styles.content}
      >
        {/* Cabeçalho: data + sequência */}
        <Reveal delay={0}>
        <View style={styles.topRow}>
          <View style={styles.topInfo}>
            <Text style={styles.pageTitle}>Visão geral</Text>
            <Text style={styles.pageSubtitle}>
              {activeMed
                ? `${activeMed.name} · ${formatDose(activeMed.currentDose, activeMed.doseUnit)}`
                : 'Acompanhamento GLP-1'}
            </Text>
          </View>
          <View style={styles.headerRight}>
            <View style={[styles.datePill, { backgroundColor: categoryTintFor('calendar', isDark) }]}>
              <Ionicons name="calendar" size={14} color={categoryInk.calendar} />
              <Text style={[styles.datePillText, { color: categoryInk.calendar }]}>{dateLabel}</Text>
            </View>
            {streak > 0 && (
              <View style={[styles.streakPill, { backgroundColor: categoryTintFor('effect', isDark) }]}>
                <Ionicons name="flame" size={15} color={category.effect} />
                <Text style={[styles.streakText, { color: categoryInk.effect }]}>{streak}</Text>
              </View>
            )}
          </View>
        </View>
        </Reveal>

        <Reveal delay={45}>
        <Card padding={14} tone="calendar" style={{ gap: 10 }}>
          <WeekStrip days={weekDays} color={category.calendar} />
          <View style={styles.weekLegend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDotDone, { backgroundColor: category.calendar }]}>
                <Ionicons name="checkmark" size={10} color="#ffffff" />
              </View>
              <Text style={styles.legendText}>Registrado</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDotPending, { borderColor: colors.textMuted }]} />
              <Text style={styles.legendText}>Pendente</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDotToday, { borderColor: category.calendar }]} />
              <Text style={styles.legendText}>Hoje</Text>
            </View>
          </View>
        </Card>
        </Reveal>

        {!activeMed && (
          <Reveal delay={45}>
          <Card padding={20}>
            <View style={styles.emptyContent}>
              <View style={styles.emptyIconBox}>
                <Ionicons name="medkit" size={24} color={category.dose} />
              </View>
              <Text style={styles.emptyTitle}>Vamos começar?</Text>
              <Text style={styles.emptyDesc}>Adicione seu medicamento para acompanhar doses e progresso.</Text>
              <Button variant="primary" onPress={() => router.push('/settings')}>
                Configurar medicamento
              </Button>
            </View>
          </Card>
          </Reveal>
        )}

        {/* Próxima injeção — card principal */}
        {activeMed && (
          <Reveal delay={90}>
          <Card padding={18} tone="dose" style={styles.mainCard}>
            <View style={styles.mainCardHeader}>
              <View style={styles.medInfo}>
                <View style={[styles.medIcon, { backgroundColor: categoryInk.dose }]}>
                  <AppIcon name={medIconName(activeMed.icon)} size={22} color="#ffffff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.medName, { color: colors.text }]} numberOfLines={1}>
                    {activeMed.name}
                    {activeMed.brandName && activeMed.brandName !== activeMed.name ? ` (${activeMed.brandName})` : ''}
                  </Text>
                  <Text style={[styles.medDose, { color: colors.textBody }]} numberOfLines={1}>
                    {formatDose(activeMed.currentDose, activeMed.doseUnit)} ·{' '}
                    {activeMed.intervalDays
                      ? `a cada ${activeMed.intervalDays} dias`
                      : frequencyLabel(activeMed.frequency)}
                    {activeMed.holdDose ? ' · dose mantida' : ''}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[styles.historyLink, { backgroundColor: isDark ? colors.cardAlt : '#ffffff' }]}
                onPress={() => router.push('/injections')}
                accessibilityRole="button"
                accessibilityLabel="Ver histórico de injeções"
              >
                <Ionicons name="time-outline" size={18} color={categoryInk.dose} />
              </TouchableOpacity>
            </View>

            {isOffPhase && (
              <View style={[styles.postBox, { backgroundColor: isDark ? colors.card : '#ffffff' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="flag" size={18} color="#0369a1" />
                  <Text style={styles.postTitle}>Encerrado · pós-tratamento</Text>
                </View>
                <Text style={styles.postText}>
                  {lastAdministeredAt > 0
                    ? `Última dose: ${formatDate(lastAdministeredAt)} (${daysSinceLastDose} dia(s) desde a última dose)`
                    : 'Nenhuma dose registrada.'}
                </Text>
                <Text style={styles.retroText}>
                  O acompanhamento de peso, medidas, composição, alimentação e diário continua. Reabra o tratamento em Ajustes para voltar a agendar doses.
                </Text>
              </View>
            )}

            {!isOffPhase && nextInjection && (
              <View
                style={[
                  styles.nextInjectionCard,
                  {
                    backgroundColor: isOverdue
                      ? isDark
                        ? colors.dangerSoft
                        : '#fff5f5'
                      : isDark
                      ? colors.card
                      : '#ffffff',
                    borderColor: isOverdue ? colors.danger : colors.primaryBorder,
                  },
                ]}
              >
                <View style={styles.nextInjStatus}>
                  <View style={[styles.statusDot, { backgroundColor: isOverdue ? colors.danger : category.dose }]} />
                  <Text style={[styles.nextInjLabel, { color: isOverdue ? colors.danger : categoryInk.dose }]}>
                    {isOverdue ? 'Injeção atrasada' : 'Próxima injeção'}
                  </Text>
                </View>
                <Text style={[styles.nextInjDate, { color: colors.text }]}>{formatDate(nextInjection.scheduledAt)}</Text>
                {!isOverdue && countdown && (
                  <Text style={[styles.nextInjCountdown, { color: isDark ? '#86efac' : '#15803d' }]}>{countdown}</Text>
                )}
                <View style={styles.nextInjActions}>
                  <Button
                    variant={isOverdue ? 'destructive' : 'primary'}
                    size="small"
                    onPress={() => router.push(`/injection/${nextInjection.id}`)}
                    style={styles.actionBtn}
                  >
                    {isOverdue ? 'Registrar agora' : 'Registrar injeção'}
                  </Button>
                  <Button variant="secondary" size="small" onPress={() => router.push('/injection-sites')}>
                    Rotação
                  </Button>
                </View>
              </View>
            )}

            {!isOffPhase && !nextInjection && (
              <View style={[styles.noInjCard, { backgroundColor: isDark ? colors.card : '#ffffff' }]}>
                <Text style={[styles.noInjText, { color: colors.textBody }]}>Nenhuma injeção agendada</Text>
                <Button variant="outline" size="small" onPress={() => router.push('/dose-planner')}>
                  Planejar doses
                </Button>
              </View>
            )}

            {!isOffPhase && needsRetroactive && activeMed && (
              <View style={styles.retroBox}>
                <Text style={styles.retroText}>
                  O tratamento começou em {formatDateOnly(activeMed.startDate)} e ainda não há doses registradas.
                  Gere as doses previstas desde o início e registre a mais antiga.
                </Text>
                <Button
                  variant="outline"
                  size="small"
                  onPress={handleRetroactive}
                  loading={generateSchedule.isPending}
                >
                  Registrar dose retroativa
                </Button>
              </View>
            )}
          </Card>
          </Reveal>
        )}

        {stockAlerts.length > 0 && !stockAlertsDismissed && (
          <Reveal delay={130}>
          <Card padding={14} tone="effect">
            <View style={styles.cardTitleRow}>
              <View style={[styles.iconBox, { backgroundColor: categoryInk.effect }]}>
                <Ionicons name="alert-circle" size={17} color="#ffffff" />
              </View>
              <Text style={[styles.cardTitle, { color: categoryInk.effect }]}>Estoque</Text>
              <Badge variant="warning" size="small">{stockAlerts.length} aviso(s)</Badge>
            </View>
            {stockAlerts.slice(0, 3).map((alert, index) => (
              <Text key={`${alert.kind}-${index}`} style={[styles.alertText, { color: colors.textBody }]}>• {alert.message}</Text>
            ))}
            <View style={styles.alertActions}>
              <TouchableOpacity
                onPress={() => router.push('/inventory')}
                accessibilityRole="button"
                accessibilityLabel="Ver estoque"
                hitSlop={8}
              >
                <Text style={[styles.alertLink, { color: categoryInk.effect }]}>Ver estoque</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.dismissChip, { backgroundColor: colors.surface }]}
                onPress={dismissStockAlerts}
                accessibilityRole="button"
                accessibilityLabel="Dispensar aviso de estoque"
                hitSlop={8}
              >
                <Ionicons name="close" size={15} color={categoryInk.effect} />
                <Text style={[styles.dismissChipText, { color: categoryInk.effect }]}>Dispensar</Text>
              </TouchableOpacity>
            </View>
          </Card>
          </Reveal>
        )}

        {/* Alertas de pressão/glicemia acima da faixa pessoal configurada */}
        {(pHigh || gHigh) && (
          <Reveal delay={145} style={styles.vitalAlertsWrap}>
            {pHigh && (
              <Card
                padding={14}
                tone="alert"
                accessibilityLabel="Pressão acima da faixa configurada"
              >
                <View style={styles.vitalAlertRow}>
                  <ToneIcon name="warning" tone="alert" boxSize={36} size={19} />
                  <TouchableOpacity
                    style={{ flex: 1 }}
                    onPress={() => router.push('/vitals')}
                    accessibilityRole="button"
                    accessibilityLabel="Ver Pressão e glicemia"
                  >
                    <Text style={[styles.vitalAlertTitle, { color: categoryInk.alert }]}>Pressão acima da sua faixa</Text>
                    <Text style={[styles.vitalAlertText, { color: colors.textBody }]}>
                      Última medição: {pressureText}
                      {latestVitals?.pressure ? ` · ${formatTimeAgo(latestVitals.pressure.measuredAt)}` : ''}. Limite
                      configurado: até {vitalRanges.pressureSystolicMax}/{vitalRanges.pressureDiastolicMax} mmHg.
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.vitalDismissBtn, { backgroundColor: colors.surface }]}
                    onPress={dismissPressureAlert}
                    accessibilityRole="button"
                    accessibilityLabel="Dispensar aviso de pressão"
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={18} color={categoryInk.alert} />
                  </TouchableOpacity>
                </View>
              </Card>
            )}
            {gHigh && (
              <Card
                padding={14}
                tone="alert"
                accessibilityLabel="Glicemia acima da faixa configurada"
              >
                <View style={styles.vitalAlertRow}>
                  <ToneIcon name="warning" tone="alert" boxSize={36} size={19} />
                  <TouchableOpacity
                    style={{ flex: 1 }}
                    onPress={() => router.push('/vitals')}
                    accessibilityRole="button"
                    accessibilityLabel="Ver Pressão e glicemia"
                  >
                    <Text style={[styles.vitalAlertTitle, { color: categoryInk.alert }]}>Glicemia acima da sua faixa</Text>
                    <Text style={[styles.vitalAlertText, { color: colors.textBody }]}>
                      Última medição: {glucoseText}
                      {latestVitals?.glucose ? ` · ${formatTimeAgo(latestVitals.glucose.measuredAt)}` : ''}. Limite
                      configurado: até {vitalRanges.glucoseMax} mg/dL.
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.vitalDismissBtn, { backgroundColor: colors.surface }]}
                    onPress={dismissGlucoseAlert}
                    accessibilityRole="button"
                    accessibilityLabel="Dispensar aviso de glicemia"
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={18} color={categoryInk.alert} />
                  </TouchableOpacity>
                </View>
              </Card>
            )}
            <Text style={[styles.vitalAlertNote, { color: colors.textMuted }]}>
              Alerta baseado apenas na faixa pessoal que você definiu em Ajustes. Não é diagnóstico nem orientação
              médica.
            </Text>
          </Reveal>
        )}

        {/* Grid masonry: duas colunas com alturas variadas */}
        <View style={styles.masonry}>
          {/* Coluna esquerda */}
          <Reveal delay={150} style={styles.col}>
            <MetricCard
              title="Peso atual"
              icon="scale"
              tone="weight"
              value={weightValueText}
              unit={currentWeight != null ? 'kg' : undefined}
              onPress={() => router.push('/progress')}
              subtitle={
                weekChange != null
                  ? `${weekChange > 0 ? '+' : ''}${formatDose(weekChange, 'kg')} ${weekLabel || 'em 7 dias'}`
                  : toGoal != null
                  ? `${formatDose(Math.abs(toGoal), 'kg')} para a meta`
                  : totalLost != null
                  ? `${formatDose(Math.abs(totalLost), 'kg')} desde o início`
                  : 'Registre seu peso'
              }
            >
              {weightValues.length > 1 && (
                <LineChart
                  values={weightValues}
                  height={76}
                  color={category.weight}
                  highlightLabel={currentWeight != null ? `${weightValueText} kg` : undefined}
                  accessibilityLabel="Evolução do peso no período"
                />
              )}
              {goalFraction != null && (
                <View style={styles.goalWrap}>
                  <ProgressBar
                    value={goalFraction}
                    color={category.goal}
                    trackColor={softTrack}
                    accessibilityLabel="Progresso da meta de peso"
                  />
                  <Text style={[styles.goalText, { color: categoryInk.goal }]}>
                    {Math.round(goalFraction * 100)}% da meta
                  </Text>
                </View>
              )}
            </MetricCard>

            {activeMed && (
              <Card padding={16} tone="calendar" style={styles.siteCard}>
                <View style={styles.cardTitleRow}>
                  <View style={[styles.iconBox, { backgroundColor: categoryInk.calendar }]}>
                    <Ionicons name="location" size={17} color="#ffffff" />
                  </View>
                  <Text style={[styles.cardTitle, { color: categoryInk.calendar }]}>Onde aplicar</Text>
                </View>
                <BodySiteMap
                  height={168}
                  recommendedId={recommendedSite.id}
                  lastUsedId={lastUsedSite?.id}
                  bodyColor={isDark ? '#5b6da8' : '#818cf8'}
                  detailColor={isDark ? '#c7d2fe' : '#4338ca'}
                  onSelect={() => router.push('/injection-sites')}
                />
                <Text style={[styles.siteName, { color: colors.text }]}>{recommendedSite.label}</Text>
                <Text style={[styles.siteHint, { color: colors.textBody }]}>
                  {recommendedSite.count === 0 ? 'Ainda não usado' : `Usado ${recommendedSite.count}x`} · alterne os
                  lados a cada aplicação
                </Text>
              </Card>
            )}

            <MetricCard
              title="Humor"
              icon="happy"
              tone="mood"
              value={moodAverage != null ? moodAverage.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—'}
              unit={moodAverage != null ? '/5' : undefined}
              subtitle={moodDaysWithData > 0 ? `Últimos 7 dias · ${moodDaysWithData} com humor registrado` : 'Sem registros de humor nos últimos 7 dias'}
              onPress={() => router.push('/daily-log')}
            >
              {moodBars.length > 0 && (
                <BarChart data={moodBars} height={60} color={category.mood} accessibilityLabel="Humor nos últimos dias" />
              )}
            </MetricCard>

            <MetricCard
              title="Pressão"
              icon={pHigh ? 'warning' : 'pulse'}
              tone={pHigh ? 'alert' : 'pressure'}
              value={pressureValue}
              unit={pressureMatch ? pressureUnit : undefined}
              pill={vitalStatusLabel(pStatusShown)}
              pillColor={vitalStatusColors(pStatusShown).color}
              pillBackground={vitalStatusColors(pStatusShown).background}
              subtitle={
                latestVitals?.pressure
                  ? `${formatTimeAgo(latestVitals.pressure.measuredAt)}${pHigh ? ' · acima da sua faixa' : ''}`
                  : 'toque para medir'
              }
              onPress={() => router.push('/vitals')}
            >
              {!rangesActive && latestVitals?.pressure ? (
                <Text style={[styles.rangeInactiveHint, { color: colors.textBody }]}>
                  Ative sua faixa em Ajustes para ver alertas de pressão alta.
                </Text>
              ) : null}
            </MetricCard>

            <MetricCard
              title="Glicemia"
              icon={gHigh ? 'warning' : 'water'}
              tone={gHigh ? 'alert' : 'glucose'}
              value={glucoseValue}
              unit={glucoseMatch ? glucoseUnit : undefined}
              pill={vitalStatusLabel(gStatusShown)}
              pillColor={vitalStatusColors(gStatusShown).color}
              pillBackground={vitalStatusColors(gStatusShown).background}
              subtitle={
                latestVitals?.glucose
                  ? `${formatTimeAgo(latestVitals.glucose.measuredAt)}${gHigh ? ' · acima da sua faixa' : ''}`
                  : 'toque para medir'
              }
              onPress={() => router.push('/vitals')}
            >
              {!rangesActive && latestVitals?.glucose ? (
                <Text style={[styles.rangeInactiveHint, { color: colors.textBody }]}>
                  Ative sua faixa em Ajustes para ver alertas de glicemia alta.
                </Text>
              ) : null}
            </MetricCard>
          </Reveal>

          {/* Coluna direita */}
          <Reveal delay={190} style={styles.col}>
            <Card padding={16} tone="dose" style={styles.ringCard}>
              <View style={styles.cardTitleRow}>
                <View style={[styles.iconBox, { backgroundColor: categoryInk.dose }]}>
                  <Ionicons name="checkmark-circle" size={17} color="#ffffff" />
                </View>
                <Text
                  style={[styles.cardTitle, { color: categoryInk.dose, minWidth: 0 }]}
                  numberOfLines={1}
                >
                  Adesão
                </Text>
              </View>
              {nextLabel ? (
                <Badge variant={isOverdue ? 'danger' : 'brand'} size="small" style={styles.adherenceBadge}>
                  {nextLabel}
                </Badge>
              ) : null}
              <View style={styles.ringWrap}>
                {adherenceSummary.expected === 0 ? (
                  <View style={styles.adherenceEmpty}>
                    <Ionicons name="checkmark-circle-outline" size={28} color={colors.textMuted} />
                    <Text style={[styles.adherenceEmptyText, { color: colors.textBody }]}>
                      Registre sua primeira dose para ver sua adesão
                    </Text>
                  </View>
                ) : (
                  <ProgressRing
                    progress={(adherenceSummary.percent ?? 0) / 100}
                    size={128}
                    strokeWidth={12}
                    color={category.dose}
                    trackColor={softTrack}
                    value={`${adherenceSummary.percent ?? 0}%`}
                    caption={`no prazo: ${adherenceSummary.onTime}/${adherenceSummary.expected}`}
                    accessibilityLabel={`Adesão ${adherenceSummary.percent ?? 0}%: ${adherenceSummary.onTime} de ${adherenceSummary.expected} doses no prazo`}
                  />
                )}
              </View>
              {treatmentLabel ? (
                <Text style={[styles.ringSubtitle, { color: colors.textBody }]}>{treatmentLabel}</Text>
              ) : null}
            </Card>

            <Card padding={14} tone="diary" style={styles.waterCard}>
              <View style={styles.cardTitleRow}>
                <View style={[styles.iconBox, { backgroundColor: categoryInk.diary }]}>
                  <Ionicons name="water" size={17} color="#ffffff" />
                </View>
                <Text
                  style={[styles.cardTitle, { color: categoryInk.diary, minWidth: 0 }]}
                  numberOfLines={1}
                >
                  Água
                </Text>
              </View>
              <WaterTracker
                value={waterMl}
                goal={waterGoal}
                step={250}
                onChange={updateWater}
                saving={saveDailyLog.isPending}
              />
            </Card>

            <MetricCard
              title="Proteína"
              icon="nutrition"
              tone="stock"
              value={proteinToday}
              unit="g"
              pill={proteinGoal > 0 ? `${Math.round((proteinToday / proteinGoal) * 100)}% da meta` : 'sem meta'}
              subtitle={proteinGoal > 0 ? `Meta diária: ${proteinGoal} g` : 'Defina uma meta em Ajustes'}
            >
              {proteinGoal > 0 && (
                <ProgressBar
                  value={proteinToday / proteinGoal}
                  color={category.stock}
                  trackColor={softTrack}
                  accessibilityLabel="Progresso da meta de proteína"
                />
              )}
              <View style={styles.macroRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.macroBtn,
                    { backgroundColor: isDark ? colors.cardAlt : '#ffffff' },
                    pressed && styles.quickCardPressed,
                  ]}
                  onPress={() => updateProtein(Math.max(0, proteinToday - 10))}
                  accessibilityRole="button"
                  accessibilityLabel="Remover 10 g de proteína"
                >
                  <Ionicons name="remove" size={19} color={categoryInk.stock} />
                </Pressable>
                <Text style={[styles.macroStep, { color: colors.textBody }]}>10 g</Text>
                <Pressable
                  style={({ pressed }) => [
                    styles.macroBtn,
                    { backgroundColor: isDark ? colors.cardAlt : '#ffffff' },
                    pressed && styles.quickCardPressed,
                  ]}
                  onPress={() => updateProtein(proteinToday + 10)}
                  accessibilityRole="button"
                  accessibilityLabel="Adicionar 10 g de proteína"
                >
                  <Ionicons name="add" size={19} color={categoryInk.stock} />
                </Pressable>
              </View>
            </MetricCard>

            <MetricCard
              title="Calorias"
              icon="flame"
              tone="glucose"
              value={caloriesToday}
              unit="kcal"
              pill={calorieGoal > 0 ? `${Math.round((caloriesToday / calorieGoal) * 100)}% da meta` : 'sem meta'}
              subtitle={calorieGoal > 0 ? `Meta diária: ${calorieGoal} kcal` : 'Defina uma meta em Ajustes'}
            >
              {calorieGoal > 0 && (
                <ProgressBar
                  value={caloriesToday / calorieGoal}
                  color={category.glucose}
                  trackColor={softTrack}
                  accessibilityLabel="Progresso da meta de calorias"
                />
              )}
              <View style={styles.macroRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.macroBtn,
                    { backgroundColor: isDark ? colors.cardAlt : '#ffffff' },
                    pressed && styles.quickCardPressed,
                  ]}
                  onPress={() => updateCalories(Math.max(0, caloriesToday - 100))}
                  accessibilityRole="button"
                  accessibilityLabel="Remover 100 kcal"
                >
                  <Ionicons name="remove" size={19} color={categoryInk.glucose} />
                </Pressable>
                <Text style={[styles.macroStep, { color: colors.textBody }]}>100 kcal</Text>
                <Pressable
                  style={({ pressed }) => [
                    styles.macroBtn,
                    { backgroundColor: isDark ? colors.cardAlt : '#ffffff' },
                    pressed && styles.quickCardPressed,
                  ]}
                  onPress={() => updateCalories(caloriesToday + 100)}
                  accessibilityRole="button"
                  accessibilityLabel="Adicionar 100 kcal"
                >
                  <Ionicons name="add" size={19} color={categoryInk.glucose} />
                </Pressable>
              </View>
            </MetricCard>

            {spent > 0 && (
              <MetricCard
                title="Investimento em estoque"
                icon="card"
                tone="money"
                value={formatCurrency(spent)}
                pill="valor cadastrado no estoque"
                subtitle={
                  dosesApplied > 0 && costPerApplied != null
                    ? `Gasto no mês: ${formatCurrency(monthSpent)} · Custo por dose aplicada: ${formatCurrency(costPerApplied)} (${dosesApplied} aplicada(s))`
                    : `Gasto no mês: ${formatCurrency(monthSpent)} · Nenhuma dose aplicada ainda`
                }
                onPress={() => router.push('/inventory')}
              />
            )}
          </Reveal>
        </View>

        {/* Registro rápido */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Registro rápido</Text>
          <View style={styles.quickGrid}>
            {quickActions.map((action, index) => (
              <Reveal key={action.to} delay={Math.min(index, 7) * 45} style={styles.quickCell}>
                <Pressable
                  onPress={() => router.push(action.to as never)}
                  style={({ pressed }) => [
                    styles.quickCard,
                    { backgroundColor: categoryTintFor(action.tone, isDark) },
                    pressed && styles.quickCardPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={action.title}
                >
                  <View style={[styles.quickIconBox, { backgroundColor: categoryInk[action.tone] }]}>
                    <Ionicons name={action.icon} size={19} color="#ffffff" />
                  </View>
                  <Text style={[styles.quickTitle, { color: categoryInk[action.tone] }]} numberOfLines={2}>
                    {action.title}
                  </Text>
                </Pressable>
              </Reveal>
            ))}
          </View>
        </View>

        {/* Efeitos ativos */}
        {activeSideEffects && activeSideEffects.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Efeitos ativos</Text>
            <Card padding={0} tone="effect">
              {activeSideEffects.slice(0, 3).map((se, index) => (
                <View key={se.id} style={[styles.listRow, index > 0 && styles.listRowBorder]}>
                  <View style={[styles.dotIcon, { backgroundColor: categoryInk.effect }]}>
                    <Ionicons name="alert-circle" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listTitle, { color: colors.text }]}>{se.name}</Text>
                    <Text style={[styles.listSub, { color: colors.textBody }]}>
                      Iniciado em {formatDate(se.startedAt, true)}
                    </Text>
                  </View>
                  <Badge
                    variant={se.severity === 'severe' ? 'danger' : se.severity === 'moderate' ? 'warning' : 'success'}
                    size="small"
                  >
                    {SEVERITY_LABEL[se.severity] ?? se.severity}
                  </Badge>
                </View>
              ))}
              {activeSideEffects.length > 3 && (
                <View style={styles.cardFooter}>
                  <Button variant="ghost" size="small" onPress={() => router.push('/side-effects')}>
                    Ver todos ({activeSideEffects.length})
                  </Button>
                </View>
              )}
            </Card>
          </View>
        )}

        {/* Tendência de peso do período */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Tendência de peso</Text>
            <View style={styles.periodRow}>
              {PERIODS.map((p) => (
                <TouchableOpacity
                  key={p}
                  onPress={() => setPeriod(p)}
                  style={[styles.periodButton, period === p && styles.periodButtonActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: period === p }}
                  accessibilityLabel={`Últimos ${p} dias`}
                >
                  <Text style={[styles.periodLabel, period === p && styles.periodLabelActive]}>{p}d</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <Card padding={18} style={styles.chartCard} tone="weight">
            {periodData.weights.length > 0 ? (
              <>
                <WeightChart
                  points={periodData.weights.map((p) => ({ date: p.measuredAt, weight: p.weight }))}
                  height={120}
                />
                <Text style={[styles.chartDesc, { color: colors.textBody }]}>
                  {periodData.weights.length === 1
                    ? 'Registre mais de uma medição para ver a variação.'
                    : periodData.change != null && periodData.change !== 0
                    ? `${periodData.change > 0 ? 'Ganho' : 'Perda'} de ${formatDose(Math.abs(periodData.change), 'kg')} em ${period} dias.`
                    : 'Peso estável no período.'}
                </Text>
              </>
            ) : (
              <View style={styles.emptyChart}>
                <Ionicons name="stats-chart" size={28} color={colors.textMuted} />
                <Text style={styles.emptyChartText}>Nenhuma medição nos últimos {period} dias</Text>
                <Button variant="outline" size="small" onPress={() => router.push('/progress')}>
                  Registrar peso
                </Button>
              </View>
            )}
          </Card>
        </View>

        {/* Atividades recentes */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Atividades recentes</Text>
          <Card padding={0}>
            {periodData.events.length === 0 ? (
              <Text style={styles.activityEmpty}>Nada registrado neste período.</Text>
            ) : (
              periodData.events.map((event, index) => (
                <View key={event.key} style={[styles.listRow, index > 0 && styles.listRowBorder]}>
                  <View style={styles.dotIconNeutral}>
                    <AppIcon name={event.icon as AppIconName} size={16} color={colors.textMuted} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{event.title}</Text>
                    <Text style={styles.listSub}>{event.detail}</Text>
                  </View>
                  <Text style={styles.activityWhen}>{formatDate(event.at, true)}</Text>
                </View>
              ))
            )}
          </Card>
        </View>

        {/* Insights */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Insights</Text>
          {insights.length === 0 ? (
            <Card>
              <Text style={styles.activityEmpty}>
                Ainda não há registros suficientes para gerar insights. Continue anotando doses, peso, efeitos e o
                diário.
              </Text>
            </Card>
          ) : (
            <View style={styles.insightList}>
              {insights.map((insight) => {
                const insightTone: CategoryTone =
                  insight.tone === 'positive' ? 'stock' : insight.tone === 'attention' ? 'effect' : 'weight';
                const tone =
                  insightTone === 'stock'
                    ? category.stock
                    : insightTone === 'effect'
                    ? category.effect
                    : category.weight;
                return (
                  <Card
                    key={insight.id}
                    padding={14}
                    tone={insightTone}
                    style={{ borderLeftWidth: 4, borderLeftColor: tone }}
                  >
                    <Text style={[styles.insightTitle, { color: colors.text }]}>{insight.title}</Text>
                    <Text style={[styles.insightDetail, { color: colors.textBody }]}>{insight.detail}</Text>
                    <Text style={[styles.insightBasis, { color: colors.textMuted }]}>Base: {insight.basis}</Text>
                  </Card>
                );
              })}
            </View>
          )}
          <Text style={styles.insightNote}>
            Correlações observadas nos seus próprios registros. Não indicam causa e não substituem orientação médica.
          </Text>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Shotsy · Acompanhamento GLP-1</Text>
          <Text style={styles.footerText}>Dados salvos localmente no seu dispositivo</Text>
        </View>
      </ScrollView>

      {showFAB && (
        <FAB
          label="Registrar dose"
          icon="add"
          onPress={() => (nextInjection && !isOffPhase ? router.push(`/injection/${nextInjection.id}`) : router.push('/dose-planner'))}
        />
      )}
    </View>
  );
}

const styles = themed({
  root: { flex: 1, backgroundColor: '#ffffff' },
  scroll: { flex: 1, backgroundColor: '#ffffff' },
  content: { padding: 20, paddingBottom: 120, gap: 16 },

  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  topInfo: { gap: 2, flexShrink: 1 },
  pageTitle: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: '#171717', letterSpacing: -0.5 },
  pageSubtitle: { fontSize: 13, color: '#737373' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f5f5f5',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  datePillText: { fontSize: 12.5, fontWeight: '600', color: '#404040' },
  streakPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 999 },
  streakText: { fontSize: 13, fontWeight: '700', color: '#171717' },
  weekLegend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDotDone: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  legendDotPending: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#bdbdbd' },
  legendDotToday: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  legendText: { fontSize: 11.5, color: '#404040', fontWeight: '600' },
  postBox: { backgroundColor: '#e0f2fe', borderRadius: 16, padding: 14, gap: 6 },
  postTitle: { fontSize: 14, fontWeight: '700', color: '#075985' },
  postText: { fontSize: 13, fontWeight: '600', color: '#0c4a6e' },
  retroBox: { backgroundColor: '#f5f5f5', borderRadius: 16, padding: 14, gap: 10 },
  retroText: { fontSize: 12.5, lineHeight: 18, color: '#525252' },
  adherenceEmpty: { alignItems: 'center', gap: 8, paddingVertical: 20, paddingHorizontal: 8 },
  adherenceEmptyText: { fontSize: 12.5, color: '#737373', textAlign: 'center', lineHeight: 18 },

  mainCard: { gap: 14 },
  mainCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  medInfo: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  medIcon: { width: 42, height: 42, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  medName: { fontSize: 17, fontWeight: '700', color: '#171717' },
  medDose: { fontSize: 13, color: '#737373', marginTop: 2 },
  historyLink: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#efefef' },
  nextInjectionCard: { padding: 14, borderRadius: 16, gap: 2, borderWidth: 1 },
  nextInjStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  nextInjLabel: { fontSize: 12.5, fontWeight: '700' },
  nextInjDate: { fontSize: 18, fontWeight: '700', color: '#171717', marginTop: 4 },
  nextInjCountdown: { fontSize: 12.5, color: '#15803d', fontWeight: '600', marginBottom: 8 },
  nextInjActions: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8 },
  actionBtn: { flex: 1 },
  noInjCard: { padding: 16, alignItems: 'center', backgroundColor: '#efefef', borderRadius: 16, gap: 10 },
  noInjText: { fontSize: 14, color: '#737373' },

  emptyContent: { alignItems: 'center', gap: 10 },
  emptyIconBox: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#0284c71f', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#171717' },
  emptyDesc: { fontSize: 13, color: '#737373', textAlign: 'center', maxWidth: 280 },

  vitalAlertsWrap: { gap: 8 },
  vitalAlertRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  vitalAlertTitle: { fontSize: 14.5, fontWeight: '700' },
  vitalAlertText: { fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  vitalAlertNote: { fontSize: 11.5, lineHeight: 16, paddingHorizontal: 4 },
  vitalDismissBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  alertActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 },
  dismissChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999 },
  dismissChipText: { fontSize: 12, fontWeight: '700' },
  rangeInactiveHint: { fontSize: 11.5, lineHeight: 16 },
  masonry: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  col: { flex: 1, gap: 12 },
  goalWrap: { gap: 4 },
  goalText: { fontSize: 12, fontWeight: '600', color: '#737373' },
  siteCard: { gap: 8 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBox: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#171717', flex: 1 },
  nextBadge: { marginLeft: 'auto' },
  siteName: { fontSize: 16, fontWeight: '700', color: '#171717' },
  siteHint: { fontSize: 12, color: '#737373', lineHeight: 16 },
  ringCard: { gap: 8 },
  adherenceBadge: { alignSelf: 'flex-start' },
  ringWrap: { alignItems: 'center', paddingVertical: 4 },
  ringSubtitle: { fontSize: 12, color: '#737373', textAlign: 'center' },
  alertText: { fontSize: 12.5, lineHeight: 18, color: '#525252', marginTop: 6 },
  alertLink: { fontSize: 12.5, fontWeight: '700', color: '#0369a1', marginTop: 8 },
  waterCard: { gap: 10 },
  waterGoal: { fontSize: 11.5, fontWeight: '600', color: '#737373' },
  macroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  macroBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#efefef', alignItems: 'center', justifyContent: 'center' },
  macroStep: { fontSize: 12, fontWeight: '600', color: '#737373' },

  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#171717', letterSpacing: -0.2 },
  periodRow: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderRadius: 999, padding: 3, gap: 2 },
  periodButton: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  periodButtonActive: { backgroundColor: '#ffffff' },
  periodLabel: { fontSize: 12.5, fontWeight: '600', color: '#737373' },
  periodLabelActive: { color: '#171717', fontWeight: '700' },

  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quickCell: { flexBasis: '30%', flexGrow: 1, minWidth: 96 },
  quickCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 20,
  },
  quickCardPressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  quickIconBox: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  quickTitle: { fontSize: 12.5, fontWeight: '700', color: '#171717', textAlign: 'center' },

  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  listRowBorder: { borderTopWidth: 1, borderTopColor: '#ececec' },
  dotIcon: { width: 32, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dotIconNeutral: { width: 32, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#efefef' },
  listTitle: { fontSize: 14, fontWeight: '600', color: '#171717' },
  listSub: { fontSize: 12, color: '#737373', marginTop: 1 },
  cardFooter: { padding: 8, alignItems: 'center' },

  chartCard: { alignItems: 'center' },
  chartDesc: { fontSize: 13, color: '#737373', textAlign: 'center', marginTop: 6 },
  emptyChart: { paddingVertical: 16, alignItems: 'center', gap: 10 },
  emptyChartText: { fontSize: 13, color: '#737373', textAlign: 'center' },

  activityWhen: { fontSize: 11, color: '#737373' },
  activityEmpty: { padding: 16, fontSize: 13, color: '#737373', textAlign: 'center' },

  insightList: { gap: 10 },
  insightTitle: { fontSize: 14.5, fontWeight: '700', color: '#171717' },
  insightDetail: { fontSize: 13, lineHeight: 19, color: '#525252', marginTop: 2 },
  insightBasis: { fontSize: 11, color: '#737373', marginTop: 4 },
  insightNote: { fontSize: 11, lineHeight: 15, color: '#737373' },

  footer: { paddingTop: 16, alignItems: 'center', gap: 4 },
  footerText: { fontSize: 12, color: '#737373' },
});
