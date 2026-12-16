'use client';

import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppAlert,
  AppIcon,
  Button,
  Card,
  DateField,
  Input,
  ScreenHeader,
  TimeField,
  Badge,
  VitalsChart,
  EmptyState,
} from '@/components/ui';
import { formatDate, formatTimeAgo, generateId } from '@/utils/format';
import {
  convertGlucose,
  formatGlucose,
  glucoseStatus,
  normalizeVitalRanges,
  pressureStatus,
  formatPressure,
  parseDecimal,
  validateGlucose,
  validatePressure,
  type GlucoseUnit,
} from '@/utils/vitals';
import {
  useCreateVitalSign,
  useDeleteVitalSign,
  useLatestVitalSigns,
  useVitalSigns,
  useSettings,
} from '@/hooks';
import { themed, useTheme } from '@/theme';

type Kind = 'pressure' | 'glucose';

const emptyForm = {
  kind: 'pressure' as Kind,
  systolic: '',
  diastolic: '',
  glucose: '',
  unit: 'mg/dL' as GlucoseUnit,
  measuredAt: Date.now(),
  time: `${String(new Date().getHours()).padStart(2, '0')}:${String(
    new Date().getMinutes()
  ).padStart(2, '0')}`,
  notes: '',
};

/** Junta a data escolhida (ms) com o horário "HH:mm". */
function withTime(dateMs: number, time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  const date = new Date(dateMs);
  date.setHours(Number.isFinite(hour) ? hour : 0, Number.isFinite(minute) ? minute : 0, 0, 0);
  return date.getTime();
}

