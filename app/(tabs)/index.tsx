'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Pressable,
  Image,
  ImageSourcePropType,
  useWindowDimensions,
} from 'react-native';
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
} from '@/components/ui';
import { useActiveMedication, useNextInjection, useLatestWeight, useActiveSideEffects, useWeightEntries, useInjections, useSideEffects, useDailyLogs, useSaveDailyLog, useSettings, useUpdateSetting, useInventory, useLatestVitalSigns, useGenerateInjectionSchedule } from '@/hooks';
import { formatCurrency, formatDate, formatDateOnly, formatDose, formatTimeAgo, frequencyLabel, parseJson } from '@/utils/format';
import { formatGlucose, formatPressure, glucoseStatus, normalizeVitalRanges, pressureStatus } from '@/utils/vitals';
import { pickReferenceWeight, previousWeightChange } from '@/utils/weight';
import { computeAdherenceStreak, normalizeToleranceDays, scopeAdherenceByPhase, summarizeAdherence } from '@/utils/adherence';
import { daysSince, normalizePhase } from '@/utils/treatmentPhase';
import { costPerAppliedDose, restockAlerts, spendingInMonth, totalSpent } from '@/utils/inventory';
import { buildInsights } from '@/utils/insights';
import { dateKey, shiftDateKey } from '@/utils/dailyLog';
import { themed, useTheme, type ThemeColors } from '@/theme';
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

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Ícones coloridos do Flaticon usados nesta tela. */
const ICONS = {
  syringe: require('../../assets/flaticon/syringe.png'),
  calendar: require('../../assets/flaticon/calendar.png'),
  measure: require('../../assets/flaticon/measure.png'),
  bloodDrop: require('../../assets/flaticon/blood-drop.png'),
  chicken: require('../../assets/flaticon/chicken.png'),
  pressure: require('../../assets/flaticon/pressure.png'),
  water: require('../../assets/flaticon/water.png'),
  salad: require('../../assets/flaticon/salad.png'),
  vitals: require('../../assets/flaticon/vitals.png'),
  diary: require('../../assets/flaticon/diary.png'),
  stock: require('../../assets/flaticon/stock.png'),
  location: require('../../assets/flaticon/location.png'),
  rotation: require('../../assets/flaticon/rotation.png'),
  effects: require('../../assets/flaticon/effects.png'),
  meal: require('../../assets/flaticon/meal.png'),
  tape: require('../../assets/flaticon/tape.png'),
  goals: require('../../assets/flaticon/goals.png'),
} as const;

type FlatIconName = keyof typeof ICONS;

/** Tom de texto AA por categoria, respeitando o tema claro/escuro. */
function toneInk(tone: CategoryTone, isDark: boolean, colors: ThemeColors): string {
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

/** "Quinta-feira, 17 de dezembro" */
function longDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  const text = date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function timeLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatNumberBR(value: number, digits = 0): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: digits });
}

function FlatIcon({ name, size }: { name: FlatIconName; size: number }) {
  const source: ImageSourcePropType = ICONS[name];
  return (
    <Image
      source={source}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

function IconTile({
  icon,
  tone,
  size = 32,
  iconSize = 22,
}: {
  icon: FlatIconName;
  tone: CategoryTone;
  size?: number;
  iconSize?: number;
}) {
  const { isDark } = useTheme();
  return (
    <View
      style={[
        styles.iconTile,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.31),
          backgroundColor: categoryTintFor(tone, isDark),
        },
      ]}
    >
      <FlatIcon name={icon} size={iconSize} />
    </View>
  );
}

