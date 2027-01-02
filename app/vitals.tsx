'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppAlert,
  AppIcon,
  Badge,
  Button,
  Card,
  DateField,
  EmptyState,
  Input,
  ScreenHeader,
  Switch,
  TimeField,
  VitalsChart,
  ToneIcon,
  HistoryFooter,
  HistoryMonthHeader,
  useProgressiveList,
} from '@/components/ui';
import { groupByMonth } from '@/utils/history';
import { formatDate, formatTimeAgo, generateId } from '@/utils/format';
import {
  convertGlucose,
  formatGlucose,
  formatPressure,
  glucoseStatus,
  normalizeVitalRanges,
  parseDecimal,
  pressureStatus,
  validateGlucose,
  validatePressure,
  type GlucoseUnit,
} from '@/utils/vitals';
import {
  useCreateVitalSign,
  useDeleteVitalSign,
  useDeleteVitalMedication,
  useLatestVitalSigns,
  useSaveVitalMedication,
  useSettings,
  useUpdateVitalSign,
  useVitalMedications,
  useVitalSigns,
  toVitalMedicationInput,
} from '@/hooks';
import {
  describeVitalReminderState,
  notificationsSupported,
  syncVitalMedicationReminders,
} from '@/services/notifications';
import {
  VITAL_MEDICATION_KINDS,
  nextReminderAt,
  normalizeTime,
  parseMedTimes,
  vitalMedicationKindInfo,
  type VitalMedicationKind,
} from '@/utils/vitalMedications';
import { themed, useTheme } from '@/theme';
import { categoryInk } from '@/theme/tokens';

type Kind = 'pressure' | 'glucose';
type Period = 7 | 30 | 90 | 0;
type HistoryKind = 'all' | Kind;

const GLUCOSE_CONTEXTS = [
  { id: 'fasting', label: 'Jejum' },
  { id: 'post_meal', label: 'Pós-refeição' },
  { id: 'random', label: 'Aleatória' },
  { id: 'bedtime', label: 'Ao deitar' },
] as const;

const ARMS = [
  { id: 'left', label: 'Braço esquerdo' },
  { id: 'right', label: 'Braço direito' },
] as const;

const DAY = 24 * 60 * 60 * 1000;

const nowTime = () => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

const makeEmptyForm = (unit: GlucoseUnit = 'mg/dL') => ({
  kind: 'pressure' as Kind,
  systolic: '',
  diastolic: '',
  pulse: '',
  glucose: '',
  unit,
  context: '',
  arm: '',
  measuredAt: Date.now(),
  time: nowTime(),
  notes: '',
});

/** Junta a data escolhida (ms) com o horário "HH:mm". */
function withTime(dateMs: number, time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  const date = new Date(dateMs);
  date.setHours(Number.isFinite(hour) ? hour : 0, Number.isFinite(minute) ? minute : 0, 0, 0);
  return date.getTime();
}

