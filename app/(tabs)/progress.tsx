'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, StatCard, Badge, WeightTrendChart, WeightJourneyChart, MedicationLevelChart, AppAlert, DateField, AppIcon, ProgressRing, EmptyState, ToneIcon, HistoryFooter, HistoryMonthHeader, useProgressiveList } from '@/components/ui';
import { groupByMonth } from '@/utils/history';
import { formatDateOnly, formatDose, formatTimeAgo } from '@/utils/format';
import { formatGlucose, formatPressure, type GlucoseUnit } from '@/utils/vitals';
import { useWeightEntries, useLatestWeight, useCreateWeightEntry, useUpdateWeightEntry, useDeleteWeightEntry, useActiveMedication, useInjections, useSettings, useUpdateSetting, useSideEffects, useDailyLogs, useBodyMeasurements, useVitalSigns, useTreatmentPhaseHistory } from '@/hooks';
import { exportReportCsv, exportReportPdf, dateOnly } from '@/utils/export';
import { buildConsultationReport } from '@/utils/consultationReport';
import { buildLevelSeries, isValidHalfLife, levelAt, peakLevel, resolveHalfLifeHours, type DoseEvent } from '@/utils/medicationLevel';
import { filterWeightsByPeriod, pickReferenceWeight, previousWeightChange } from '@/utils/weight';
import { buildTreatmentTimeline, normalizePhase, phaseLabel, postTreatmentWeightChange } from '@/utils/treatmentPhase';
import { forecastGoalDate, goalProgress, validateWeightGoal, weeklyTrend } from '@/utils/weightGoal';
import { themed, useTheme } from '@/theme';
import { category, categoryInk } from '@/theme/tokens';

const DAY = 24 * 60 * 60 * 1000;