export default function VitalsScreen() {
  useTheme();
  const { data: entries = [] } = useVitalSigns();
  const { data: latest } = useLatestVitalSigns();
  const createVital = useCreateVitalSign();
  const deleteVital = useDeleteVitalSign();
  const { data: settings } = useSettings();

  const [visible, setVisible] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const pressureText = useMemo(
    () => formatPressure(latest?.pressure?.systolic, latest?.pressure?.diastolic),
    [latest]
  );
  const glucoseText = useMemo(
    () =>
      latest?.glucose
        ? formatGlucose(
            latest.glucose.glucose,
            (latest.glucose.unit as GlucoseUnit) ?? 'mg/dL'
          )
        : null,
    [latest]
  );

  const ranges = normalizeVitalRanges({
    pressureSystolicMin: Number(settings?.pressureSystolicMin) || undefined,
    pressureSystolicMax: Number(settings?.pressureSystolicMax) || undefined,
    pressureDiastolicMin: Number(settings?.pressureDiastolicMin) || undefined,
    pressureDiastolicMax: Number(settings?.pressureDiastolicMax) || undefined,
    glucoseMin: Number(settings?.glucoseMin) || undefined,
    glucoseMax: Number(settings?.glucoseMax) || undefined,
  });
  const latestPressureStatus = pressureStatus(
    latest?.pressure?.systolic,
    latest?.pressure?.diastolic,
    ranges
  );
  const latestGlucoseStatus = latest?.glucose
    ? glucoseStatus(latest.glucose.glucose, (latest.glucose.unit as GlucoseUnit) ?? 'mg/dL', ranges)
    : null;
  const statusMeta = (status: 'low' | 'ok' | 'high' | null) =>
    status == null
      ? null
      : status === 'ok'
      ? { label: 'Na faixa', variant: 'success' as const }
      : status === 'low'
      ? { label: 'Abaixo da faixa', variant: 'info' as const }
      : { label: 'Acima da faixa', variant: 'danger' as const };

  const pressureSeries = entries
    .filter((entry) => entry.kind === 'pressure' && entry.systolic != null && entry.diastolic != null)
    .slice(0, 30)
    .reverse();
  const glucoseSeries = entries
    .filter((entry) => entry.kind === 'glucose' && entry.glucose != null)
    .slice(0, 30)
    .reverse();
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
      label: `Glicemia (${(latest?.glucose?.unit as GlucoseUnit) ?? 'mg/dL'})`,
      color: '#f59e0b',
      points: glucoseSeries.map((entry) => ({
        at: entry.measuredAt,
        value: convertGlucose(
          entry.glucose as number,
          (entry.unit as GlucoseUnit) ?? 'mg/dL',
          (latest?.glucose?.unit as GlucoseUnit) ?? 'mg/dL'
        ),
      })),
    },
  ];

  const openForm = (kind: Kind) => {
    setForm({ ...emptyForm, kind, measuredAt: Date.now() });
    setVisible(true);
  };

  const handleSave = async () => {
    if (form.kind === 'pressure') {
      const systolic = parseDecimal(form.systolic);
      const diastolic = parseDecimal(form.diastolic);
      const error = validatePressure(systolic, diastolic);
      if (error) {
        AppAlert.alert('Pressão inválida', error);
        return;
      }
      try {
        await createVital.mutateAsync({
          id: generateId(),
          kind: 'pressure',
          systolic: Math.round(systolic as number),
          diastolic: Math.round(diastolic as number),
          unit: 'mmHg',
          measuredAt: withTime(form.measuredAt, form.time),
          notes: form.notes.trim() || null,
        });
        setVisible(false);
        AppAlert.alert('Salvo', 'Pressão registrada.');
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
    try {
      await createVital.mutateAsync({
        id: generateId(),
        kind: 'glucose',
        glucose: glucose as number,
        unit: form.unit,
        measuredAt: withTime(form.measuredAt, form.time),
        notes: form.notes.trim() || null,
      });
      setVisible(false);
      AppAlert.alert('Salvo', 'Glicemia registrada.');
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
          <Card style={styles.summaryCard} onPress={() => openForm('pressure')}>
            <View style={styles.summaryHeader}>
              <AppIcon name="pulse" size={18} color="#3b82f6" />
              <Text style={styles.summaryLabel}>Última pressão</Text>
            </View>
            <Text style={styles.summaryValue}>{pressureText ?? '—'}</Text>
            {statusMeta(latestPressureStatus) && (<Badge variant={statusMeta(latestPressureStatus)!.variant} size="small">{statusMeta(latestPressureStatus)!.label}</Badge>)}
            <Text style={styles.summaryHint}>
              {latest?.pressure ? formatTimeAgo(latest.pressure.measuredAt) : 'Toque para registrar'}
            </Text>
          </Card>

          <Card style={styles.summaryCard} onPress={() => openForm('glucose')}>
            <View style={styles.summaryHeader}>
              <AppIcon name="water" size={18} color="#f97316" />
              <Text style={styles.summaryLabel}>Última glicemia</Text>
            </View>
            <Text style={styles.summaryValue}>{glucoseText ?? '—'}</Text>
            {statusMeta(latestGlucoseStatus) && (<Badge variant={statusMeta(latestGlucoseStatus)!.variant} size="small">{statusMeta(latestGlucoseStatus)!.label}</Badge>)}
            <Text style={styles.summaryHint}>
              {latest?.glucose ? formatTimeAgo(latest.glucose.measuredAt) : 'Toque para registrar'}
            </Text>
          </Card>
        </View>

        {(pressureSeries.length > 0 || glucoseSeries.length > 0) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Tendência</Text>
            {pressureSeries.length > 0 && (
              <Card style={styles.chartCard}>
                <Text style={styles.chartTitle}>Pressão arterial (mmHg)</Text>
                <VitalsChart
                  series={pressureChart}
                  range={{ min: ranges.pressureSystolicMin, max: ranges.pressureSystolicMax }}
                  unit=""
                  height={170}
                />
                <Text style={styles.chartHint}>
                  Faixa de referência da sistólica: {ranges.pressureSystolicMin}–{ranges.pressureSystolicMax} mmHg
                </Text>
              </Card>
            )}
            {glucoseSeries.length > 0 && (
              <Card style={styles.chartCard}>
                <Text style={styles.chartTitle}>Glicemia</Text>
                <VitalsChart
                  series={glucoseChart}
                  range={{
                    min:
                      ((latest?.glucose?.unit as GlucoseUnit) ?? 'mg/dL') === 'mmol/L'
                        ? convertGlucose(ranges.glucoseMin, 'mg/dL', 'mmol/L')
                        : ranges.glucoseMin,
                    max:
                      ((latest?.glucose?.unit as GlucoseUnit) ?? 'mg/dL') === 'mmol/L'
                        ? convertGlucose(ranges.glucoseMax, 'mg/dL', 'mmol/L')
                        : ranges.glucoseMax,
                  }}
                  height={160}
                />
                <Text style={styles.chartHint}>Faixa configurada em Ajustes; não é diagnóstico.</Text>
              </Card>
            )}
          </View>
        )}

        <Card style={styles.tipCard}>
          <View style={styles.tipHeader}>
            <AppIcon name="information-circle" size={18} color="#71717a" />
            <Text style={styles.tipTitle}>Como usar</Text>
          </View>
          <Text style={styles.tipText}>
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
                return (
                  <Card key={entry.id} style={styles.entryCard}>
                    <View style={styles.entryRow}>
                      <View
                        style={[
                          styles.entryIcon,
                          { backgroundColor: isPressure ? '#dbeafe' : '#ffedd5' },
                        ]}
                      >
                        <AppIcon
                          name={isPressure ? 'pulse' : 'water'}
                          size={18}
                          color={isPressure ? '#3b82f6' : '#f97316'}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.entryValue}>{describe(entry)}</Text>
                        <Text style={styles.entryMeta}>
                          {isPressure ? 'Pressão' : 'Glicemia'} • {formatDate(entry.measuredAt)}
                        </Text>
                        {entry.notes ? (
                          <Text style={styles.entryNotes} numberOfLines={2}>
                            {entry.notes}
                          </Text>
                        ) : null}
                      </View>
                      <TouchableOpacity
                        onPress={() => handleDelete(entry.id)}
                        hitSlop={10}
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

      <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={() => setVisible(false)}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nova medição</Text>
              <TouchableOpacity onPress={() => setVisible(false)} accessibilityLabel="Fechar">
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
                      onChangeText={(value) =>
                        setForm((current) => ({ ...current, diastolic: value }))
                      }
                      placeholder="80"
                      keyboardType="number-pad"
                    />
                  </View>
                </View>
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
                          <Text style={[styles.unitLabel, active && styles.unitLabelActive]}>
                            {unit}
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
              <Button variant="outline" onPress={() => setVisible(false)}>
                Cancelar
              </Button>
              <Button variant="primary" onPress={handleSave} loading={createVital.isPending}>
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
  summaryCard: { flexBasis: '47%', flexGrow: 1, minWidth: 160, padding: 16, gap: 6 },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryLabel: { fontSize: 12, fontWeight: '700', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  summaryValue: { fontSize: 24, fontWeight: '800', color: '#18181b' },
  summaryHint: { fontSize: 12, color: '#71717a' },
  chartCard: { padding: 16, gap: 8 },
  chartTitle: { fontSize: 14, fontWeight: '700', color: '#171717' },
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
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  entryIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  entryValue: { fontSize: 17, fontWeight: '700', color: '#18181b' },
  entryMeta: { fontSize: 12, color: '#71717a', marginTop: 2 },
  entryNotes: { fontSize: 12, color: '#71717a', marginTop: 4 },
  deleteButton: { padding: 6 },
  emptyCard: { padding: 24, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#18181b' },
  emptyDesc: { fontSize: 13, color: '#71717a', textAlign: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalBackdrop: { ...StyleSheet.absoluteFillObject },
  modalContent: { backgroundColor: '#fff', borderRadius: 22, width: '100%', maxWidth: 520, maxHeight: '92%', overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 14 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, paddingBottom: 24, borderTopWidth: 1, borderTopColor: '#ececec' },
  kindRow: { flexDirection: 'row', gap: 10 },
  kindOption: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e4e9f0', backgroundColor: '#fff' },
  kindOptionActive: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  kindLabel: { fontSize: 14, fontWeight: '600', color: '#52525b' },
  kindLabelActive: { color: '#166534' },
  formRow: { flexDirection: 'row', gap: 12 },
  unitRow: { flexDirection: 'row', gap: 8 },
  unitOption: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#e4e9f0', backgroundColor: '#fff' },
  unitOptionActive: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  unitLabel: { fontSize: 13, fontWeight: '600', color: '#52525b' },
  unitLabelActive: { color: '#166534' },
});