export default function VitalsScreen() {
  const { colors } = useTheme();
  const { data: entries = [] } = useVitalSigns();
  const { data: latest } = useLatestVitalSigns();
  const createVital = useCreateVitalSign();
  const updateVital = useUpdateVitalSign();
  const deleteVital = useDeleteVitalSign();
  const { data: settings } = useSettings();
  const { data: vitalMeds = [] } = useVitalMedications();
  const saveVitalMed = useSaveVitalMedication();
  const deleteVitalMed = useDeleteVitalMedication();

  const preferredUnit: GlucoseUnit = settings?.glucosePreferredUnit === 'mmol/L' ? 'mmol/L' : 'mg/dL';
  const rangesEnabled = settings?.vitalRangesEnabled === true;
  const ranges = normalizeVitalRanges({
    pressureSystolicMin: Number(settings?.pressureSystolicMin) || undefined,
    pressureSystolicMax: Number(settings?.pressureSystolicMax) || undefined,
    pressureDiastolicMin: Number(settings?.pressureDiastolicMin) || undefined,
    pressureDiastolicMax: Number(settings?.pressureDiastolicMax) || undefined,
    glucoseMin: Number(settings?.glucoseMin) || undefined,
    glucoseMax: Number(settings?.glucoseMax) || undefined,
  });

  const [visible, setVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(() => makeEmptyForm(preferredUnit));
  const [period, setPeriod] = useState<Period>(30);
  const [historyKind, setHistoryKind] = useState<HistoryKind>('all');

  // Remédios de uso diário e lembretes locais.
  const [medModalVisible, setMedModalVisible] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medName, setMedName] = useState('');
  const [medDose, setMedDose] = useState('');
  const [medKind, setMedKind] = useState<VitalMedicationKind>('pressure');
  const [medTimes, setMedTimes] = useState<string[]>([]);
  const [timeDraft, setTimeDraft] = useState(() => nowTime());
  const [medEnabled, setMedEnabled] = useState(true);
  const [vitalReminderStatus, setVitalReminderStatus] = useState('Verificando lembretes…');

  const medsSignature = useMemo(
    () =>
      vitalMeds
        .map(
          (med) =>
            `${med.id}:${med.enabled !== false ? 1 : 0}:${med.times}:${med.name}:${med.dose ?? ''}:${med.kind}`
        )
        .join('|'),
    [vitalMeds]
  );

  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      if (notificationsSupported) {
        const result = await syncVitalMedicationReminders(
          vitalMeds.map((med) => ({
            id: med.id,
            name: med.name,
            dose: med.dose,
            kindLabel: vitalMedicationKindInfo(med.kind).label,
            times: parseMedTimes(med.times),
            enabled: med.enabled !== false,
          }))
        );
        if (result.permissionDenied) {
          if (!cancelled) setVitalReminderStatus('Permissão de notificações não concedida');
          return;
        }
      }
      const described = await describeVitalReminderState();
      if (!cancelled) setVitalReminderStatus(described);
    };
    sync();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [medsSignature]);

  const openNewMed = () => {
    setEditingMedId(null);
    setMedName('');
    setMedDose('');
    setMedKind('pressure');
    setMedTimes([]);
    setTimeDraft(nowTime());
    setMedEnabled(true);
    setMedModalVisible(true);
  };

  const openEditMed = (med: (typeof vitalMeds)[number]) => {
    const input = toVitalMedicationInput(med);
    setEditingMedId(med.id);
    setMedName(input.name);
    setMedDose(input.dose ?? '');
    setMedKind(input.kind);
    setMedTimes(input.times);
    setTimeDraft(input.times[0] ?? nowTime());
    setMedEnabled(input.enabled !== false);
    setMedModalVisible(true);
  };

  const addTimeDraft = () => {
    const time = normalizeTime(timeDraft);
    if (!time) return;
    setMedTimes((current) => Array.from(new Set([...current, time])).sort((a, b) => a.localeCompare(b)));
  };

  const removeMedTime = (time: string) => {
    setMedTimes((current) => current.filter((item) => item !== time));
  };

  const handleSaveMed = async () => {
    const name = medName.trim();
    if (!name) {
      AppAlert.alert('Nome obrigatório', 'Informe o nome do remédio.');
      return;
    }
    const draft = normalizeTime(timeDraft);
    const times = medTimes.length > 0 ? parseMedTimes(medTimes) : draft ? [draft] : [];
    if (times.length === 0) {
      AppAlert.alert('Horário obrigatório', 'Escolha pelo menos um horário para o lembrete.');
      return;
    }
    try {
      await saveVitalMed.mutateAsync({
        id: editingMedId ?? undefined,
        name,
        dose: medDose.trim() || null,
        kind: medKind,
        times,
        enabled: medEnabled,
      });
      setMedModalVisible(false);
      AppAlert.alert(
        'Remédio salvo',
        notificationsSupported
          ? 'Horários salvos. Os lembretes diários foram atualizados no celular.'
          : 'Horários salvos. No navegador o alerta do sistema não dispara; no celular ele será agendado.'
      );
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const handleToggleMed = (med: (typeof vitalMeds)[number], enabled: boolean) => {
    saveVitalMed.mutate({
      id: med.id,
      name: med.name,
      dose: med.dose,
      kind: vitalMedicationKindInfo(med.kind).id,
      times: parseMedTimes(med.times),
      enabled,
      notes: med.notes,
    });
  };

  const handleDeleteMed = (med: (typeof vitalMeds)[number]) => {
    AppAlert.alert('Excluir remédio', `Remover ${med.name} e os lembretes dele?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => deleteVitalMed.mutate(med.id) },
    ]);
  };

  const pressureText = useMemo(
    () => formatPressure(latest?.pressure?.systolic, latest?.pressure?.diastolic),
    [latest]
  );
  const glucoseText = useMemo(
    () =>
      latest?.glucose
        ? formatGlucose(
            convertGlucose(
              latest.glucose.glucose as number,
              (latest.glucose.unit as GlucoseUnit) ?? 'mg/dL',
              preferredUnit
            ),
            preferredUnit
          )
        : null,
    [latest, preferredUnit]
  );

  // Status só aparece quando o usuário ativa as faixas em Ajustes.
  const latestPressureStatus = rangesEnabled
    ? pressureStatus(latest?.pressure?.systolic, latest?.pressure?.diastolic, ranges)
    : null;
  const latestGlucoseStatus =
    rangesEnabled && latest?.glucose
      ? glucoseStatus(latest.glucose.glucose, (latest.glucose.unit as GlucoseUnit) ?? 'mg/dL', ranges)
      : null;
  const statusMeta = (status: 'low' | 'ok' | 'high' | null) =>
    status == null
      ? null
      : status === 'ok'
      ? { label: 'Na faixa configurada', variant: 'success' as const }
      : status === 'low'
      ? { label: 'Abaixo da faixa', variant: 'info' as const }
      : { label: 'Acima da faixa', variant: 'danger' as const };

  const cutoff = period === 0 ? 0 : Date.now() - period * DAY;
  const periodEntries = useMemo(
    () => entries.filter((entry) => entry.measuredAt >= cutoff),
    [entries, cutoff]
  );
  const historyCounts = useMemo(
    () => ({
      all: periodEntries.length,
      pressure: periodEntries.filter((entry) => entry.kind === 'pressure').length,
      glucose: periodEntries.filter((entry) => entry.kind === 'glucose').length,
    }),
    [periodEntries]
  );
  const historyEntries = useMemo(
    () =>
      historyKind === 'all'
        ? periodEntries
        : periodEntries.filter((entry) => entry.kind === historyKind),
    [periodEntries, historyKind]
  );
  const historyPage = useProgressiveList(historyEntries, {
    pageSize: 6,
    resetKey: `${period}:${historyKind}`,
  });
  const groupedHistory = useMemo(
    () => groupByMonth(historyPage.visibleItems, (entry) => entry.measuredAt),
    [historyPage.visibleItems]
  );
  const pressureSeries = entries
    .filter(
      (entry) =>
        entry.kind === 'pressure' &&
        entry.systolic != null &&
        entry.diastolic != null &&
        entry.measuredAt >= cutoff
    )
    .slice()
    .reverse();
  const glucoseSeries = entries
    .filter((entry) => entry.kind === 'glucose' && entry.glucose != null && entry.measuredAt >= cutoff)
    .slice()
    .reverse();

  const pressureAvg = useMemo(() => {
    if (pressureSeries.length === 0) return null;
    const sys = pressureSeries.reduce((sum, entry) => sum + (entry.systolic as number), 0) / pressureSeries.length;
    const dia = pressureSeries.reduce((sum, entry) => sum + (entry.diastolic as number), 0) / pressureSeries.length;
    return `${Math.round(sys)}/${Math.round(dia)} mmHg`;
  }, [pressureSeries]);
  const glucoseAvg = useMemo(() => {
    if (glucoseSeries.length === 0) return null;
    const sum = glucoseSeries.reduce(
      (acc, entry) =>
        acc +
        convertGlucose(entry.glucose as number, (entry.unit as GlucoseUnit) ?? 'mg/dL', preferredUnit),
      0
    );
    return formatGlucose(sum / glucoseSeries.length, preferredUnit);
  }, [glucoseSeries, preferredUnit]);

  const pressureChart = [
    {
      label: 'Sistólica',
      color: '#8b5cf6',
      points: pressureSeries.map((entry) => ({ at: entry.measuredAt, value: entry.systolic as number })),
    },
    {
      label: 'Diastólica',
      color: '#0ea5e9',
      points: pressureSeries.map((entry) => ({ at: entry.measuredAt, value: entry.diastolic as number })),
    },
  ];
  const glucoseChart = [
    {
      label: `Glicemia (${preferredUnit})`,
      color: '#f59e0b',
      points: glucoseSeries.map((entry) => ({
        at: entry.measuredAt,
        value: convertGlucose(
          entry.glucose as number,
          (entry.unit as GlucoseUnit) ?? 'mg/dL',
          preferredUnit
        ),
      })),
    },
  ];

  const openForm = (kind: Kind) => {
    setEditingId(null);
    setForm({ ...makeEmptyForm(preferredUnit), kind, measuredAt: Date.now(), time: nowTime() });
    setVisible(true);
  };

  const openEdit = (entry: (typeof entries)[number]) => {
    setEditingId(entry.id);
    setForm({
      kind: (entry.kind as Kind) ?? 'pressure',
      systolic: entry.systolic != null ? String(entry.systolic) : '',
      diastolic: entry.diastolic != null ? String(entry.diastolic) : '',
      pulse: entry.pulse != null ? String(entry.pulse) : '',
      glucose: entry.glucose != null ? String(entry.glucose).replace('.', ',') : '',
      unit: (entry.unit as GlucoseUnit) ?? 'mg/dL',
      context: entry.context ?? '',
      arm: entry.arm ?? '',
      measuredAt: entry.measuredAt,
      time: `${String(new Date(entry.measuredAt).getHours()).padStart(2, '0')}:${String(
        new Date(entry.measuredAt).getMinutes()
      ).padStart(2, '0')}`,
      notes: entry.notes ?? '',
    });
    setVisible(true);
  };

  const closeModal = () => {
    setVisible(false);
    setEditingId(null);
  };

  const handleSave = async () => {
    const measuredAt = withTime(form.measuredAt, form.time);
    if (form.kind === 'pressure') {
      const systolic = parseDecimal(form.systolic);
      const diastolic = parseDecimal(form.diastolic);
      const error = validatePressure(systolic, diastolic);
      if (error) {
        AppAlert.alert('Pressão inválida', error);
        return;
      }
      const pulseRaw = form.pulse.trim() ? parseDecimal(form.pulse) : null;
      if (form.pulse.trim() && (pulseRaw == null || pulseRaw < 20 || pulseRaw > 250)) {
        AppAlert.alert('Pulso inválido', 'Informe o pulso em bpm (20 a 250) ou deixe em branco.');
        return;
      }
      const payload = {
        kind: 'pressure' as const,
        systolic: Math.round(systolic as number),
        diastolic: Math.round(diastolic as number),
        pulse: pulseRaw != null ? Math.round(pulseRaw) : null,
        arm: form.arm || null,
        context: null,
        glucose: null,
        unit: 'mmHg',
        measuredAt,
        notes: form.notes.trim() || null,
      };
      try {
        if (editingId) {
          await updateVital.mutateAsync({ id: editingId, data: payload });
        } else {
          await createVital.mutateAsync({ id: generateId(), ...payload });
        }
        closeModal();
        AppAlert.alert('Salvo', editingId ? 'Pressão atualizada.' : 'Pressão registrada.');
      } catch (error) {
        AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
      }
      return;
    }

    const glucose = parseDecimal(form.glucose);
    const error = validateGlucose(glucose, form.unit);
    if (error) {
      AppAlert.alert('Glicemia inválida', error);
      return;
    }
    const payload = {
      kind: 'glucose' as const,
      systolic: null,
      diastolic: null,
      pulse: null,
      arm: null,
      context: form.context || null,
      glucose: glucose as number,
      unit: form.unit,
      measuredAt,
      notes: form.notes.trim() || null,
    };
    try {
      if (editingId) {
        await updateVital.mutateAsync({ id: editingId, data: payload });
      } else {
        await createVital.mutateAsync({ id: generateId(), ...payload });
      }
      closeModal();
      AppAlert.alert('Salvo', editingId ? 'Glicemia atualizada.' : 'Glicemia registrada.');
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const handleDelete = (id: string) => {
    AppAlert.alert('Excluir medição', 'Remover este registro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => deleteVital.mutate(id) },
    ]);
  };

  const describe = (entry: (typeof entries)[number]) => {
    if (entry.kind === 'pressure') {
      return formatPressure(entry.systolic, entry.diastolic) ?? '—';
    }
    return formatGlucose(entry.glucose, (entry.unit as GlucoseUnit) ?? 'mg/dL') ?? '—';
  };

  const contextLabel = (context?: string | null) =>
    GLUCOSE_CONTEXTS.find((item) => item.id === context)?.label ?? '';
  const armLabel = (arm?: string | null) => (arm === 'left' ? 'Braço esq.' : arm === 'right' ? 'Braço dir.' : '');

  return (
    <View style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <ScreenHeader
          title="Pressão e glicemia"
          subtitle="Opcional: registre só quando quiser medir."
          action={
            <Button variant="primary" size="small" onPress={() => openForm('pressure')}>
              Registrar
            </Button>
          }
        />

        <View style={styles.grid}>
          <Card style={styles.summaryCard} onPress={() => openForm('pressure')} tone="pressure">
            <View style={styles.summaryHeader}>
              <View style={[styles.summaryIconBox, { backgroundColor: categoryInk.pressure }]}>
                <AppIcon name="pulse" size={18} color="#ffffff" />
              </View>
              <Text style={[styles.summaryLabel, { color: categoryInk.pressure }]}>Última pressão</Text>
            </View>
            <Text style={[styles.summaryValue, { color: colors.text }]}>{pressureText ?? '—'}</Text>
            {statusMeta(latestPressureStatus) && (
              <Badge variant={statusMeta(latestPressureStatus)!.variant} size="small">
                {statusMeta(latestPressureStatus)!.label}
              </Badge>
            )}
            <Text style={[styles.summaryHint, { color: colors.textBody }]}>
              {latest?.pressure ? formatTimeAgo(latest.pressure.measuredAt) : 'Toque para registrar'}
            </Text>
          </Card>

          <Card style={styles.summaryCard} onPress={() => openForm('glucose')} tone="glucose">
            <View style={styles.summaryHeader}>
              <View style={[styles.summaryIconBox, { backgroundColor: categoryInk.glucose }]}>
                <AppIcon name="water" size={18} color="#ffffff" />
              </View>
              <Text style={[styles.summaryLabel, { color: categoryInk.glucose }]}>Última glicemia</Text>
            </View>
            <Text style={[styles.summaryValue, { color: colors.text }]}>{glucoseText ?? '—'}</Text>
            {statusMeta(latestGlucoseStatus) && (
              <Badge variant={statusMeta(latestGlucoseStatus)!.variant} size="small">
                {statusMeta(latestGlucoseStatus)!.label}
              </Badge>
            )}
            <Text style={[styles.summaryHint, { color: colors.textBody }]}>
              {latest?.glucose ? formatTimeAgo(latest.glucose.measuredAt) : 'Toque para registrar'}
            </Text>
          </Card>
        </View>

        <View style={styles.periodRow}>
          {([7, 30, 90, 0] as const).map((days) => {
            const active = period === days;
            return (
              <TouchableOpacity
                key={days}
                style={[styles.periodChip, { backgroundColor: colors.cardAlt }, active && { backgroundColor: colors.primarySoft }]}
                onPress={() => setPeriod(days)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={days === 0 ? 'Ver todo o período' : `Ver últimos ${days} dias`}
              >
                <Text style={[styles.periodChipText, { color: colors.textMuted }, active && { color: colors.primary }]}>
                  {days === 0 ? 'Tudo' : `${days}d`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {(pressureSeries.length > 0 || glucoseSeries.length > 0) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Tendência ({period === 0 ? 'todo o período' : `${period} dias`})
            </Text>
            {pressureSeries.length > 0 && (
              <Card style={styles.chartCard} tone="pressure">
                <View style={styles.chartHeader}>
                  <View style={styles.chartTitleRow}>
                    <ToneIcon name="pulse" tone="pressure" />
                    <Text style={[styles.chartTitle, { color: categoryInk.pressure }]}>Pressão arterial (mmHg)</Text>
                  </View>
                  {pressureAvg ? (
                    <Text style={[styles.chartAvg, { color: colors.textBody }]}>Média: {pressureAvg}</Text>
                  ) : null}
                </View>
                <VitalsChart
                  series={pressureChart}
                  range={rangesEnabled ? { min: ranges.pressureSystolicMin, max: ranges.pressureSystolicMax } : null}
                  unit=""
                  height={170}
                />
                <Text style={[styles.chartHint, { color: colors.textBody }]}>
                  {rangesEnabled
                    ? `Faixa configurada da sistólica: ${ranges.pressureSystolicMin}–${ranges.pressureSystolicMax} mmHg (pessoal, não é diagnóstico).`
                    : 'Faixas de referência desligadas. Ative em Ajustes se quiser destacar uma faixa pessoal.'}
                </Text>
              </Card>
            )}
            {glucoseSeries.length > 0 && (
              <Card style={styles.chartCard} tone="glucose">
                <View style={styles.chartHeader}>
                  <View style={styles.chartTitleRow}>
                    <ToneIcon name="water" tone="glucose" />
                    <Text style={[styles.chartTitle, { color: categoryInk.glucose }]}>Glicemia ({preferredUnit})</Text>
                  </View>
                  {glucoseAvg ? (
                    <Text style={[styles.chartAvg, { color: colors.textBody }]}>Média: {glucoseAvg}</Text>
                  ) : null}
                </View>
                <VitalsChart
                  series={glucoseChart}
                  range={
                    rangesEnabled
                      ? {
                          min:
                            preferredUnit === 'mmol/L'
                              ? convertGlucose(ranges.glucoseMin, 'mg/dL', 'mmol/L')
                              : ranges.glucoseMin,
                          max:
                            preferredUnit === 'mmol/L'
                              ? convertGlucose(ranges.glucoseMax, 'mg/dL', 'mmol/L')
                              : ranges.glucoseMax,
                        }
                      : null
                  }
                  height={160}
                />
                <Text style={[styles.chartHint, { color: colors.textBody }]}>
                  {rangesEnabled
                    ? 'Faixa configurada em Ajustes; não é diagnóstico.'
                    : 'Faixas de referência desligadas. Unidade preferida definida em Ajustes.'}
                </Text>
              </Card>
            )}
          </View>
        )}

        <Card style={styles.tipCard} tone="diary">
          <View style={styles.tipHeader}>
            <ToneIcon name="information-circle" tone="diary" size={16} boxSize={30} />
            <Text style={[styles.tipTitle, { color: categoryInk.diary }]}>Como usar</Text>
          </View>
          <Text style={[styles.tipText, { color: colors.textBody }]}>
            Estes números são só o seu registro pessoal. O app não interpreta os valores nem
            substitui orientação médica — leve o histórico nas consultas.
          </Text>
        </Card>

        {/* Remédios de uso diário e horários de lembrete */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.titleRow}>
              <ToneIcon name="medkit" tone="pressure" />
              <Text style={styles.sectionTitle}>Remédios e horários</Text>
            </View>
            <Button variant="outline" size="small" onPress={openNewMed}>
              <Ionicons name="add-outline" size={16} color="#0284c7" />
              <Text> Adicionar</Text>
            </Button>
          </View>
          <Text style={[styles.medHint, { color: colors.textBody }]}>
            Cadastre os remédios que você toma para pressão ou glicemia e os horários. No celular, o VITRACK
            envia um lembrete diário em cada horário, como o da aplicação. No navegador o alerta do sistema não dispara.
          </Text>
          <View style={styles.reminderStateRow}>
            <Ionicons
              name={notificationsSupported ? 'notifications-outline' : 'information-circle-outline'}
              size={15}
              color={colors.textBody}
            />
            <Text style={[styles.reminderStateText, { color: colors.textBody }]}>{vitalReminderStatus}</Text>
          </View>

          {vitalMeds.length === 0 ? (
            <Card padding={18} tone="pressure" style={styles.medEmptyCard}>
              <ToneIcon name="alarm" tone="pressure" boxSize={42} size={21} />
              <Text style={[styles.medEmptyTitle, { color: colors.text }]}>Nenhum remédio cadastrado</Text>
              <Text style={[styles.medEmptyText, { color: colors.textBody }]}>
                Adicione um remédio e escolha os horários para receber o lembrete diário no celular.
              </Text>
              <Button variant="primary" size="small" onPress={openNewMed}>
                Adicionar remédio
              </Button>
            </Card>
          ) : (
            <View style={styles.medList}>
              {vitalMeds.map((med) => {
                const info = vitalMedicationKindInfo(med.kind);
                const times = parseMedTimes(med.times);
                const enabled = med.enabled !== false;
                const next = enabled ? nextReminderAt(times) : null;
                return (
                  <Card key={med.id} tone={info.tone} style={styles.medCard}>
                    <View style={styles.medRow}>
                      <ToneIcon name={info.icon} tone={info.tone} boxSize={38} size={19} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.medName, { color: colors.text }]} numberOfLines={1}>
                          {med.name}
                        </Text>
                        <Text style={[styles.medMeta, { color: colors.textBody }]}>
                          {[med.dose, info.label].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <Switch value={enabled} onValueChange={(value) => handleToggleMed(med, value)} />
                    </View>
                    <View style={styles.medTimesRow}>
                      {times.map((time) => (
                        <View
                          key={time}
                          style={[
                            styles.medTimeChip,
                            { backgroundColor: colors.surface },
                            !enabled && styles.medPaused,
                          ]}
                        >
                          <Ionicons name="alarm-outline" size={13} color={categoryInk[info.tone]} />
                          <Text style={[styles.medTimeText, { color: categoryInk[info.tone] }]}>{time}</Text>
                        </View>
                      ))}
                    </View>
                    <View style={styles.medFooter}>
                      <Text style={[styles.medNextText, { color: enabled ? categoryInk[info.tone] : colors.textMuted }]}>
                        {!enabled
                          ? 'Lembretes pausados'
                          : next
                          ? `Próximo lembrete: ${next.tomorrow ? 'amanhã' : 'hoje'} às ${next.time}`
                          : 'Escolha um horário'}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <TouchableOpacity
                          style={[styles.medIconButton, { backgroundColor: colors.surface }]}
                          onPress={() => openEditMed(med)}
                          accessibilityRole="button"
                          accessibilityLabel={`Editar ${med.name}`}
                        >
                          <Ionicons name="create-outline" size={17} color="#0284c7" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.medIconButton, { backgroundColor: colors.surface }]}
                          onPress={() => handleDeleteMed(med)}
                          accessibilityRole="button"
                          accessibilityLabel={`Excluir ${med.name}`}
                        >
                          <Ionicons name="trash-outline" size={17} color="#ef4444" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </Card>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.titleRow}>
              <ToneIcon name="analytics" tone="calendar" />
              <Text style={styles.sectionTitle}>Histórico ({historyEntries.length})</Text>
            </View>
            {historyEntries.length !== entries.length ? (
              <Text style={[styles.historyTotalText, { color: colors.textBody }]}>
                {entries.length} no total
              </Text>
            ) : null}
          </View>

          {entries.length === 0 ? (
            <EmptyState
              icon="analytics-outline"
              title="Nenhuma medição ainda"
              description="Registre pressão ou glicemia quando quiser acompanhar."
              actionLabel="Registrar agora"
              onAction={() => openForm('pressure')}
              tone="pressure"
            />
          ) : (
            <>
              <View style={styles.historyFilterRow}>
                {(
                  [
                    ['all', 'Tudo'],
                    ['pressure', 'Pressão'],
                    ['glucose', 'Glicemia'],
                  ] as const
                ).map(([id, label]) => {
                  const active = historyKind === id;
                  return (
                    <TouchableOpacity
                      key={id}
                      style={[
                        styles.historyFilterChip,
                        { backgroundColor: colors.card, borderColor: colors.border },
                        active && { backgroundColor: colors.primarySoft, borderColor: colors.primaryBright },
                      ]}
                      onPress={() => setHistoryKind(id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`Filtrar histórico: ${label}`}
                    >
                      <Text
                        style={[
                          styles.historyFilterText,
                          { color: active ? colors.primaryDark : colors.textBody },
                          active && { fontWeight: '700' },
                        ]}
                      >
                        {label} {historyCounts[id]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <Text style={[styles.historyOrderText, { color: colors.textMuted }]}>
                  Mais recentes primeiro
                </Text>
              </View>

              {historyEntries.length === 0 ? (
                <Card style={styles.historyEmptyCard} tone="calendar">
                  <Text style={[styles.historyEmptyText, { color: colors.textBody }]}>
                    Nenhuma medição neste filtro de período ou tipo.
                  </Text>
                  <Button
                    variant="outline"
                    size="small"
                    onPress={() => {
                      setHistoryKind('all');
                      setPeriod(0);
                    }}
                  >
                    Ver todo o histórico
                  </Button>
                </Card>
              ) : (
                <>
                  {groupedHistory.map((group) => (
                    <View key={group.key} style={styles.historyGroup}>
                      <HistoryMonthHeader
                        label={group.label}
                        count={group.items.length}
                        tone="calendar"
                      />
                      <View style={styles.list}>
                        {group.items.map((entry) => {
                          const isPressure = entry.kind === 'pressure';
                          const extra = [
                            isPressure && entry.pulse != null ? `${entry.pulse} bpm` : '',
                            isPressure && armLabel(entry.arm) ? armLabel(entry.arm) : '',
                            !isPressure && contextLabel(entry.context) ? contextLabel(entry.context) : '',
                          ]
                            .filter(Boolean)
                            .join(' · ');
                          return (
                            <Card
                              key={entry.id}
                              style={styles.entryCard}
                              tone={isPressure ? 'pressure' : 'glucose'}
                            >
                              <View style={styles.entryRow}>
                                <View
                                  style={[
                                    styles.entryIcon,
                                    {
                                      backgroundColor: isPressure
                                        ? categoryInk.pressure
                                        : categoryInk.glucose,
                                    },
                                  ]}
                                >
                                  <AppIcon
                                    name={isPressure ? 'pulse' : 'water'}
                                    size={18}
                                    color="#ffffff"
                                  />
                                </View>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <Text style={[styles.entryValue, { color: colors.text }]}>
                                    {describe(entry)}
                                  </Text>
                                  <Text style={[styles.entryMeta, { color: colors.textBody }]}>
                                    {isPressure ? 'Pressão' : 'Glicemia'} · {formatDate(entry.measuredAt)}
                                    {extra ? ` · ${extra}` : ''}
                                  </Text>
                                  {entry.notes ? (
                                    <Text style={styles.entryNotes} numberOfLines={2}>
                                      {entry.notes}
                                    </Text>
                                  ) : null}
                                </View>
                                <TouchableOpacity
                                  onPress={() => openEdit(entry)}
                                  hitSlop={6}
                                  accessibilityRole="button"
                                  accessibilityLabel="Editar medição"
                                  style={styles.deleteButton}
                                >
                                  <Ionicons name="create-outline" size={18} color="#0284c7" />
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() => handleDelete(entry.id)}
                                  hitSlop={6}
                                  accessibilityRole="button"
                                  accessibilityLabel="Excluir medição"
                                  style={styles.deleteButton}
                                >
                                  <Ionicons name="trash-outline" size={18} color="#ef4444" />
                                </TouchableOpacity>
                              </View>
                            </Card>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                  <HistoryFooter
                    shown={historyPage.shownCount}
                    total={historyEntries.length}
                    onShowMore={historyPage.showMore}
                    onCollapse={historyPage.collapse}
                    pageSize={6}
                  />
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>

      <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={closeModal}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={styles.modalBackdrop} onPress={closeModal} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingId ? 'Editar medição' : 'Nova medição'}</Text>
              <TouchableOpacity onPress={closeModal} accessibilityLabel="Fechar">
                <Ionicons name="close-outline" size={24} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.kindRow}>
                {(['pressure', 'glucose'] as const).map((kind) => {
                  const active = form.kind === kind;
                  return (
                    <TouchableOpacity
                      key={kind}
                      style={[styles.kindOption, active && styles.kindOptionActive]}
                      onPress={() =>
                        setForm((current) => ({
                          ...current,
                          kind,
                          unit: kind === 'glucose' ? current.unit : 'mg/dL',
                        }))
                      }
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <AppIcon
                        name={kind === 'pressure' ? 'pulse' : 'water'}
                        size={18}
                        color={active ? '#0284c7' : '#71717a'}
                      />
                      <Text style={[styles.kindLabel, active && styles.kindLabelActive]}>
                        {kind === 'pressure' ? 'Pressão' : 'Glicemia'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {form.kind === 'pressure' ? (
                <>
                  <View style={styles.formRow}>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Sistólica (mmHg)"
                        value={form.systolic}
                        onChangeText={(value) => setForm((current) => ({ ...current, systolic: value }))}
                        placeholder="120"
                        keyboardType="number-pad"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input
                        label="Diastólica (mmHg)"
                        value={form.diastolic}
                        onChangeText={(value) => setForm((current) => ({ ...current, diastolic: value }))}
                        placeholder="80"
                        keyboardType="number-pad"
                      />
                    </View>
                  </View>
                  <Input
                    label="Pulso (bpm, opcional)"
                    value={form.pulse}
                    onChangeText={(value) => setForm((current) => ({ ...current, pulse: value }))}
                    placeholder="Ex.: 72"
                    keyboardType="number-pad"
                  />
                  <Text style={styles.modalSectionTitle}>Braço (opcional)</Text>
                  <View style={styles.optionRow}>
                    {ARMS.map((arm) => {
                      const active = form.arm === arm.id;
                      return (
                        <TouchableOpacity
                          key={arm.id}
                          style={[styles.optionChip, active && styles.optionChipActive]}
                          onPress={() => setForm((current) => ({ ...current, arm: active ? '' : arm.id }))}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.optionChipText, active && styles.optionChipTextActive]}>
                            {arm.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              ) : (
                <>
                  <Input
                    label={`Glicemia (${form.unit})`}
                    value={form.glucose}
                    onChangeText={(value) => setForm((current) => ({ ...current, glucose: value }))}
                    placeholder={form.unit === 'mg/dL' ? '98' : '5,4'}
                    keyboardType="decimal-pad"
                  />
                  <View style={styles.unitRow}>
                    {(['mg/dL', 'mmol/L'] as const).map((unit) => {
                      const active = form.unit === unit;
                      return (
                        <TouchableOpacity
                          key={unit}
                          style={[styles.unitOption, active && styles.unitOptionActive]}
                          onPress={() =>
                            setForm((current) => {
                              const parsed = parseDecimal(current.glucose);
                              const converted =
                                parsed != null && current.unit !== unit
                                  ? convertGlucose(parsed, current.unit, unit)
                                  : parsed;
                              const next =
                                converted == null
                                  ? ''
                                  : unit === 'mmol/L'
                                  ? String(Math.round(converted * 10) / 10).replace('.', ',')
                                  : String(Math.round(converted));
                              return { ...current, unit, glucose: next };
                            })
                          }
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.unitLabel, active && styles.unitLabelActive]}>{unit}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={styles.modalSectionTitle}>Contexto (opcional)</Text>
                  <View style={styles.optionRow}>
                    {GLUCOSE_CONTEXTS.map((context) => {
                      const active = form.context === context.id;
                      return (
                        <TouchableOpacity
                          key={context.id}
                          style={[styles.optionChip, active && styles.optionChipActive]}
                          onPress={() =>
                            setForm((current) => ({ ...current, context: active ? '' : context.id }))
                          }
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.optionChipText, active && styles.optionChipTextActive]}>
                            {context.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}

              <DateField
                label="Data"
                value={form.measuredAt}
                onChange={(ms) => setForm((current) => ({ ...current, measuredAt: ms }))}
              />
              <TimeField
                label="Horário"
                value={form.time}
                onChange={(time) => setForm((current) => ({ ...current, time }))}
                step={15}
              />

              <Input
                label="Observações"
                value={form.notes}
                onChangeText={(value) => setForm((current) => ({ ...current, notes: value }))}
                placeholder="Ex.: em jejum, após caminhada..."
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={closeModal}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                onPress={handleSave}
                loading={createVital.isPending || updateVital.isPending}
              >
                Salvar
              </Button>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal de remédio diário */}
      <Modal
        visible={medModalVisible}
        animationType="slide"
        transparent
        statusBarTranslucent
        onRequestClose={() => setMedModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setMedModalVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingMedId ? 'Editar remédio' : 'Novo remédio'}</Text>
              <TouchableOpacity
                onPress={() => setMedModalVisible(false)}
                accessibilityLabel="Fechar"
                hitSlop={10}
              >
                <Ionicons name="close-outline" size={24} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Input
                label="Nome do remédio *"
                value={medName}
                onChangeText={setMedName}
                placeholder="Ex.: Losartana"
                autoCapitalize="words"
              />
              <Input
                label="Dose / observação (opcional)"
                value={medDose}
                onChangeText={setMedDose}
                placeholder="Ex.: 50 mg"
              />

              <Text style={styles.modalSectionTitle}>Tipo</Text>
              <View style={styles.optionRow}>
                {VITAL_MEDICATION_KINDS.map((kind) => {
                  const active = medKind === kind.id;
                  return (
                    <TouchableOpacity
                      key={kind.id}
                      style={[styles.optionChip, active && styles.optionChipActive]}
                      onPress={() => setMedKind(kind.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.optionChipText, active && styles.optionChipTextActive]}>
                        {kind.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.modalSectionTitle}>Horários do lembrete</Text>
              <TimeField
                label="Escolher horário"
                value={timeDraft}
                onChange={setTimeDraft}
                step={15}
              />
              <Button variant="outline" size="small" onPress={addTimeDraft}>
                <Ionicons name="add-outline" size={16} color="#0284c7" />
                <Text> Adicionar horário</Text>
              </Button>
              {medTimes.length > 0 ? (
                <View style={styles.medTimesRow}>
                  {medTimes.map((time) => (
                    <TouchableOpacity
                      key={time}
                      style={styles.medEditTimeChip}
                      onPress={() => removeMedTime(time)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remover horário ${time}`}
                    >
                      <Ionicons name="alarm-outline" size={14} color="#0369a1" />
                      <Text style={styles.medEditTimeText}>{time}</Text>
                      <Ionicons name="close" size={14} color="#0369a1" />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <Text style={styles.medTimesHint}>
                  O horário escolhido acima será usado no lembrete. Adicione mais horários se tomar o mesmo
                  remédio mais de uma vez ao dia.
                </Text>
              )}

              <View style={styles.medSwitchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.medSwitchLabel}>Ativar lembretes no celular</Text>
                  <Text style={styles.medSwitchHint}>Um aviso diário em cada horário, como o da aplicação.</Text>
                </View>
                <Switch value={medEnabled} onValueChange={setMedEnabled} />
              </View>
              <Text style={styles.medSwitchHint}>
                No navegador o alerta do sistema não dispara. No app instalado no celular, o lembrete é
                agendado localmente e funciona offline.
              </Text>
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setMedModalVisible(false)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                onPress={handleSaveMed}
                loading={saveVitalMed.isPending}
              >
                Salvar
              </Button>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = themed({
  root: { flex: 1 },
  scroll: { flex: 1 },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1, flexGrow: 1, minWidth: 0 },
  summaryCard: { flexBasis: '47%', flexGrow: 1, minWidth: 160, padding: 16, gap: 6 },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryIconBox: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  summaryLabel: { fontSize: 12, fontWeight: '700', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  summaryValue: { fontSize: 24, fontWeight: '800', color: '#18181b' },
  summaryHint: { fontSize: 12, color: '#71717a' },
  periodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  periodChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  periodChipActive: { backgroundColor: '#e0f2fe' },
  periodChipText: { fontSize: 12.5, fontWeight: '600', color: '#737373' },
  periodChipTextActive: { color: '#0369a1', fontWeight: '700' },
  chartCard: { padding: 16, gap: 8 },
  // Título e média ficam empilhados para nunca se sobreporem em telas estreitas
  // ou com fonte ampliada (o baseline em linha única encavalava os textos).
  chartHeader: { gap: 4, alignItems: 'stretch' },
  chartTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9, minWidth: 0 },
  chartTitle: { fontSize: 14, fontWeight: '700', color: '#171717', flexShrink: 1, minWidth: 0 },
  chartAvg: { fontSize: 12.5, fontWeight: '700', color: '#0369a1', marginLeft: 41, flexShrink: 1 },
  chartHint: { fontSize: 11.5, color: '#737373', textAlign: 'center' },
  tipCard: { padding: 16, gap: 8 },
  tipHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipTitle: { fontSize: 13, fontWeight: '700', color: '#3f3f46' },
  tipText: { fontSize: 12.5, lineHeight: 18, color: '#52525b' },
  medHint: { fontSize: 12.5, lineHeight: 18, color: '#52525b' },
  reminderStateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reminderStateText: { fontSize: 12, fontWeight: '600', color: '#52525b', flex: 1 },
  medEmptyCard: { padding: 18, alignItems: 'center', gap: 8 },
  medEmptyTitle: { fontSize: 15, fontWeight: '700', color: '#171717' },
  medEmptyText: { fontSize: 12.5, lineHeight: 18, color: '#525252', textAlign: 'center', maxWidth: 380 },
  medList: { gap: 10 },
  medCard: { padding: 14, gap: 10 },
  medRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  medName: { fontSize: 15.5, fontWeight: '700', color: '#171717' },
  medMeta: { fontSize: 12, color: '#52525b', marginTop: 2 },
  medTimesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  medTimeChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  medPaused: { opacity: 0.55 },
  medTimeText: { fontSize: 13, fontWeight: '700' },
  medFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  medNextText: { fontSize: 12, fontWeight: '600', flex: 1, minWidth: 150 },
  medIconButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  medEditTimeChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: '#e0f2fe' },
  medEditTimeText: { fontSize: 13, fontWeight: '700', color: '#0369a1' },
  medTimesHint: { fontSize: 12, lineHeight: 17, color: '#737373' },
  medSwitchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 },
  medSwitchLabel: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  medSwitchHint: { fontSize: 12, lineHeight: 17, color: '#737373', marginTop: 2 },
  section: { gap: 12 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b', flexShrink: 1 },
  historyTotalText: { fontSize: 11.5, fontWeight: '600' },
  historyFilterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  historyFilterChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  historyFilterText: { fontSize: 12.5, fontWeight: '600' },
  historyOrderText: { fontSize: 11.5, marginLeft: 'auto' },
  historyEmptyCard: { padding: 16, alignItems: 'center', gap: 10 },
  historyEmptyText: { fontSize: 13, textAlign: 'center' },
  historyGroup: { gap: 8 },
  list: { gap: 10 },
  entryCard: { padding: 14 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  entryIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  entryValue: { fontSize: 17, fontWeight: '700', color: '#18181b' },
  entryMeta: { fontSize: 12, color: '#71717a', marginTop: 2 },
  entryNotes: { fontSize: 12, color: '#71717a', marginTop: 4 },
  deleteButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalBackdrop: { ...StyleSheet.absoluteFillObject },
  modalContent: { backgroundColor: '#fff', borderRadius: 22, width: '100%', maxWidth: 520, maxHeight: '92%', overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#ececec' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 14 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, paddingBottom: 24, borderTopWidth: 1, borderTopColor: '#ececec' },
  kindRow: { flexDirection: 'row', gap: 10 },
  kindOption: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e4e9f0', backgroundColor: '#fff' },
  kindOptionActive: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  kindLabel: { fontSize: 14, fontWeight: '600', color: '#52525b' },
  kindLabelActive: { color: '#075985' },
  formRow: { flexDirection: 'row', gap: 12 },
  unitRow: { flexDirection: 'row', gap: 8 },
  unitOption: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#e4e9f0', backgroundColor: '#fff' },
  unitOptionActive: { borderColor: '#0284c7', backgroundColor: '#e0f2fe' },
  unitLabel: { fontSize: 13, fontWeight: '600', color: '#52525b' },
  unitLabelActive: { color: '#0369a1' },
  modalSectionTitle: { fontSize: 13, fontWeight: '600', color: '#404040' },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, backgroundColor: '#f0f0f0', borderWidth: 1.5, borderColor: 'transparent' },
  optionChipActive: { borderColor: '#0284c7', backgroundColor: '#e0f2fe' },
  optionChipText: { fontSize: 12.5, fontWeight: '600', color: '#52525b' },
  optionChipTextActive: { color: '#0369a1', fontWeight: '700' },
});
