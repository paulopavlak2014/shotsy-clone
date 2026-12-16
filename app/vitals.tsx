'use client';

import { useMemo, useState } from 'react';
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
  TimeField,
  VitalsChart,
  ToneIcon,
} from '@/components/ui';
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
  useLatestVitalSigns,
  useSettings,
  useUpdateVitalSign,
  useVitalSigns,
} from '@/hooks';
import { themed, useTheme } from '@/theme';
import { categoryInk } from '@/theme/tokens';

type Kind = 'pressure' | 'glucose';
type Period = 7 | 30 | 90;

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

  const cutoff = Date.now() - period * DAY;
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
          {([7, 30, 90] as const).map((days) => {
            const active = period === days;
            return (
              <TouchableOpacity
                key={days}
                style={[styles.periodChip, active && styles.periodChipActive]}
                onPress={() => setPeriod(days)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Ver últimos ${days} dias`}
              >
                <Text style={[styles.periodChipText, active && styles.periodChipTextActive]}>{days}d</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {(pressureSeries.length > 0 || glucoseSeries.length > 0) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Tendência ({period} dias)</Text>
            {pressureSeries.length > 0 && (
              <Card style={styles.chartCard} tone="pressure">
                <View style={styles.chartHeader}>
                  <View style={styles.titleRow}>
                    <ToneIcon name="pulse" tone="pressure" />
                    <Text style={[styles.chartTitle, { color: categoryInk.pressure }]}>Pressão arterial (mmHg)</Text>
                  </View>
                  {pressureAvg && <Text style={[styles.chartAvg, { color: colors.textBody }]}>Média: {pressureAvg}</Text>}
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
                  <View style={styles.titleRow}>
                    <ToneIcon name="water" tone="glucose" />
                    <Text style={[styles.chartTitle, { color: categoryInk.glucose }]}>Glicemia ({preferredUnit})</Text>
                  </View>
                  {glucoseAvg && <Text style={[styles.chartAvg, { color: colors.textBody }]}>Média: {glucoseAvg}</Text>}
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

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Histórico ({entries.length})</Text>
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
            <View style={styles.list}>
              {entries.map((entry) => {
                const isPressure = entry.kind === 'pressure';
                const extra = [
                  isPressure && entry.pulse != null ? `${entry.pulse} bpm` : '',
                  isPressure && armLabel(entry.arm) ? armLabel(entry.arm) : '',
                  !isPressure && contextLabel(entry.context) ? contextLabel(entry.context) : '',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <Card key={entry.id} style={styles.entryCard} tone={isPressure ? 'pressure' : 'glucose'}>
                    <View style={styles.entryRow}>
                      <View
                        style={[
                          styles.entryIcon,
                          { backgroundColor: isPressure ? categoryInk.pressure : categoryInk.glucose },
                        ]}
                      >
                        <AppIcon
                          name={isPressure ? 'pulse' : 'water'}
                          size={18}
                          color="#ffffff"
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.entryValue, { color: colors.text }]}>{describe(entry)}</Text>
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
    </View>
  );
}

const styles = themed({
  root: { flex: 1 },
  scroll: { flex: 1 },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
  summaryCard: { flexBasis: '47%', flexGrow: 1, minWidth: 160, padding: 16, gap: 6 },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryIconBox: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  summaryLabel: { fontSize: 12, fontWeight: '700', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  summaryValue: { fontSize: 24, fontWeight: '800', color: '#18181b' },
  summaryHint: { fontSize: 12, color: '#71717a' },
  periodRow: { flexDirection: 'row', gap: 8 },
  periodChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  periodChipActive: { backgroundColor: '#e0f2fe' },
  periodChipText: { fontSize: 12.5, fontWeight: '600', color: '#737373' },
  periodChipTextActive: { color: '#0369a1', fontWeight: '700' },
  chartCard: { padding: 16, gap: 8 },
  chartHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  chartTitle: { fontSize: 14, fontWeight: '700', color: '#171717' },
  chartAvg: { fontSize: 12.5, fontWeight: '700', color: '#0369a1' },
  chartHint: { fontSize: 11.5, color: '#737373', textAlign: 'center' },
  tipCard: { padding: 16, gap: 8, backgroundColor: '#eef2f7' },
  tipHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipTitle: { fontSize: 13, fontWeight: '700', color: '#3f3f46' },
  tipText: { fontSize: 12.5, lineHeight: 18, color: '#52525b' },
  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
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