export default function ProgressScreen() {
  const { colors, isDark } = useTheme(); // assina mudanças de tema — as cores vêm de themed()
  const softTrack = isDark ? colors.cardPressed : '#ffffff';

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
  const [levelPeriod, setLevelPeriod] = useState<30 | 90>(30);
  const [journeyDays, setJourneyDays] = useState<30 | 90 | 180 | 0>(90);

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
  const [weightPeriod, setWeightPeriod] = useState<7 | 30 | 90 | 0>(30);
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
  const chartWeights = filterWeightsByPeriod(entries, weightPeriod === 0 ? null : weightPeriod).map((entry) => ({
    measuredAt: entry.measuredAt,
    weight: entry.weight,
  }));

  const goalPct = goalProgress(referenceWeight, currentWeightValue, savedGoalKg);
  const goalForecast = forecastGoalDate(currentWeightValue, savedGoalKg, weeklyTrend(entries));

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
      .join(' • ') || 'Shotsy — acompanhamento GLP-1',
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
    } catch (error) {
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
    try {
      await exportReportPdf(reportData());
    } catch (error) {
      AppAlert.alert('Não foi possível exportar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await exportReportCsv(reportData());
    } catch (error) {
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


  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.pageTitle}>Progresso</Text>
          <Text style={styles.pageSubtitle}>Acompanhe sua evolução</Text>
        </View>
        <Button variant="primary" onPress={() => setShowModal(true)}>
          <Ionicons name="add-outline" size={18} color="#fff" />
          <Text> Registrar</Text>
        </Button>
      </View>

      {/* Stats Cards */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Resumo</Text>
        <View style={styles.grid}>
          <StatCard
            title="Peso Atual"
            value={currentWeightValue != null ? formatDose(currentWeightValue, 'kg') : '—'}
            delta={prevChange?.delta}
            deltaLabel={
              prevChange
                ? `vs ${formatDateOnly(prevChange.previous.measuredAt).slice(0, 5)} (${formatTimeAgo(prevChange.previous.measuredAt)})`
                : 'sem registro anterior'
            }
            deltaColor={prevChange == null ? '#71717a' : prevChange.delta < 0 ? '#15803d' : prevChange.delta > 0 ? '#dc2626' : '#71717a'}
            icon={<AppIcon name="scale" size={18} color="#3b82f6" />}
            color="#3b82f6"
          />
          <StatCard
            title="IMC"
            value={latestWeight?.bmi ? latestWeight.bmi.toFixed(1) : '—'}
            icon={<AppIcon name="stats-chart" size={18} color="#f97316" />}
            color="#f97316"
          />
          <StatCard
            title="Total Perdido"
            value={totalLostKg != null ? `${formatDose(Math.abs(totalLostKg), 'kg')}${totalLostKg < 0 ? ' (ganho)' : ''}` : '—'}
            delta={totalLostPct != null ? (totalLostKg != null && totalLostKg >= 0 ? -Math.abs(totalLostPct) : Math.abs(totalLostPct)) : undefined}
            deltaLabel="% do peso de referência"
            deltaColor={totalLostKg == null ? '#71717a' : totalLostKg > 0 ? '#15803d' : totalLostKg < 0 ? '#dc2626' : '#71717a'}
            trend={totalLostKg != null && totalLostKg > 0 ? 'down' : totalLostKg != null && totalLostKg < 0 ? 'up' : 'neutral'}
            icon={<AppIcon name="trending-down" size={18} color="#15803d" />}
            color="#15803d"
          />
          <StatCard
            title="Registros"
            value={entries.length}
            icon={<AppIcon name="create" size={18} color="#8b5cf6" />}
            color="#8b5cf6"
          />
        </View>
      </View>

      {/* Gráfico de Peso */}
      {/* Evolução do peso */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.titleRow}>
            <ToneIcon name="trending-up" tone="weight" />
            <Text style={styles.sectionTitle}>Evolução do peso</Text>
          </View>
          <View style={styles.levelPeriods}>
            {([7, 30, 90, 0] as const).map((days) => (
              <TouchableOpacity
                key={days}
                style={[styles.levelPeriod, weightPeriod === days && styles.levelPeriodActive]}
                onPress={() => setWeightPeriod(days)}
                accessibilityRole="button"
                accessibilityState={{ selected: weightPeriod === days }}
                accessibilityLabel={days === 0 ? 'Todo o período' : `Últimos ${days} dias`}
              >
                <Text style={[styles.levelPeriodText, weightPeriod === days && styles.levelPeriodTextActive]}>
                  {days === 0 ? 'Tudo' : `${days}d`}
                </Text>
              </TouchableOpacity>
            ))}
            
          <Button variant="ghost" size="small" onPress={() => router.push('/measurements?tab=composicao')}>
            Medidas e composição
          </Button>
        </View>
        </View>

        <Card style={styles.referenceCard} tone="weight">
          <ToneIcon name="scale" tone="weight" boxSize={34} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.referenceLabel, { color: categoryInk.weight }]}>Peso de referência</Text>
            <Text style={[styles.referenceValue, { color: colors.text }]}>
              {referenceEntry ? `${formatDose(referenceEntry.weight, 'kg')} · ${formatDateOnly(referenceEntry.measuredAt)}` : 'Sem registros'}
            </Text>
            <Text style={styles.referenceHint}>
              {manualRefId
                ? 'Escolhido manualmente'
                : activeMed
                ? `Mais próximo do início do tratamento (${formatDateOnly(activeMed.startDate)})`
                : 'Primeiro registro'}
            </Text>
          </View>
          {entries.length > 0 && (
            <Button variant="ghost" size="small" onPress={() => setRefModalVisible(true)}>
              Alterar
            </Button>
          )}
        </Card>

        {timeline.length > 0 && (
          <Card style={styles.timelineCard} tone="pressure">
            <View style={styles.titleRow}>
              <ToneIcon name="git-branch" tone="pressure" size={15} boxSize={28} />
              <Text style={[styles.timelineTitle, { color: categoryInk.pressure }]}>Linha do tempo do tratamento</Text>
            </View>
            {timeline.slice(-8).map((item, index) => (
              <View key={`${item.at}-${item.kind}-${index}`} style={styles.timelineRow}>
                <View style={[styles.timelineDot, item.kind === 'phase' && styles.timelineDotPhase, item.kind === 'lastDose' && styles.timelineDotLast]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.timelineItemTitle}>{item.title}</Text>
                  {item.detail ? <Text style={styles.timelineItemDetail}>{item.detail}</Text> : null}
                </View>
                <Text style={styles.timelineDate}>{formatDateOnly(item.at).slice(0, 5)}</Text>
              </View>
            ))}
          </Card>
        )}

        {treatmentPhase === 'off' && (
          <Card style={styles.postCard} tone="diary">
            <View style={styles.titleRow}>
              <ToneIcon name="flag" tone="diary" size={15} boxSize={28} />
              <Text style={[styles.timelineTitle, { color: categoryInk.diary }]}>Pós-tratamento (descritivo)</Text>
            </View>
            <Text style={styles.referenceHint}>
              {lastDoseAt
                ? `\u00daltima dose: ${formatDateOnly(lastDoseAt)}. Varia\u00e7\u00e3o de peso desde a \u00faltima dose, sem interpreta\u00e7\u00e3o cl\u00ednica.`
                : 'Nenhuma dose registrada at\u00e9 o momento.'}
            </Text>
            <View style={styles.postRow}>
              {postChanges.map(({ days, change }) => (
                <View key={days} style={styles.postBox}>
                  <Text style={styles.postDays}>{days} dias</Text>
                  <Text style={styles.postValue}>
                    {change ? `${change.deltaKg > 0 ? '+' : ''}${formatDose(change.deltaKg, 'kg')}` : '\u2014'}
                  </Text>
                  <Text style={styles.postHint}>{change ? `${formatDateOnly(change.fromAt).slice(0, 5)} \u2192 ${formatDateOnly(change.toAt).slice(0, 5)}` : 'sem pesagens na janela'}</Text>
                </View>
              ))}
            </View>
          </Card>
        )}

        <Card style={styles.chartCard} tone="weight">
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
            <Text style={styles.chartFootnote}>
              Última variação: {prevChange.delta > 0 ? '+' : ''}
              {formatDose(prevChange.delta, 'kg')} vs {formatDateOnly(prevChange.previous.measuredAt)} (
              {formatTimeAgo(prevChange.previous.measuredAt)})
            </Text>
          )}
        </Card>
      </View>

      {/* Jornada: peso + doses */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.titleRow}>
            <ToneIcon name="analytics" tone="dose" />
            <Text style={styles.sectionTitle}>Peso + doses</Text>
          </View>
          <View style={styles.levelPeriods}>
            {([30, 90, 180, 0] as const).map((days) => (
              <TouchableOpacity
                key={days}
                style={[styles.levelPeriod, journeyDays === days && styles.levelPeriodActive]}
                onPress={() => setJourneyDays(days)}
                accessibilityRole="button"
                accessibilityState={{ selected: journeyDays === days }}
                accessibilityLabel={days === 0 ? 'Todo o período' : `Últimos ${days} dias`}
              >
                <Text style={[styles.levelPeriodText, journeyDays === days && styles.levelPeriodTextActive]}>
                  {days === 0 ? 'Tudo' : `${days}d`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        <Card style={styles.chartCard} tone="dose">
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
              actionLabel={entries.length >= 2 && journeyDays !== 0 ? 'Ver tudo' : entries.length < 2 ? 'Registrar peso' : undefined}
              onAction={entries.length >= 2 && journeyDays !== 0 ? () => setJourneyDays(0) : entries.length < 2 ? () => setShowModal(true) : undefined}
              tone="dose"
            />
          )}
        </Card>
      </View>

      {/* Meta de peso */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.titleRow}>
            <ToneIcon name="trophy" tone="goal" />
            <Text style={styles.sectionTitle}>Meta de peso</Text>
          </View>
          {savedGoalKg != null && (
            <Button variant="ghost" size="small" onPress={openGoalModal}>
              Editar
            </Button>
          )}
        </View>
        <Card style={styles.goalCard} tone="goal">
          {savedGoalKg == null ? (
            <View style={styles.goalEmpty}>
              <Text style={styles.goalEmptyText}>Nenhuma meta definida.</Text>
              <Button variant="outline" size="small" onPress={openGoalModal}>
                Definir meta
              </Button>
            </View>
          ) : (
            <>
              <View style={styles.goalHeader}>
                <Text style={styles.goalValue}>{formatDose(savedGoalKg, 'kg')}</Text>
                {savedGoalDate != null && (
                  <Text style={styles.goalDate}>até {formatDateOnly(savedGoalDate)}</Text>
                )}
              </View>
              <View style={styles.goalRingRow}>
                <ProgressRing
                  progress={(goalPct ?? 0) / 100}
                  size={104}
                  strokeWidth={11}
                  color={category.goal}
                  trackColor={softTrack}
                  value={goalPct != null ? `${goalPct}%` : '?'}
                  caption="da meta"
                  accessibilityLabel="Progresso da meta de peso"
                />
                <View style={styles.goalRingInfo}>
                  <Text style={styles.goalMeta}>Peso de referência: {referenceWeight != null ? formatDose(referenceWeight, 'kg') : '—'}</Text>
                  <Text style={styles.goalMeta}>Peso atual: {currentWeightValue != null ? formatDose(currentWeightValue, 'kg') : '—'}</Text>
                  {goalForecast != null ? (
                    <Text style={styles.goalMeta}>Previsão: {formatDateOnly(goalForecast)}</Text>
                  ) : (
                    <Text style={styles.goalMeta}>Sem dados suficientes para prever uma data.</Text>
                  )}
                </View>
              </View>
              <Text style={styles.goalNote}>
                Previsão matemática baseada nos seus registros; não é promessa nem orientação médica.
              </Text>
            </>
          )}
        </Card>
      </View>

      {/* Nível estimado do medicamento */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.titleRow}>
            <ToneIcon name="water" tone="pressure" />
            <Text style={styles.sectionTitle}>Nível estimado</Text>
          </View>
          <View style={styles.levelPeriods}>
            {([30, 90] as const).map((days) => (
              <TouchableOpacity
                key={days}
                style={[styles.levelPeriod, levelPeriod === days && styles.levelPeriodActive]}
                onPress={() => setLevelPeriod(days)}
                accessibilityRole="button"
                accessibilityState={{ selected: levelPeriod === days }}
                accessibilityLabel={`Últimos ${days} dias`}
              >
                <Text style={[styles.levelPeriodText, levelPeriod === days && styles.levelPeriodTextActive]}>
                  {days}d
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        <Card style={styles.chartCard} tone="pressure">
          {!isValidHalfLife(levelData.halfLife) ? (
            <View style={styles.emptyChart}>
              <AppIcon name="water" size={32} color="#3b82f6" />
              <Text style={styles.emptyChartText}>Curva indisponível</Text>
              <Text style={styles.emptyChartDesc}>
                Este medicamento não tem meia-vida cadastrada. Você pode informar a meia-vida em Ajustes → Adesão e referências. É apenas uma estimativa, não uma medição.</Text>
            </View>
          ) : levelData.series.length === 0 || levelData.peak === 0 ? (
            <View style={styles.emptyChart}>
              <AppIcon name="water" size={32} color="#3b82f6" />
              <Text style={styles.emptyChartText}>Sem aplicações no período</Text>
              <Text style={styles.emptyChartDesc}>
                Registre uma aplicação para ver a curva estimada de nível.
              </Text>
            </View>
          ) : (
            <MedicationLevelChart points={levelData.series} unit={levelData.unit} height={150} />
          )}
        </Card>
      </View>

      {/* Composição Corporal */}
      {(latestWeight?.bodyFat || latestWeight?.muscleMass) && (
        <View style={styles.section}>
          <View style={styles.titleRow}>
            <ToneIcon name="body" tone="mood" />
            <Text style={styles.sectionTitle}>Composição Corporal</Text>
          </View>
          <View style={styles.grid}>
            {latestWeight?.bodyFat && (
              <StatCard
                title="% Gordura"
                value={`${latestWeight.bodyFat}%`}
                icon={<AppIcon name="flame" size={18} color="#f97316" />}
                color="#f97316"
              />
            )}
            {latestWeight?.muscleMass && (
              <StatCard
                title="Massa Muscular"
                value={`${latestWeight.muscleMass} kg`}
                icon={<AppIcon name="barbell" size={18} color="#8b5cf6" />}
                color="#8b5cf6"
              />
            )}
          </View>
        </View>
      )}

      {/* Histórico */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.titleRow}>
            <ToneIcon name="time" tone="calendar" />
            <Text style={styles.sectionTitle}>Histórico ({entries.length})</Text>
          </View>
          <Text style={styles.historyOrderText}>Mais recentes primeiro</Text>
        </View>
        {entries.length === 0 ? (
          <Card style={styles.emptyCard} tone="weight">
            <AppIcon name="scale" size={44} color={categoryInk.weight} />
            <Text style={styles.emptyText}>Nenhum registro de peso</Text>
            <Text style={styles.emptyDesc}>Toque em “Registrar” para começar</Text>
          </Card>
        ) : (
          <>
            {groupedWeightHistory.map((group) => (
              <View key={group.key} style={styles.historyGroup}>
                <HistoryMonthHeader label={group.label} count={group.items.length} tone="weight" />
                <View style={styles.list}>
                  {group.items.map((entry) => (
                    <Card key={entry.id} style={styles.entryCard}>
                      <View style={styles.entryRow}>
                        <View style={styles.entryDate}>
                          <Text style={styles.entryDay}>{new Date(entry.measuredAt).getDate()}</Text>
                          <Text style={styles.entryMonth}>
                            {new Date(entry.measuredAt).toLocaleDateString('pt-BR', { month: 'short' })}
                          </Text>
                        </View>
                        <View style={styles.entryInfo}>
                          <View style={styles.entryMain}>
                            <Text style={styles.entryWeight}>{formatDose(entry.weight, 'kg')}</Text>
                            {entry.bmi && <Text style={styles.entryBMI}>IMC: {entry.bmi}</Text>}
                          </View>
                          <View style={styles.entryMeta}>
                            {entry.bodyFat && <Badge variant="default" size="small">{entry.bodyFat}% gordura</Badge>}
                            {entry.muscleMass && <Badge variant="default" size="small">{entry.muscleMass} kg músculo</Badge>}
                          </View>
                          {entry.notes && <Text style={styles.entryNotes}>{entry.notes}</Text>}
                        </View>
                        <View style={styles.entryActions}>
                          <Button
                            variant="outline"
                            size="small"
                            accessibilityLabel="Editar registro de peso"
                            onPress={() => openEditModal(entry)}
                          >
                            <Ionicons name="create-outline" size={16} color="#3b82f6" />
                          </Button>
                          <Button
                            variant="outline"
                            size="small"
                            accessibilityLabel="Excluir registro de peso"
                            onPress={() => handleDelete(entry)}
                          >
                            <Ionicons name="trash-outline" size={16} color="#ef4444" />
                          </Button>
                        </View>
                      </View>
                    </Card>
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

      {/* Export / PDF */}
      <View style={styles.section}>
        <View style={styles.titleRow}>
          <ToneIcon name="document-text" tone="effect" />
          <Text style={styles.sectionTitle}>Relatórios</Text>
        </View>
        <View style={styles.grid}>
          <Card onPress={handleExportPdf} style={styles.actionCard} tone="alert">
            <View style={[styles.actionIconBox, { backgroundColor: categoryInk.alert }]}>
              <AppIcon name="document-text" size={22} color="#ffffff" />
            </View>
            <Text style={[styles.actionTitle, { color: categoryInk.alert }]}>Exportar PDF</Text>
            <Text style={[styles.actionDesc, { color: colors.textBody }]}>{exporting ? 'Gerando…' : 'Para levar ao médico'}</Text>
          </Card>
          <Card onPress={handleExportCsv} style={styles.actionCard} tone="dose">
            <View style={[styles.actionIconBox, { backgroundColor: categoryInk.dose }]}>
              <AppIcon name="stats-chart" size={22} color="#ffffff" />
            </View>
            <Text style={[styles.actionTitle, { color: categoryInk.dose }]}>Exportar CSV</Text>
            <Text style={[styles.actionDesc, { color: colors.textBody }]}>{exporting ? 'Gerando…' : 'Para planilhas'}</Text>
          </Card>
          <Card onPress={handleConsultationReport} style={styles.actionCard} tone="pressure">
            <View style={[styles.actionIconBox, { backgroundColor: categoryInk.pressure }]}>
              <AppIcon name="clipboard" size={22} color="#ffffff" />
            </View>
            <Text style={[styles.actionTitle, { color: categoryInk.pressure }]}>Relatório de consulta</Text>
            <Text style={[styles.actionDesc, { color: colors.textBody }]}>
              {exporting ? 'Gerando…' : '1 página em PDF (90 dias)'}
            </Text>
          </Card>
        </View>
      </View>

      {/* Modal Registrar Peso */}
      <Modal visible={showModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setShowModal(false);
              resetForm();
            }}
          />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingEntry ? 'Editar Peso' : 'Registrar Peso'}</Text>
              <TouchableOpacity onPress={() => { setShowModal(false); resetForm(); }}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <View style={styles.formRow}>
                <Input
                  label="Peso (kg) *"
                  value={formData.weight}
                  onChangeText={v => setFormData({ ...formData, weight: v })}
                  placeholder="Ex: 75.5"
                  keyboardType="decimal-pad"
                />
                <Input
                  label="Altura (cm)"
                  value={formData.height}
                  onChangeText={v => setFormData({ ...formData, height: v })}
                  placeholder="Ex: 175"
                  keyboardType="numeric"
                />
              </View>

              <View style={styles.formRow}>
                <Input
                  label="% Gordura"
                  value={formData.bodyFat}
                  onChangeText={v => setFormData({ ...formData, bodyFat: v })}
                  placeholder="Ex: 25"
                  keyboardType="decimal-pad"
                />
                <Input
                  label="Massa Muscular (kg)"
                  value={formData.muscleMass}
                  onChangeText={v => setFormData({ ...formData, muscleMass: v })}
                  placeholder="Ex: 55"
                  keyboardType="decimal-pad"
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
                onChangeText={v => setFormData({ ...formData, notes: v })}
                placeholder="Como você se sente, notas..."
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => { setShowModal(false); resetForm(); }}>
                Cancelar
              </Button>
              <Button variant="primary" onPress={handleSave} loading={createEntry.isPending}>
                {editingEntry ? 'Salvar' : 'Registrar'}
              </Button>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={goalVisible} animationType="slide" transparent onRequestClose={() => setGoalVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setGoalVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Meta de peso</Text>
              <TouchableOpacity onPress={() => setGoalVisible(false)}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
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
              <Text style={styles.goalNote}>
                A meta é um alvo pessoal e não substitui orientação médica.
              </Text>
            </ScrollView>
            <View style={styles.modalFooter}>
              {savedGoalKg != null && (
                <Button variant="ghost" onPress={clearGoal}>
                  Remover meta
                </Button>
              )}
              <Button variant="outline" onPress={() => setGoalVisible(false)}>Cancelar</Button>
              <Button variant="primary" onPress={saveGoal} loading={updateSetting.isPending}>Salvar</Button>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={refModalVisible} animationType="slide" transparent onRequestClose={() => setRefModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setRefModalVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Peso de referência</Text>
              <TouchableOpacity onPress={() => setRefModalVisible(false)} accessibilityLabel="Fechar">
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <Text style={styles.goalNote}>
                Escolha qual pesagem representa o início do seu acompanhamento. A variação total e a meta passam a usar esse registro.
              </Text>
              <TouchableOpacity
                style={[styles.refOption, !manualRefId && styles.refOptionActive]}
                onPress={() => saveReference('')}
                accessibilityRole="button"
                accessibilityState={{ selected: !manualRefId }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.refOptionTitle}>Automático</Text>
                  <Text style={styles.refOptionHint}>
                    Mais próximo do início do tratamento (±14 dias) ou o primeiro registro
                  </Text>
                </View>
                {!manualRefId && <Ionicons name="checkmark-circle" size={20} color="#0284c7" />}
              </TouchableOpacity>
              {[...entries]
                .sort((a, b) => a.measuredAt - b.measuredAt)
                .map((entry) => {
                  const active = manualRefId === entry.id;
                  return (
                    <TouchableOpacity
                      key={entry.id}
                      style={[styles.refOption, active && styles.refOptionActive]}
                      onPress={() => saveReference(entry.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.refOptionTitle}>{formatDose(entry.weight, 'kg')}</Text>
                        <Text style={styles.refOptionHint}>{formatDateOnly(entry.measuredAt)}</Text>
                      </View>
                      {active && <Ionicons name="checkmark-circle" size={20} color="#0284c7" />}
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 96, gap: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 14, color: '#71717a', marginTop: 2 },
  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  levelPeriods: { flexDirection: 'row', backgroundColor: '#eef2f7', borderRadius: 10, padding: 3, gap: 2 },
  levelPeriod: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8 },
  levelPeriodActive: { backgroundColor: '#fff' },
  levelPeriodText: { fontSize: 12, fontWeight: '600', color: '#71717a' },
  levelPeriodTextActive: { color: '#16a34a', fontWeight: '700' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  historyOrderText: { fontSize: 11.5, color: '#737373' },
  historyGroup: { gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  chartCard: { padding: 20, gap: 8 },
  timelineCard: { padding: 16, gap: 6 },
  timelineTitle: { fontSize: 14, fontWeight: '700', color: '#171717', marginBottom: 2 },
  timelineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  timelineDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#0284c7' },
  timelineDotPhase: { backgroundColor: '#a855f7' },
  timelineDotLast: { backgroundColor: '#15803d' },
  timelineItemTitle: { fontSize: 13, fontWeight: '600', color: '#171717' },
  timelineItemDetail: { fontSize: 11.5, color: '#737373' },
  timelineDate: { fontSize: 11.5, color: '#737373' },
  postCard: { padding: 16, gap: 8 },
  postRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  postBox: { flex: 1, minWidth: 92, backgroundColor: '#f5f5f5', borderRadius: 14, padding: 10, alignItems: 'center', gap: 2 },
  postDays: { fontSize: 11.5, fontWeight: '600', color: '#737373' },
  postValue: { fontSize: 17, fontWeight: '700', color: '#171717' },
  postHint: { fontSize: 10.5, color: '#737373', textAlign: 'center' },
  referenceCard: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  referenceLabel: { fontSize: 12, fontWeight: '600', color: '#737373' },
  referenceValue: { fontSize: 15, fontWeight: '700', color: '#171717', marginTop: 2 },
  referenceHint: { fontSize: 11.5, color: '#737373', marginTop: 2 },
  chartFootnote: { fontSize: 12, color: '#737373', textAlign: 'center' },
  refOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#f5f5f5',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  refOptionActive: { borderColor: '#0284c7', backgroundColor: '#e0f2fe' },
  refOptionTitle: { fontSize: 14, fontWeight: '700', color: '#171717' },
  refOptionHint: { fontSize: 12, color: '#737373', marginTop: 2 },
  goalCard: { padding: 16, gap: 8 },
  goalHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  goalValue: { fontSize: 24, fontWeight: '800', color: '#18181b' },
  goalDate: { fontSize: 12.5, color: '#71717a' },
  goalRingRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  goalRingInfo: { flex: 1, gap: 6 },
  goalTrack: { height: 8, borderRadius: 4, backgroundColor: '#eef2f7', overflow: 'hidden', marginTop: 4 },
  goalFill: { height: 8, borderRadius: 4, backgroundColor: '#16a34a' },
  goalMeta: { fontSize: 12.5, color: '#52525b' },
  goalNote: { fontSize: 11, color: '#71717a', lineHeight: 15 },
  goalEmpty: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  goalEmptyText: { fontSize: 13, color: '#71717a' },
  chartWrapper: { alignItems: 'center' },
  chartPlaceholder: { fontSize: 16, color: '#a1a1aa', marginBottom: 8 },
  chartDesc: { fontSize: 12, color: '#71717a', textAlign: 'center', marginBottom: 16 },
  miniChart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 60 },
  miniBar: { flex: 1, backgroundColor: '#16a34a', borderRadius: 2 },
  emptyChart: { padding: 40, alignItems: 'center' },
  emptyChartIcon: { fontSize: 48, marginBottom: 12 },
  emptyChartText: { fontSize: 16, fontWeight: '600', color: '#3f3f46', marginBottom: 4 },
  emptyChartDesc: { fontSize: 14, color: '#71717a' },
  emptyCard: { padding: 30, alignItems: 'center' },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyText: { fontSize: 16, fontWeight: '600', color: '#3f3f46', marginBottom: 4 },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center' },
  list: { gap: 10 },
  entryCard: { padding: 16 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  entryDate: { alignItems: 'center', paddingVertical: 8, minWidth: 44 },
  entryDay: { fontSize: 20, fontWeight: '700', color: '#18181b' },
  entryMonth: { fontSize: 11, color: '#71717a', textTransform: 'uppercase' },
  entryInfo: { flex: 1, minWidth: 0 },
  entryMain: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8, rowGap: 2 },
  entryWeight: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  entryBMI: { fontSize: 13, color: '#71717a', flexShrink: 1 },
  entryMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  entryNotes: { fontSize: 12, color: '#71717a', marginTop: 4, fontStyle: 'italic' },
  entryActions: { flexDirection: 'row', gap: 8 },
  actionCard: { flex: 1, minWidth: 150, alignItems: 'center', padding: 18, gap: 6 },
  actionIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  actionTitle: { fontSize: 14, fontWeight: '600', color: '#18181b', textAlign: 'center' },
  actionDesc: { fontSize: 12, color: '#71717a', textAlign: 'center' },
  formRow: { flexDirection: 'row', gap: 12 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20, alignSelf: 'stretch', },
  modalContent: { backgroundColor: '#fff', borderRadius: 20, width: '100%', maxHeight: '85%', maxWidth: 520, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 16 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: '#e4e9f0' },
});