/** Card de métrica no padrão VITRACK: superfície neutra, rótulo muted e ícone Flaticon em tile suave. */
function HomeMetricCard({
  title,
  icon,
  tone,
  value,
  unit,
  subtitle,
  pill,
  pillColor,
  pillBackground,
  onPress,
  accessibilityLabel,
  children,
  style,
}: {
  title: string;
  icon: FlatIconName;
  tone: CategoryTone;
  value?: string | number;
  unit?: string;
  subtitle?: string;
  pill?: string;
  pillColor?: string;
  pillBackground?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  children?: React.ReactNode;
  style?: any;
}) {
  const { colors, isDark } = useTheme();
  const ink = toneInk(tone, isDark, colors);
  const hasValue = value !== undefined && value !== null && value !== '';
  return (
    <Card onPress={onPress} padding={14} style={[styles.metricCard, style]} accessibilityLabel={accessibilityLabel}>
      <View style={styles.metricHead}>
        <Text style={[styles.metricLabel, { color: colors.textBody }]} numberOfLines={1}>
          {title}
        </Text>
        <View style={[styles.metricIcon, { backgroundColor: categoryTintFor(tone, isDark) }]}>
          <FlatIcon name={icon} size={22} />
        </View>
      </View>

      {hasValue ? (
        <View style={styles.metricValueRow}>
          <Text style={[styles.metricValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </Text>
          {unit ? (
            <Text style={[styles.metricUnit, { color: colors.textMuted }]} numberOfLines={1}>
              {unit}
            </Text>
          ) : null}
        </View>
      ) : null}

      {pill ? (
        <View
          style={[
            styles.metricPill,
            {
              backgroundColor: pillBackground ?? (isDark ? colors.cardAlt : colors.surface),
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.metricPillText, { color: pillColor ?? ink }]} numberOfLines={1}>
            {pill}
          </Text>
        </View>
      ) : null}

      {children}

      {subtitle ? (
        <Text style={[styles.metricSubtitle, { color: colors.textBody }]} numberOfLines={3}>
          {subtitle}
        </Text>
      ) : null}
    </Card>
  );
}

/** Linha do card "Resumo de hoje": nome + contagem + barra comparando com a meta pessoal. */
function SummaryLine({
  icon,
  tone,
  label,
  fraction,
  count,
  barColor,
  accessibilityLabel,
}: {
  icon: FlatIconName;
  tone: CategoryTone;
  label: string;
  fraction: number;
  count: string;
  barColor: string;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.summaryLine}>
      <View style={styles.summaryLineHead}>
        <View style={styles.summaryNameRow}>
          <IconTile icon={icon} tone={tone} size={24} iconSize={18} />
          <Text style={[styles.summaryName, { color: colors.textSecondary }]} numberOfLines={1}>
            {label}
          </Text>
        </View>
        <Text style={[styles.summaryCount, { color: colors.textSecondary }]} numberOfLines={1}>
          {count}
        </Text>
      </View>
      <ProgressBar
        value={Number.isFinite(fraction) ? fraction : 0}
        color={barColor}
        trackColor={colors.cardPressed}
        height={6}
        accessibilityLabel={accessibilityLabel}
      />
    </View>
  );
}

export default function Dashboard() {
  const { colors, isDark } = useTheme();
  const softTrack = colors.cardPressed;
  const { width } = useWindowDimensions();
  const showFAB = width < 960;
  const isWide = width >= 900;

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
          title: i.status === 'administered' ? 'Aplicação registrada' : 'Aplicação pulada',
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

  // Sequência de adesão: semanas seguidas com aplicação dentro da tolerância.
  const adherenceStreak = useMemo(
    () =>
      computeAdherenceStreak(injections, {
        now: Date.now(),
        toleranceDays: normalizeToleranceDays(settings?.adherenceToleranceDays),
      }),
    [injections, settings?.adherenceToleranceDays]
  );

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
      ? { color: colors.successDark, background: colors.successSoft }
      : status === 'low'
      ? { color: colors.infoDark, background: colors.infoSoft }
      : { color: colors.dangerDark, background: colors.dangerSoft };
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

  const quickActions: { icon: FlatIconName; title: string; to: string; tone: CategoryTone }[] = [
    { icon: 'syringe', title: 'Nova dose', to: '/injections', tone: 'dose' },
    { icon: 'measure', title: 'Novo peso', to: '/progress', tone: 'weight' },
    { icon: 'vitals', title: 'Registrar vital', to: '/vitals', tone: 'pressure' },
    { icon: 'effects', title: 'Sintomas', to: '/side-effects', tone: 'alert' },
    { icon: 'diary', title: 'Diário', to: '/daily-log', tone: 'diary' },
    { icon: 'stock', title: 'Estoque', to: '/inventory', tone: 'stock' },
    { icon: 'rotation', title: 'Rotação', to: '/injection-sites', tone: 'calendar' },
    { icon: 'tape', title: 'Medidas', to: '/measurements', tone: 'goal' },
    { icon: 'salad', title: 'Alimentação', to: '/food', tone: 'effect' },
  ];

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

  // --- Cores e medidas derivadas do tema (claro/escuro) ---
  const now = new Date();
  const todayChipLabel = `Hoje · ${String(now.getDate()).padStart(2, '0')} ${MONTHS_SHORT[now.getMonth()]} ${now.getFullYear()}`;
  const itemSurface = isDark ? colors.cardAlt : colors.surface;
  const panelSurface = isDark ? colors.card : colors.surface;
  const heroCardStyle = { backgroundColor: panelSurface, borderColor: colors.border, borderWidth: 1 };
  const segmentedTrack = isDark ? colors.card : colors.surfaceAlt;
  const segmentedActive = isDark ? colors.primarySoft : colors.surface;
  const segmentedActiveText = isDark ? colors.primaryDark : colors.infoDark;
  const linkInk = isDark ? colors.primaryDark : colors.infoDark;
  const warningInk = colors.warningDark;
  const secondaryBtnStyle = { backgroundColor: isDark ? colors.cardAlt : colors.surface, borderColor: colors.border };
  const secondaryBtnText = { color: colors.textBody };
  const metricBasis = isWide ? '22.5%' : '46%';

  if (medLoading || injLoading) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingHorizontal: isWide ? 24 : 16 }]}
        >
          <View style={styles.inner}>
            <View style={styles.pageHead}>
              <View style={{ gap: 6 }}>
                <Skeleton width={130} height={28} radius={10} />
                <Skeleton width={190} height={14} />
              </View>
              <Skeleton width={150} height={38} radius={12} />
            </View>
            <Skeleton width="100%" height={84} radius={18} />
            <View style={[styles.heroGrid, isWide && styles.heroGridRow]}>
              <View style={isWide ? { flexGrow: 1.55, flexShrink: 1, flexBasis: 0 } : undefined}>
                <Skeleton width="100%" height={196} radius={18} />
              </View>
              <View style={isWide ? { flexGrow: 0.75, flexShrink: 1, flexBasis: 0 } : undefined}>
                <Skeleton width="100%" height={196} radius={18} />
              </View>
            </View>
            <View style={styles.metricsGrid}>
              {[0, 1, 2, 3].map((index) => (
                <View key={index} style={{ flexGrow: 1, flexBasis: metricBasis, minWidth: 0 }}>
                  <Skeleton width="100%" height={128} radius={18} />
                </View>
              ))}
            </View>
            <Skeleton width="100%" height={180} radius={18} />
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        style={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
        contentContainerStyle={[styles.content, { paddingHorizontal: isWide ? 24 : 16 }]}
      >
        <View style={styles.inner}>
          {/* Cabeçalho: título + data + sequência */}
          <Reveal delay={0}>
            <View style={styles.pageHead}>
              <View style={styles.headerText}>
                <Text style={[styles.pageTitle, { color: colors.text }]}>Início</Text>
                <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
                  {activeMed
                    ? `${activeMed.name} · ${formatDose(activeMed.currentDose, activeMed.doseUnit)}`
                    : 'Seu acompanhamento, organizado em um só lugar.'}
                </Text>
              </View>
              <View style={styles.headerRight}>
                {streak > 0 && (
                  <View
                    style={[
                      styles.streakPill,
                      { backgroundColor: categoryTintFor('effect', isDark), borderColor: colors.border },
                    ]}
                    accessibilityLabel={`Sequência de ${streak} dia(s) com registro`}
                  >
                    <Ionicons name="flame" size={15} color={category.effect} />
                    <Text style={[styles.streakText, { color: toneInk('effect', isDark, colors) }]}>{streak}</Text>
                  </View>
                )}
                <View style={[styles.dateChip, heroCardStyle]}>
                  <FlatIcon name="calendar" size={16} />
                  <Text style={[styles.dateChipText, { color: colors.textSecondary }]}>{todayChipLabel}</Text>
                </View>
              </View>
            </View>
          </Reveal>

          {/* Faixa da semana (registros) */}
          <Reveal delay={30}>
            <View style={[styles.weekPanel, heroCardStyle]}>
              <WeekStrip days={weekDays} color={category.dose} />
              <View style={styles.weekLegend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDotDone, { backgroundColor: category.dose }]}>
                    <Ionicons name="checkmark" size={10} color={isDark ? colors.background : '#ffffff'} />
                  </View>
                  <Text style={[styles.legendText, { color: colors.textBody }]}>Registrado</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDotPending, { borderColor: colors.borderStrong }]} />
                  <Text style={[styles.legendText, { color: colors.textBody }]}>Pendente</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDotToday, { borderColor: category.dose }]} />
                  <Text style={[styles.legendText, { color: colors.textBody }]}>Hoje</Text>
                </View>
              </View>
            </View>
          </Reveal>

          {/* Hero: próxima aplicação + adesão */}
          <Reveal delay={55}>
            <View style={[styles.heroGrid, isWide && styles.heroGridRow]}>
              {activeMed ? (
                <Card
                  padding={0}
                  style={[styles.nextCard, heroCardStyle, isWide && styles.heroMain]}
                  accessibilityLabel="Próxima aplicação"
                >
                  <View style={styles.nextTop}>
                    <View style={styles.medInfo}>
                      <View style={[styles.medIcon, { backgroundColor: categoryTintFor('dose', isDark) }]}>
                        <AppIcon name={medIconName(activeMed.icon)} size={22} color={toneInk('dose', isDark, colors)} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.medName, { color: colors.text }]} numberOfLines={1}>
                          {activeMed.name}
                          {activeMed.brandName && activeMed.brandName !== activeMed.name
                            ? ` (${activeMed.brandName})`
                            : ''}
                        </Text>
                        <Text style={[styles.medDose, { color: colors.textBody }]} numberOfLines={2}>
                          {formatDose(activeMed.currentDose, activeMed.doseUnit)} ·{' '}
                          {activeMed.intervalDays
                            ? `a cada ${activeMed.intervalDays} dias`
                            : frequencyLabel(activeMed.frequency)}
                          {activeMed.holdDose
                            ? ' · dose mantida'
                            : activeMed.customDose != null && activeMed.customDoseCount != null
                            ? ` · ${activeMed.customDoseCount} ${
                                activeMed.customDoseCount === 1 ? 'aplicação' : 'aplicações'
                              } em ${formatDose(activeMed.customDose, activeMed.doseUnit)}`
                            : ''}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.historyLink,
                        { backgroundColor: isDark ? colors.cardAlt : colors.card, borderColor: colors.border },
                      ]}
                      onPress={() => router.push('/injections')}
                      accessibilityRole="button"
                      accessibilityLabel="Ver histórico de aplicações"
                    >
                      <Ionicons name="time-outline" size={19} color={toneInk('dose', isDark, colors)} />
                    </TouchableOpacity>
                  </View>

                  <View style={[styles.nextDivider, { backgroundColor: colors.border }]} />

                  {isOffPhase && (
                    <View style={[styles.postBox, { backgroundColor: isDark ? colors.card : colors.primarySoft }]}>
                      <View style={styles.postTitleRow}>
                        <Ionicons name="flag" size={18} color={linkInk} />
                        <Text style={[styles.postTitle, { color: linkInk }]}>Encerrado · pós-tratamento</Text>
                      </View>
                      <Text style={[styles.postText, { color: colors.textSecondary }]}>
                        {lastAdministeredAt > 0
                          ? `Última dose: ${formatDate(lastAdministeredAt)} (${daysSinceLastDose} dia(s) desde a última dose)`
                          : 'Nenhuma dose registrada.'}
                      </Text>
                      <Text style={[styles.retroText, { color: colors.textBody }]}>
                        O acompanhamento de peso, medidas, composição, alimentação e diário continua. Reabra o
                        tratamento em Ajustes para voltar a agendar doses.
                      </Text>
                    </View>
                  )}

                  {!isOffPhase && nextInjection && (
                    <View style={styles.nextBody}>
                      <View style={styles.nextCopy}>
                        <View style={styles.eyebrowRow}>
                          <FlatIcon name="syringe" size={15} />
                          <Text style={[styles.eyebrow, { color: isOverdue ? colors.dangerDark : linkInk }]}>
                            {isOverdue ? 'Aplicação atrasada' : 'Próxima aplicação'}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.nextTitle,
                            { color: isOverdue && isDark ? colors.dangerDark : colors.text },
                          ]}
                        >
                          {longDate(nextInjection.scheduledAt)}
                        </Text>
                        <View style={styles.nextDetailRow}>
                          <Text style={[styles.nextDetailText, { color: colors.textBody }]}>
                            {timeLabel(nextInjection.scheduledAt)}
                          </Text>
                          <View style={[styles.sepDot, { backgroundColor: colors.borderStrong }]} />
                          <Text style={[styles.nextDetailText, { color: colors.textBody }]}>Horário registrado</Text>
                          {!isOverdue && countdown && (
                            <>
                              <View style={[styles.sepDot, { backgroundColor: colors.borderStrong }]} />
                              <Text style={[styles.nextCountdown, { color: colors.successDark }]}>{countdown}</Text>
                            </>
                          )}
                        </View>
                        <Text style={[styles.nextHelp, { color: colors.textMuted }]}>
                          Este é um lembrete da sua agenda pessoal. O registro da aplicação é feito por você.
                        </Text>
                        <View style={[styles.nextActions, !isWide && styles.nextActionsWrap]}>
                          <Button
                            variant={isOverdue ? 'destructive' : 'primary'}
                            size="small"
                            onPress={() => router.push(`/injection/${nextInjection.id}`)}
                            leftIcon={
                              <Ionicons
                                name={isOverdue ? 'alert-circle-outline' : 'checkmark'}
                                size={16}
                                color="#ffffff"
                              />
                            }
                            style={!isWide ? styles.nextActionBtn : undefined}
                          >
                            {isOverdue ? 'Registrar agora' : 'Registrar aplicação'}
                          </Button>
                          <Button
                            variant="secondary"
                            size="small"
                            onPress={() => router.push('/injection-sites')}
                            leftIcon={<Ionicons name="location-outline" size={15} color={colors.textBody} />}
                            style={[secondaryBtnStyle, !isWide && styles.nextActionBtn]}
                            textStyle={secondaryBtnText}
                          >
                            Rotação
                          </Button>
                        </View>
                      </View>
                      <View
                        style={[
                          styles.doseArt,
                          {
                            backgroundColor: isOverdue ? colors.dangerSoft : categoryTintFor('dose', isDark),
                            borderColor: isOverdue ? colors.danger : colors.primaryBorder,
                          },
                          !isWide && styles.doseArtCompact,
                        ]}
                      >
                        <FlatIcon name="syringe" size={isWide ? 54 : 38} />
                      </View>
                    </View>
                  )}

                  {!isOffPhase && !nextInjection && (
                    <View
                      style={[
                        styles.noInjRow,
                        { backgroundColor: isDark ? colors.cardAlt : colors.card, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.noInjText, { color: colors.textBody }]}>Nenhuma aplicação agendada</Text>
                      <Button variant="outline" size="small" onPress={() => router.push('/dose-planner')}>
                        Planejar doses
                      </Button>
                    </View>
                  )}

                  {!isOffPhase && needsRetroactive && activeMed && (
                    <View
                      style={[
                        styles.retroBox,
                        { backgroundColor: isDark ? colors.cardAlt : colors.card, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.retroText, { color: colors.textBody }]}>
                        O tratamento começou em {formatDateOnly(activeMed.startDate)} e ainda não há doses
                        registradas. Gere as doses previstas desde o início e registre a mais antiga.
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
              ) : (
                <Card padding={20} style={[styles.emptyCard, heroCardStyle, isWide && styles.heroMain]}>
                  <View style={styles.emptyContent}>
                    <View style={[styles.emptyIconBox, { backgroundColor: categoryTintFor('dose', isDark) }]}>
                      <FlatIcon name="syringe" size={34} />
                    </View>
                    <Text style={[styles.emptyTitle, { color: colors.text }]}>Vamos começar?</Text>
                    <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
                      Adicione seu medicamento para acompanhar doses e progresso.
                    </Text>
                    <Button variant="primary" onPress={() => router.push('/settings')}>
                      Configurar medicamento
                    </Button>
                  </View>
                </Card>
              )}

              <Card padding={16} style={[styles.adherenceCard, isWide && styles.heroSide]}>
                <View style={styles.cardTitleRow}>
                  <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                    Adesão registrada
                  </Text>
                  {nextLabel ? (
                    <Badge variant={isOverdue ? 'danger' : 'brand'} size="small">
                      {nextLabel}
                    </Badge>
                  ) : null}
                </View>

                <View style={styles.adherenceBody}>
                  {adherenceSummary.expected === 0 ? (
                    <View style={styles.adherenceEmpty}>
                      <Ionicons name="checkmark-circle-outline" size={28} color={colors.textMuted} />
                      <Text style={[styles.adherenceEmptyText, { color: colors.textBody }]}>
                        Registre sua primeira dose para ver sua adesão
                      </Text>
                    </View>
                  ) : (
                    <>
                      <ProgressRing
                        progress={(adherenceSummary.percent ?? 0) / 100}
                        size={isWide ? 104 : 96}
                        strokeWidth={11}
                        color={category.dose}
                        trackColor={colors.cardPressed}
                        value={`${adherenceSummary.percent ?? 0}%`}
                        accessibilityLabel={`Adesão ${adherenceSummary.percent ?? 0}%: ${adherenceSummary.onTime} de ${adherenceSummary.expected} doses no prazo`}
                      />
                      <View style={styles.adherenceCopy}>
                        <Text style={[styles.adherenceCopyStrong, { color: colors.textSecondary }]}>
                          Seus registros
                        </Text>
                        <Text style={[styles.adherenceCopyText, { color: colors.textBody }]}>
                          Proporção calculada a partir das aplicações registradas no período.
                        </Text>
                        <Text style={[styles.adherenceOnTime, { color: linkInk }]}>
                          No prazo: {adherenceSummary.onTime}/{adherenceSummary.expected}
                        </Text>
                      </View>
                    </>
                  )}
                </View>

                {treatmentLabel ? (
                  <Text style={[styles.adherenceTreat, { color: colors.textMuted }]}>{treatmentLabel}</Text>
                ) : null}

                <View
                  style={[
                    styles.adherenceStreakRow,
                    { backgroundColor: isDark ? colors.cardAlt : colors.card, borderColor: colors.border },
                  ]}
                  accessibilityLabel={`Sequência de adesão: ${adherenceStreak.current} ${
                    adherenceStreak.current === 1 ? 'semana seguida' : 'semanas seguidas'
                  }`}
                >
                  <Ionicons name="calendar-outline" size={17} color={toneInk('dose', isDark, colors)} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.adherenceStreakValue, { color: colors.text }]}>
                      {adherenceStreak.current === 0
                        ? 'Sem semanas seguidas no momento'
                        : `${adherenceStreak.current} ${
                            adherenceStreak.current === 1 ? 'semana seguida' : 'semanas seguidas'
                          } de adesão`}
                    </Text>
                    <Text style={[styles.adherenceStreakHint, { color: colors.textMuted }]}>
                      Sequência de adesão: semanas com aplicação dentro da tolerância configurada.
                    </Text>
                  </View>
                </View>

                <View style={[styles.adherenceFoot, { borderTopColor: colors.border }]}>
                  <Text style={[styles.adherenceFootText, { color: colors.textMuted }]}>
                    Indicador de registro pessoal; não é avaliação clínica.
                  </Text>
                </View>
              </Card>
            </View>
          </Reveal>

          {/* Alerta de estoque (dispensável) */}
          {stockAlerts.length > 0 && !stockAlertsDismissed && (
            <Reveal delay={90}>
              <Card
                padding={14}
                style={[
                  styles.alertCard,
                  {
                    backgroundColor: isDark ? colors.card : colors.warningSoft,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.alertHead}>
                  <IconTile icon="stock" tone="effect" size={32} iconSize={22} />
                  <Text style={[styles.alertTitle, { color: warningInk }]}>Estoque</Text>
                  <Badge variant="warning" size="small">
                    {stockAlerts.length} aviso(s)
                  </Badge>
                </View>
                <View style={{ gap: 4 }}>
                  {stockAlerts.slice(0, 3).map((alert, index) => (
                    <Text key={`${alert.kind}-${index}`} style={[styles.alertText, { color: colors.textBody }]}>
                      • {alert.message}
                    </Text>
                  ))}
                </View>
                <View style={styles.alertActions}>
                  <TouchableOpacity
                    onPress={() => router.push('/inventory')}
                    accessibilityRole="button"
                    accessibilityLabel="Ver estoque"
                    style={styles.alertLinkBtn}
                  >
                    <Text style={[styles.alertLink, { color: warningInk }]}>Ver estoque</Text>
                    <Ionicons name="chevron-forward" size={14} color={warningInk} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.dismissChip,
                      {
                        backgroundColor: isDark ? colors.cardAlt : colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={dismissStockAlerts}
                    accessibilityRole="button"
                    accessibilityLabel="Dispensar aviso de estoque"
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={15} color={warningInk} />
                    <Text style={[styles.dismissChipText, { color: warningInk }]}>Dispensar</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            </Reveal>
          )}

          {/* Alertas de pressão/glicemia acima da faixa pessoal configurada */}
          {(pHigh || gHigh) && (
            <Reveal delay={105} style={styles.vitalAlertsWrap}>
              {pHigh && (
                <Card
                  padding={14}
                  style={[styles.vitalAlertCard, { borderColor: colors.border }]}
                  accessibilityLabel="Pressão acima da faixa configurada"
                >
                  <View style={styles.vitalAlertRow}>
                    <IconTile icon="pressure" tone="alert" size={36} iconSize={25} />
                    <TouchableOpacity
                      style={{ flex: 1, minWidth: 0 }}
                      onPress={() => router.push('/vitals')}
                      accessibilityRole="button"
                      accessibilityLabel="Ver Pressão e glicemia"
                    >
                      <Text style={[styles.vitalAlertTitle, { color: colors.dangerDark }]}>
                        Pressão acima da sua faixa
                      </Text>
                      <Text style={[styles.vitalAlertText, { color: colors.textBody }]}>
                        Última medição: {pressureText}
                        {latestVitals?.pressure ? ` · ${formatTimeAgo(latestVitals.pressure.measuredAt)}` : ''}. Limite
                        configurado: até {vitalRanges.pressureSystolicMax}/{vitalRanges.pressureDiastolicMax} mmHg.
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.vitalDismissBtn,
                        {
                          backgroundColor: isDark ? colors.cardAlt : colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                      onPress={dismissPressureAlert}
                      accessibilityRole="button"
                      accessibilityLabel="Dispensar aviso de pressão"
                      hitSlop={8}
                    >
                      <Ionicons name="close" size={18} color={colors.dangerDark} />
                    </TouchableOpacity>
                  </View>
                </Card>
              )}
              {gHigh && (
                <Card
                  padding={14}
                  style={[styles.vitalAlertCard, { borderColor: colors.border }]}
                  accessibilityLabel="Glicemia acima da faixa configurada"
                >
                  <View style={styles.vitalAlertRow}>
                    <IconTile icon="bloodDrop" tone="alert" size={36} iconSize={25} />
                    <TouchableOpacity
                      style={{ flex: 1, minWidth: 0 }}
                      onPress={() => router.push('/vitals')}
                      accessibilityRole="button"
                      accessibilityLabel="Ver Pressão e glicemia"
                    >
                      <Text style={[styles.vitalAlertTitle, { color: colors.dangerDark }]}>
                        Glicemia acima da sua faixa
                      </Text>
                      <Text style={[styles.vitalAlertText, { color: colors.textBody }]}>
                        Última medição: {glucoseText}
                        {latestVitals?.glucose ? ` · ${formatTimeAgo(latestVitals.glucose.measuredAt)}` : ''}. Limite
                        configurado: até {vitalRanges.glucoseMax} mg/dL.
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.vitalDismissBtn,
                        {
                          backgroundColor: isDark ? colors.cardAlt : colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                      onPress={dismissGlucoseAlert}
                      accessibilityRole="button"
                      accessibilityLabel="Dispensar aviso de glicemia"
                      hitSlop={8}
                    >
                      <Ionicons name="close" size={18} color={colors.dangerDark} />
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

          {/* Métricas principais (mesmos dados de antes, com ícones Flaticon) */}
          <Reveal delay={120}>
            <View style={styles.metricsGrid}>
              <HomeMetricCard
                title="Peso atual"
                icon="measure"
                tone="weight"
                value={weightValueText}
                unit={currentWeight != null ? 'kg' : undefined}
                onPress={() => router.push('/progress')}
                style={{ flexGrow: 1, flexBasis: metricBasis }}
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
                  <View style={styles.metricChart}>
                    <LineChart
                      values={weightValues}
                      height={76}
                      color={category.weight}
                      highlightLabel={currentWeight != null ? `${weightValueText} kg` : undefined}
                      accessibilityLabel="Evolução do peso no período"
                    />
                  </View>
                )}
                {goalFraction != null && (
                  <View style={styles.goalWrap}>
                    <ProgressBar
                      value={goalFraction}
                      color={category.goal}
                      trackColor={softTrack}
                      accessibilityLabel="Progresso da meta de peso"
                    />
                    <Text style={[styles.goalText, { color: toneInk('goal', isDark, colors) }]}>
                      {Math.round(goalFraction * 100)}% da meta
                    </Text>
                  </View>
                )}
              </HomeMetricCard>

              <HomeMetricCard
                title="Glicemia"
                icon="bloodDrop"
                tone={gHigh ? 'alert' : 'glucose'}
                value={glucoseValue}
                unit={glucoseMatch ? glucoseUnit : undefined}
                pill={vitalStatusLabel(gStatusShown)}
                pillColor={vitalStatusColors(gStatusShown).color}
                pillBackground={vitalStatusColors(gStatusShown).background}
                onPress={() => router.push('/vitals')}
                style={{ flexGrow: 1, flexBasis: metricBasis }}
                subtitle={
                  latestVitals?.glucose
                    ? `${formatTimeAgo(latestVitals.glucose.measuredAt)}${gHigh ? ' · acima da sua faixa' : ''}`
                    : 'toque para medir'
                }
              >
                {!rangesActive && latestVitals?.glucose ? (
                  <Text style={[styles.rangeInactiveHint, { color: colors.textBody }]}>
                    Ative sua faixa em Ajustes para ver alertas de glicemia alta.
                  </Text>
                ) : null}
              </HomeMetricCard>

              <HomeMetricCard
                title="Proteína hoje"
                icon="chicken"
                tone="effect"
                value={proteinToday}
                unit="g"
                pill={proteinGoal > 0 ? `${Math.round((proteinToday / proteinGoal) * 100)}% da meta` : 'sem meta'}
                style={{ flexGrow: 1, flexBasis: metricBasis }}
                subtitle={proteinGoal > 0 ? `Meta diária: ${proteinGoal} g` : 'Defina uma meta em Ajustes'}
              >
                {proteinGoal > 0 && (
                  <ProgressBar
                    value={proteinToday / proteinGoal}
                    color={category.effect}
                    trackColor={softTrack}
                    accessibilityLabel="Progresso da meta de proteína"
                  />
                )}
                <View style={styles.macroRow}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.macroBtn,
                      { backgroundColor: itemSurface, borderColor: colors.border },
                      pressed && styles.pressed,
                    ]}
                    onPress={() => updateProtein(Math.max(0, proteinToday - 10))}
                    accessibilityRole="button"
                    accessibilityLabel="Remover 10 g de proteína"
                  >
                    <Ionicons name="remove" size={19} color={toneInk('effect', isDark, colors)} />
                  </Pressable>
                  <Text style={[styles.macroStep, { color: colors.textBody }]}>10 g</Text>
                  <Pressable
                    style={({ pressed }) => [
                      styles.macroBtn,
                      { backgroundColor: itemSurface, borderColor: colors.border },
                      pressed && styles.pressed,
                    ]}
                    onPress={() => updateProtein(proteinToday + 10)}
                    accessibilityRole="button"
                    accessibilityLabel="Adicionar 10 g de proteína"
                  >
                    <Ionicons name="add" size={19} color={toneInk('effect', isDark, colors)} />
                  </Pressable>
                </View>
              </HomeMetricCard>

              <HomeMetricCard
                title="Pressão"
                icon="pressure"
                tone={pHigh ? 'alert' : 'pressure'}
                value={pressureValue}
                unit={pressureMatch ? pressureUnit : undefined}
                pill={vitalStatusLabel(pStatusShown)}
                pillColor={vitalStatusColors(pStatusShown).color}
                pillBackground={vitalStatusColors(pStatusShown).background}
                onPress={() => router.push('/vitals')}
                style={{ flexGrow: 1, flexBasis: metricBasis }}
                subtitle={
                  latestVitals?.pressure
                    ? `${formatTimeAgo(latestVitals.pressure.measuredAt)}${pHigh ? ' · acima da sua faixa' : ''}`
                    : 'toque para medir'
                }
              >
                {!rangesActive && latestVitals?.pressure ? (
                  <Text style={[styles.rangeInactiveHint, { color: colors.textBody }]}>
                    Ative sua faixa em Ajustes para ver alertas de pressão alta.
                  </Text>
                ) : null}
              </HomeMetricCard>

              <HomeMetricCard
                title="Humor"
                icon="diary"
                tone="mood"
                value={moodAverage != null ? moodAverage.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—'}
                unit={moodAverage != null ? '/5' : undefined}
                onPress={() => router.push('/daily-log')}
                style={{ flexGrow: 1, flexBasis: metricBasis }}
                subtitle={
                  moodDaysWithData > 0
                    ? `Últimos 7 dias · ${moodDaysWithData} com humor registrado`
                    : 'Sem registros de humor nos últimos 7 dias'
                }
              >
                {moodBars.length > 0 && (
                  <View style={styles.metricChart}>
                    <BarChart
                      data={moodBars}
                      height={60}
                      color={category.mood}
                      accessibilityLabel="Humor nos últimos dias"
                    />
                  </View>
                )}
              </HomeMetricCard>

              <HomeMetricCard
                title="Calorias"
                icon="meal"
                tone="glucose"
                value={caloriesToday}
                unit="kcal"
                pill={calorieGoal > 0 ? `${Math.round((caloriesToday / calorieGoal) * 100)}% da meta` : 'sem meta'}
                style={{ flexGrow: 1, flexBasis: metricBasis }}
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
                      { backgroundColor: itemSurface, borderColor: colors.border },
                      pressed && styles.pressed,
                    ]}
                    onPress={() => updateCalories(Math.max(0, caloriesToday - 100))}
                    accessibilityRole="button"
                    accessibilityLabel="Remover 100 kcal"
                  >
                    <Ionicons name="remove" size={19} color={toneInk('glucose', isDark, colors)} />
                  </Pressable>
                  <Text style={[styles.macroStep, { color: colors.textBody }]}>100 kcal</Text>
                  <Pressable
                    style={({ pressed }) => [
                      styles.macroBtn,
                      { backgroundColor: itemSurface, borderColor: colors.border },
                      pressed && styles.pressed,
                    ]}
                    onPress={() => updateCalories(caloriesToday + 100)}
                    accessibilityRole="button"
                    accessibilityLabel="Adicionar 100 kcal"
                  >
                    <Ionicons name="add" size={19} color={toneInk('glucose', isDark, colors)} />
                  </Pressable>
                </View>
              </HomeMetricCard>

              {spent > 0 && (
                <HomeMetricCard
                  title="Investimento em estoque"
                  icon="goals"
                  tone="money"
                  value={formatCurrency(spent)}
                  pill="valor cadastrado no estoque"
                  onPress={() => router.push('/inventory')}
                  style={{ flexGrow: 1, flexBasis: metricBasis }}
                  subtitle={
                    dosesApplied > 0 && costPerApplied != null
                      ? `Gasto no mês: ${formatCurrency(monthSpent)} · Custo por dose aplicada: ${formatCurrency(costPerApplied)} (${dosesApplied} aplicada(s))`
                      : `Gasto no mês: ${formatCurrency(monthSpent)} · Nenhuma dose aplicada ainda`
                  }
                />
              )}
            </View>
          </Reveal>

          {/* Onde aplicar + Água */}
          <View style={[styles.interactiveGrid, isWide && styles.interactiveGridRow]}>
            {activeMed && (
              <Card padding={16} style={[styles.siteCard, isWide && styles.interactiveCol]}>
                <View style={styles.panelTitleRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.panelTitle, { color: colors.text }]}>Onde aplicar</Text>
                    <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>
                      Toque em um ponto para selecionar o local registrado.
                    </Text>
                  </View>
                  <IconTile icon="location" tone="goal" size={32} iconSize={22} />
                </View>
                <View style={styles.bodyPicker}>
                  <BodySiteMap
                    height={isWide ? 200 : 180}
                    recommendedId={recommendedSite.id}
                    lastUsedId={lastUsedSite?.id}
                    bodyColor={`${colors.purple}59`}
                    detailColor={colors.borderStrong}
                    onSelect={() => router.push('/injection-sites')}
                  />
                  <View style={styles.siteCopy}>
                    <Text style={[styles.siteOverline, { color: toneInk('goal', isDark, colors) }]}>
                      Sugestão de rotação
                    </Text>
                    <Text style={[styles.siteName, { color: colors.text }]}>{recommendedSite.label}</Text>
                    <Text style={[styles.siteHint, { color: colors.textBody }]}>
                      {recommendedSite.count === 0 ? 'Ainda não usado' : `Usado ${recommendedSite.count}x`} · alterne os
                      lados a cada aplicação
                    </Text>
                    <Text style={[styles.siteCaption, { color: colors.textMuted }]}>
                      O mapa só registra a escolha; não recomenda nem substitui orientação profissional.
                    </Text>
                  </View>
                </View>
              </Card>
            )}

            <Card padding={16} style={[styles.waterCard, isWide && styles.interactiveCol]}>
              <View style={styles.panelTitleRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.panelTitle, { color: colors.text }]}>Água</Text>
                  <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>
                    Registre a quantidade consumida hoje.
                  </Text>
                </View>
                <IconTile icon="water" tone="dose" size={32} iconSize={22} />
              </View>
              <View style={styles.waterTrackerWrap}>
                <WaterTracker
                  value={waterMl}
                  goal={waterGoal}
                  step={250}
                  onChange={updateWater}
                  saving={saveDailyLog.isPending}
                />
              </View>
            </Card>
          </View>

          {/* Resumo de hoje + Atalhos rápidos */}
          <View style={[styles.lowerGrid, isWide && styles.lowerGridRow]}>
            <Card padding={16} style={[styles.summaryCard, isWide && styles.lowerMain]}>
              <View style={styles.panelTitleRow}>
                <Text style={[styles.panelTitle, { color: colors.text }]}>Resumo de hoje</Text>
                <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>A partir dos seus registros</Text>
              </View>
              <View style={styles.summaryList}>
                <SummaryLine
                  icon="water"
                  tone="dose"
                  label="Água"
                  fraction={waterGoal > 0 ? waterMl / waterGoal : 0}
                  count={`${(waterMl / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / ${(waterGoal / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L`}
                  barColor={category.dose}
                  accessibilityLabel={`Água: ${waterGoal > 0 ? Math.round((waterMl / waterGoal) * 100) : 0}% da meta pessoal`}
                />
                <SummaryLine
                  icon="chicken"
                  tone="effect"
                  label="Proteína"
                  fraction={proteinGoal > 0 ? proteinToday / proteinGoal : 0}
                  count={
                    proteinGoal > 0
                      ? `${formatNumberBR(proteinToday)} / ${formatNumberBR(proteinGoal)} g`
                      : `${formatNumberBR(proteinToday)} g · sem meta`
                  }
                  barColor={category.effect}
                  accessibilityLabel={`Proteína: ${
                    proteinGoal > 0 ? Math.round((proteinToday / proteinGoal) * 100) : 0
                  }% da meta pessoal`}
                />
                <SummaryLine
                  icon="meal"
                  tone="glucose"
                  label="Calorias"
                  fraction={calorieGoal > 0 ? caloriesToday / calorieGoal : 0}
                  count={
                    calorieGoal > 0
                      ? `${formatNumberBR(caloriesToday)} / ${formatNumberBR(calorieGoal)} kcal`
                      : `${formatNumberBR(caloriesToday)} kcal · sem meta`
                  }
                  barColor={isDark ? colors.textMuted : colors.textSecondary}
                  accessibilityLabel={`Calorias: ${
                    calorieGoal > 0 ? Math.round((caloriesToday / calorieGoal) * 100) : 0
                  }% da meta pessoal`}
                />
              </View>
              <View style={[styles.summaryNote, { borderTopColor: colors.border }]}>
                <Text style={[styles.summaryNoteText, { color: colors.textMuted }]}>
                  Metas são definidas por você. As barras apenas comparam os registros às metas configuradas.
                </Text>
              </View>
            </Card>

            <Card padding={16} style={[styles.shortcutsCard, isWide && styles.lowerSide]}>
              <View style={styles.panelTitleRow}>
                <Text style={[styles.panelTitle, { color: colors.text }]}>Atalhos rápidos</Text>
                <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>Registrar agora</Text>
              </View>
              <View style={styles.quickGrid}>
                {quickActions.map((action) => (
                  <Pressable
                    key={action.to}
                    onPress={() => router.push(action.to as never)}
                    style={({ pressed }) => [
                      styles.quickLink,
                      { backgroundColor: itemSurface, borderColor: colors.border },
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={action.title}
                  >
                    <View style={[styles.quickIcon, { backgroundColor: categoryTintFor(action.tone, isDark) }]}>
                      <FlatIcon name={action.icon} size={22} />
                    </View>
                    <Text style={[styles.quickLinkText, { color: colors.textSecondary }]} numberOfLines={1}>
                      {action.title}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          </View>

          {/* Atividade recente */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Atividade recente</Text>
            <Card padding={12}>
              {periodData.events.length === 0 ? (
                <Text style={[styles.activityEmpty, { color: colors.textMuted }]}>
                  Nada registrado neste período.
                </Text>
              ) : (
                <View style={styles.recentGrid}>
                  {periodData.events.map((event) => {
                    const kind: { icon: FlatIconName; tone: CategoryTone } = event.key.startsWith('inj-')
                      ? { icon: 'syringe', tone: 'dose' }
                      : event.key.startsWith('se-')
                      ? { icon: 'effects', tone: 'effect' }
                      : { icon: 'measure', tone: 'weight' };
                    return (
                      <View
                        key={event.key}
                        style={[
                          styles.recentItem,
                          { backgroundColor: itemSurface, borderColor: colors.border },
                          isWide && styles.recentItemWide,
                        ]}
                      >
                        <IconTile icon={kind.icon} tone={kind.tone} size={30} iconSize={21} />
                        <View style={styles.recentCopy}>
                          <Text style={[styles.recentTitle, { color: colors.text }]} numberOfLines={1}>
                            {event.title}
                          </Text>
                          <Text style={[styles.recentSub, { color: colors.textMuted }]} numberOfLines={1}>
                            {event.detail} · {formatDate(event.at, true)}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </Card>
          </View>

          {/* Efeitos ativos */}
          {activeSideEffects && activeSideEffects.length > 0 && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Efeitos ativos</Text>
              <Card padding={0}>
                {activeSideEffects.slice(0, 3).map((se, index) => (
                  <View
                    key={se.id}
                    style={[
                      styles.listRow,
                      index > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                    ]}
                  >
                    <IconTile icon="effects" tone="effect" size={32} iconSize={22} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.listTitle, { color: colors.text }]} numberOfLines={1}>
                        {se.name}
                      </Text>
                      <Text style={[styles.listSub, { color: colors.textMuted }]}>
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
                  <View style={[styles.cardFooter, { borderTopWidth: 1, borderTopColor: colors.border }]}>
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
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Tendência de peso</Text>
              <View
                style={[
                  styles.periodRow,
                  { backgroundColor: segmentedTrack, borderColor: colors.border },
                ]}
                accessibilityRole="tablist"
                accessibilityLabel="Período da tendência de peso"
              >
                {PERIODS.map((p) => {
                  const active = period === p;
                  return (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setPeriod(p)}
                      style={[
                        styles.periodButton,
                        active && { backgroundColor: segmentedActive, borderColor: colors.border },
                      ]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`Últimos ${p} dias`}
                    >
                      <Text
                        style={[
                          styles.periodLabel,
                          { color: active ? segmentedActiveText : colors.textMuted },
                          active && styles.periodLabelActive,
                        ]}
                      >
                        {p}d
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <Card padding={16} style={styles.chartCard}>
              {periodData.weights.length > 0 ? (
                <>
                  <WeightChart
                    points={periodData.weights.map((p) => ({ date: p.measuredAt, weight: p.weight }))}
                    height={130}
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
                  <Text style={[styles.emptyChartText, { color: colors.textMuted }]}>
                    Nenhuma medição nos últimos {period} dias
                  </Text>
                  <Button variant="outline" size="small" onPress={() => router.push('/progress')}>
                    Registrar peso
                  </Button>
                </View>
              )}
            </Card>
          </View>

          {/* Insights — sempre visível, apenas com o estilo novo */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Insights</Text>
            {insights.length === 0 ? (
              <Card padding={16}>
                <Text style={[styles.activityEmpty, { color: colors.textMuted }]}>
                  Ainda não há registros suficientes para gerar insights. Continue anotando doses, peso, efeitos e o
                  diário.
                </Text>
              </Card>
            ) : (
              <View style={styles.insightList}>
                {insights.map((insight) => {
                  const insightTone: CategoryTone =
                    insight.tone === 'positive' ? 'stock' : insight.tone === 'attention' ? 'effect' : 'weight';
                  return (
                    <Card
                      key={insight.id}
                      padding={14}
                      style={[styles.insightCard, { borderLeftColor: category[insightTone] }]}
                    >
                      <Text style={[styles.insightTitle, { color: colors.text }]}>{insight.title}</Text>
                      <Text style={[styles.insightDetail, { color: colors.textBody }]}>{insight.detail}</Text>
                      <Text style={[styles.insightBasis, { color: colors.textMuted }]}>Base: {insight.basis}</Text>
                    </Card>
                  );
                })}
              </View>
            )}
            <Text style={[styles.insightNote, { color: colors.textMuted }]}>
              Correlações observadas nos seus próprios registros. Não indicam causa e não substituem orientação médica.
            </Text>
          </View>

          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <Text style={[styles.footerText, { color: colors.textMuted }]}>VITRACK · Acompanhamento pessoal</Text>
            <Text style={[styles.footerText, { color: colors.textMuted }]}>
              Dados salvos localmente no seu dispositivo
            </Text>
          </View>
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
  root: { flex: 1, backgroundColor: '#f4f5f7' },
  scroll: { flex: 1 },
  content: { paddingTop: 20, paddingBottom: 120, gap: 14 },
  inner: { width: '100%', maxWidth: 1240, alignSelf: 'center', gap: 14 },

  iconTile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },

  pageHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  headerText: { flex: 1, minWidth: 180, gap: 4 },
  pageTitle: { fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, color: '#14243b' },
  pageSubtitle: { fontSize: 13.5, lineHeight: 20, color: '#6b7a90' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  dateChipText: { fontSize: 12.5, fontWeight: '700' },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 38,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
  },
  streakText: { fontSize: 13, fontWeight: '800' },

  weekPanel: { padding: 14, paddingHorizontal: 16, borderRadius: 18, gap: 10 },
  weekLegend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDotDone: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  legendDotPending: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderStyle: 'dashed' },
  legendDotToday: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  legendText: { fontSize: 12, color: '#52657e', fontWeight: '600' },

  heroGrid: { gap: 12 },
  heroGridRow: { flexDirection: 'row', alignItems: 'stretch', gap: 14 },
  heroMain: { flexGrow: 1.55, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  heroSide: { flexGrow: 0.75, flexShrink: 1, flexBasis: 0, minWidth: 0, alignSelf: 'stretch' },

  nextCard: { borderRadius: 18, overflow: 'hidden' },
  nextTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 14,
    paddingHorizontal: 16,
  },
  medInfo: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  medIcon: { width: 40, height: 40, borderRadius: 13, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  medName: { fontSize: 15.5, fontWeight: '800' },
  medDose: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  historyLink: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  nextDivider: { height: 1 },
  nextBody: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  nextCopy: { flex: 1, minWidth: 0 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, textTransform: 'uppercase' },
  nextTitle: { fontSize: 21, lineHeight: 26, fontWeight: '800', letterSpacing: -0.4, marginTop: 8, marginBottom: 5 },
  nextDetailRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  nextDetailText: { fontSize: 12.5, fontWeight: '600' },
  sepDot: { width: 3, height: 3, borderRadius: 2 },
  nextCountdown: { fontSize: 12.5, fontWeight: '700' },
  nextHelp: { fontSize: 12, lineHeight: 17, marginTop: 7 },
  nextActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  nextActionsWrap: { flexWrap: 'nowrap', flexDirection: 'column', alignItems: 'stretch' },
  nextActionBtn: { width: '100%' },
  doseArt: {
    width: 86,
    height: 86,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  doseArtCompact: { width: 56, height: 56, borderRadius: 16 },

  postBox: { margin: 14, marginTop: 12, borderRadius: 14, padding: 14, gap: 6 },
  postTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  postTitle: { fontSize: 14, fontWeight: '800' },
  postText: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  retroBox: {
    marginHorizontal: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  retroText: { fontSize: 12.5, lineHeight: 18 },
  noInjRow: {
    margin: 14,
    marginTop: 12,
    padding: 14,
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  noInjText: { fontSize: 13.5, fontWeight: '600' },

  emptyCard: { justifyContent: 'center' },
  emptyContent: { alignItems: 'center', gap: 10 },
  emptyIconBox: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '800' },
  emptyDesc: { fontSize: 13, textAlign: 'center', maxWidth: 280, lineHeight: 18 },

  adherenceCard: { gap: 10, borderRadius: 18 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  cardTitle: { fontSize: 14.5, fontWeight: '800', letterSpacing: -0.1, color: '#14243b', flexShrink: 1 },
  adherenceBody: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  adherenceCopy: { flex: 1, minWidth: 0, gap: 3 },
  adherenceCopyStrong: { fontSize: 13, fontWeight: '800' },
  adherenceCopyText: { fontSize: 12, lineHeight: 17 },
  adherenceOnTime: { fontSize: 12, fontWeight: '800', marginTop: 2 },
  adherenceEmpty: { alignItems: 'center', gap: 8, paddingVertical: 18, paddingHorizontal: 8, flex: 1 },
  adherenceEmptyText: { fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
  adherenceTreat: { fontSize: 12, fontWeight: '600' },
  adherenceStreakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  adherenceStreakValue: { fontSize: 12.5, fontWeight: '800' },
  adherenceStreakHint: { fontSize: 11, lineHeight: 15, marginTop: 1 },
  adherenceFoot: { borderTopWidth: 1, paddingTop: 8, marginTop: 'auto' },
  adherenceFootText: { fontSize: 11.5, lineHeight: 15 },

  alertCard: { gap: 8, borderRadius: 18, borderWidth: 1 },
  alertHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  alertTitle: { flex: 1, fontSize: 14.5, fontWeight: '800' },
  alertText: { fontSize: 12.5, lineHeight: 18 },
  alertActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
    flexWrap: 'wrap',
  },
  alertLinkBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingHorizontal: 2 },
  alertLink: { fontSize: 13, fontWeight: '800' },
  dismissChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  dismissChipText: { fontSize: 12.5, fontWeight: '700' },

  vitalAlertsWrap: { gap: 8 },
  vitalAlertCard: { borderWidth: 1, borderRadius: 18 },
  vitalAlertRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  vitalAlertTitle: { fontSize: 14, fontWeight: '800' },
  vitalAlertText: { fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  vitalDismissBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  vitalAlertNote: { fontSize: 11.5, lineHeight: 16, paddingHorizontal: 4 },

  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { minWidth: 0, gap: 8, borderRadius: 18 },
  metricHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metricLabel: { flex: 1, fontSize: 12.5, fontWeight: '700', color: '#52657e' },
  metricIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  metricValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' },
  metricValue: { fontSize: 25, lineHeight: 29, fontWeight: '800', letterSpacing: -0.6, color: '#14243b' },
  metricUnit: { fontSize: 12.5, fontWeight: '700', color: '#6b7a90' },
  metricPill: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  metricPillText: { fontSize: 11.5, fontWeight: '700' },
  metricSubtitle: { fontSize: 12, lineHeight: 17, color: '#52657e' },
  metricChart: { marginTop: 2 },
  goalWrap: { gap: 4 },
  goalText: { fontSize: 12, fontWeight: '700' },
  macroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  macroBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  macroStep: { fontSize: 12, fontWeight: '600' },
  rangeInactiveHint: { fontSize: 11.5, lineHeight: 16 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },

  interactiveGrid: { gap: 14 },
  interactiveGridRow: { flexDirection: 'row', alignItems: 'stretch', gap: 14 },
  interactiveCol: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  siteCard: { borderRadius: 18, gap: 8 },
  panelTitleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  panelTitle: { fontSize: 14.5, fontWeight: '800', letterSpacing: -0.1, color: '#14243b' },
  panelSubtitle: { fontSize: 12, lineHeight: 17, marginTop: 3, color: '#6b7a90' },
  bodyPicker: { alignItems: 'center', gap: 4, paddingTop: 4 },
  siteCopy: { width: '100%', alignItems: 'center', gap: 3, paddingTop: 2 },
  siteOverline: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  siteName: { fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  siteHint: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  siteCaption: { fontSize: 11, lineHeight: 15, textAlign: 'center', maxWidth: 300, marginTop: 3 },
  waterCard: { borderRadius: 18, gap: 8 },
  waterTrackerWrap: { alignItems: 'center', paddingTop: 2 },

  lowerGrid: { gap: 14 },
  lowerGridRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  lowerMain: { flexGrow: 1.2, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  lowerSide: { flexGrow: 0.8, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  summaryCard: { borderRadius: 18, gap: 12 },
  summaryList: { gap: 12 },
  summaryLine: { gap: 6 },
  summaryLineHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  summaryNameRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  summaryName: { fontSize: 12.5, fontWeight: '700' },
  summaryCount: { fontSize: 12, fontWeight: '800', flexShrink: 1 },
  summaryNote: { borderTopWidth: 1, paddingTop: 10, marginTop: 2 },
  summaryNoteText: { fontSize: 11.5, lineHeight: 16 },
  shortcutsCard: { borderRadius: 18, gap: 10 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 0,
    minHeight: 48,
    padding: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  quickIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  quickLinkText: { flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: '800' },

  section: { gap: 10 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  sectionTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  recentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flexGrow: 1,
    flexBasis: '100%',
    minWidth: 0,
    padding: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  recentItemWide: { flexBasis: '31%' },
  recentCopy: { flex: 1, minWidth: 0 },
  recentTitle: { fontSize: 12.5, fontWeight: '800' },
  recentSub: { fontSize: 11.5, marginTop: 2 },
  activityEmpty: { padding: 14, fontSize: 13, textAlign: 'center', lineHeight: 18 },

  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  listTitle: { fontSize: 14, fontWeight: '700' },
  listSub: { fontSize: 12, marginTop: 1 },
  cardFooter: { padding: 8, alignItems: 'center' },

  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  periodButton: {
    minHeight: 44,
    minWidth: 48,
    paddingHorizontal: 10,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  periodLabel: { fontSize: 12.5, fontWeight: '700' },
  periodLabelActive: { fontWeight: '800' },
  chartCard: { alignItems: 'center', borderRadius: 18 },
  chartDesc: { fontSize: 12.5, textAlign: 'center', marginTop: 6, lineHeight: 18 },
  emptyChart: { paddingVertical: 16, alignItems: 'center', gap: 10 },
  emptyChartText: { fontSize: 13, textAlign: 'center' },

  insightList: { gap: 8 },
  insightCard: { borderRadius: 18, borderLeftWidth: 4 },
  insightTitle: { fontSize: 14, fontWeight: '800' },
  insightDetail: { fontSize: 13, lineHeight: 19, marginTop: 3 },
  insightBasis: { fontSize: 11.5, marginTop: 5 },
  insightNote: { fontSize: 11.5, lineHeight: 16 },

  footer: { paddingTop: 14, alignItems: 'center', gap: 4, borderTopWidth: 1, marginTop: 2 },
  footerText: { fontSize: 12 },
});
