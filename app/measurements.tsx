'use client';

import { useMemo, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  AppAlert,
  Button,
  Card,
  DateField,
  EmptyState,
  Input,
  ScreenHeader,
  TimeField,
  VitalsChart,
  toneFromCategoryColor,
  ToneIcon,
  HistoryFooter,
  HistoryMonthHeader,
  useProgressiveList,
  type AppIconName,
} from '@/components/ui';
import { groupByMonth } from '@/utils/history';
import {
  useBodyMeasurements,
  useCreateBodyMeasurement,
  useDeleteBodyMeasurement,
  useUpdateBodyMeasurement,
  useWeightEntries,
  useCreateWeightEntry,
  useUpdateWeightEntry,
  useDeleteWeightEntry,
  useSettings,
  useProgressPhotos,
  useCreateProgressPhoto,
  useDeleteProgressPhoto,
  useDeleteAllProgressPhotos,
  useProgressPhotoData,
} from '@/hooks';
import { pickProgressPhoto } from '@/utils/progressPhotos';
import { formatDateOnly, formatDose, generateId } from '@/utils/format';
import {
  BODY_FIELDS,
  cmToUnit,
  formatMeasure,
  parseBodyCm,
  seriesForField,
  unitToCm,
  type BodyField,
  type MeasurementUnit,
} from '@/utils/bodyMeasurements';
import {
  compositionChange,
  waistHeightRatio,
  waistHipRatio,
  derivedFatMass,
  derivedLeanMass,
  devicesOf,
  filterByDevice,
  filterByPeriod,
  type CompositionEntryLike,
} from '@/utils/composition';
import { pickReferenceWeight } from '@/utils/weight';
import { themed, useTheme } from '@/theme';
import { categoryInk } from '@/theme/tokens';

type Tab = 'medidas' | 'composicao' | 'fotos';

const FIELD_ICONS: Record<string, AppIconName> = {
  waist: 'resize',
  hip: 'body',
  abdomen: 'ellipse',
  chest: 'body',
  arm: 'barbell',
  thigh: 'walk',
  neck: 'person',
};
type Period = 30 | 90 | 180 | 0;

const emptyMeasureForm = {
  measuredAt: Date.now(),
  waist: '',
  hip: '',
  abdomen: '',
  chest: '',
  arm: '',
  thigh: '',
  neck: '',
  notes: '',
};

const emptyCompForm = {
  measuredAt: Date.now(),
  time: '09:00',
  weight: '',
  height: '',
  bodyFat: '',
  muscleMass: '',
  fatMassKg: '',
  leanMassKg: '',
  skeletalMuscleKg: '',
  visceralFat: '',
  bodyWaterPct: '',
  boneMassKg: '',
  bmrKcal: '',
  device: '',
  notes: '',
};

function parseNum(text: string): number | null {
  const value = parseFloat(String(text).replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function withTime(dateMs: number, time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  const date = new Date(dateMs);
  date.setHours(Number.isFinite(hour) ? hour : 0, Number.isFinite(minute) ? minute : 0, 0, 0);
  return date.getTime();
}

function timeOf(ms: number): string {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export default function MeasurementsScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const { data: entries = [] } = useBodyMeasurements();
  const { data: weights = [] } = useWeightEntries();
  const { data: settings } = useSettings();
  const createEntry = useCreateBodyMeasurement();
  const updateEntry = useUpdateBodyMeasurement();
  const deleteEntry = useDeleteBodyMeasurement();
  const createWeight = useCreateWeightEntry();
  const updateWeight = useUpdateWeightEntry();
  const deleteWeight = useDeleteWeightEntry();

  const unit: MeasurementUnit = settings?.measurementUnit === 'in' ? 'in' : 'cm';
  const trackedRaw = Array.isArray(settings?.trackedMeasurements) ? (settings.trackedMeasurements as string[]) : null;
  const trackedFields = BODY_FIELDS.filter((field) => !trackedRaw || trackedRaw.includes(field.key));
  const fieldsToShow = trackedFields.length > 0 ? trackedFields : BODY_FIELDS;

  const [tab, setTab] = useState<Tab>(params.tab === 'composicao' ? 'composicao' : params.tab === 'fotos' ? 'fotos' : 'medidas');
  const { data: photos = [] } = useProgressPhotos();
  const createPhoto = useCreateProgressPhoto();
  const deletePhoto = useDeleteProgressPhoto();
  const deleteAllPhotos = useDeleteAllProgressPhotos();
  const [comparePhotoA, setComparePhotoA] = useState<string>('');
  const [comparePhotoB, setComparePhotoB] = useState<string>('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const sortedPhotos = useMemo(() => [...photos].sort((a, b) => a.takenAt - b.takenAt), [photos]);
  const photoA = sortedPhotos.find((p) => p.id === comparePhotoA) ?? sortedPhotos[0] ?? null;
  const photoB = sortedPhotos.find((p) => p.id === comparePhotoB) ?? sortedPhotos[sortedPhotos.length - 1] ?? null;
  const [period, setPeriod] = useState<Period>(90);
  const [field, setField] = useState<BodyField>(trackedFields[0]?.key ?? 'waist');
  const [measureVisible, setMeasureVisible] = useState(false);
  const [editingMeasureId, setEditingMeasureId] = useState<string | null>(null);
  const [measureForm, setMeasureForm] = useState(emptyMeasureForm);
  const [undoMeasure, setUndoMeasure] = useState<any | null>(null);

  const [compVisible, setCompVisible] = useState(false);
  const [editingWeightId, setEditingWeightId] = useState<string | null>(null);
  const [compForm, setCompForm] = useState(emptyCompForm);
  const [undoWeight, setUndoWeight] = useState<any | null>(null);
  const [deviceFilter, setDeviceFilter] = useState<string>('all');
  const [compareFromId, setCompareFromId] = useState<string>('');
  const [compareToId, setCompareToId] = useState<string>('');

  const selectedField = BODY_FIELDS.find((item) => item.key === field && fieldsToShow.some((f) => f.key === field)) ?? fieldsToShow[0];
  const latestMeasure = useMemo(() => {
    const valid = entries.filter((entry) => Number.isFinite(entry.measuredAt));
    return valid.length ? valid.reduce((latest, entry) => (entry.measuredAt > latest.measuredAt ? entry : latest)) : null;
  }, [entries]);

  const filteredMeasures = useMemo(() => filterByPeriod(entries, period === 0 ? null : period), [entries, period]);
  const chartSeries = useMemo(
    () =>
      seriesForField(filteredMeasures, selectedField.key).map((point) => ({
        at: point.at,
        value: cmToUnit(point.value, unit),
      })),
    [filteredMeasures, selectedField.key, unit]
  );

  const latestWeight = useMemo(
    () => (weights.length ? [...weights].sort((a, b) => b.measuredAt - a.measuredAt)[0] : null),
    [weights]
  );
  const whr = latestMeasure ? waistHipRatio(latestMeasure.waist, latestMeasure.hip) : null;
  const whtr = latestMeasure ? waistHeightRatio(latestMeasure.waist, latestWeight?.height ?? null) : null;

  const devices = useMemo(() => devicesOf(weights as CompositionEntryLike[]), [weights]);
  const compInPeriod = useMemo(() => filterByPeriod(weights as CompositionEntryLike[], period === 0 ? null : period), [weights, period]);
  const compEntries = useMemo(
    () => filterByDevice(compInPeriod, deviceFilter === 'all' ? null : deviceFilter),
    [compInPeriod, deviceFilter]
  );

  const compSeries = useMemo(() => {
    const withValues = compEntries.filter((entry) => derivedFatMass(entry) || derivedLeanMass(entry));
    return [
      { label: 'Peso', color: '#0284c7', points: withValues.map((entry) => ({ at: entry.measuredAt, value: entry.weight })) },
      {
        label: 'Massa magra',
        color: '#10b981',
        points: withValues
          .map((entry) => ({ at: entry.measuredAt, value: derivedLeanMass(entry)?.value }))
          .filter((point): point is { at: number; value: number } => point.value != null),
      },
      {
        label: 'Massa gorda',
        color: '#f97316',
        points: withValues
          .map((entry) => ({ at: entry.measuredAt, value: derivedFatMass(entry)?.value }))
          .filter((point): point is { at: number; value: number } => point.value != null),
      },
    ];
  }, [compEntries]);

  const orderedMeasures = useMemo(() => [...filteredMeasures].reverse(), [filteredMeasures]);
  const measureHistory = useProgressiveList(orderedMeasures, {
    pageSize: 6,
    resetKey: `${period}:${selectedField.key}`,
  });
  const measureGroups = useMemo(
    () => groupByMonth(measureHistory.visibleItems, (entry) => entry.measuredAt),
    [measureHistory.visibleItems]
  );
  const orderedCompEntries = useMemo(() => [...compEntries].reverse(), [compEntries]);
  const compHistory = useProgressiveList(orderedCompEntries, {
    pageSize: 6,
    resetKey: `${period}:${deviceFilter}`,
  });
  const compGroups = useMemo(
    () => groupByMonth(compHistory.visibleItems, (entry) => entry.measuredAt),
    [compHistory.visibleItems]
  );
  const orderedPhotos = useMemo(() => [...sortedPhotos].reverse(), [sortedPhotos]);
  const photoHistory = useProgressiveList(orderedPhotos, { pageSize: 6 });
  const photoGroups = useMemo(
    () => groupByMonth(photoHistory.visibleItems, (photo) => photo.takenAt),
    [photoHistory.visibleItems]
  );

  const comparable = useMemo(() => compEntries.filter((entry) => String(entry.device ?? '').trim().length > 0), [compEntries]);
  const fromEntry = comparable.find((entry) => entry.id === compareFromId) ?? comparable[0] ?? null;
  const toEntry = comparable.find((entry) => entry.id === compareToId) ?? comparable[comparable.length - 1] ?? null;
  const change = useMemo(() => compositionChange(fromEntry, toEntry), [fromEntry, toEntry]);

  const refWeight = useMemo(
    () => pickReferenceWeight(weights as any[], latestWeight?.measuredAt, ''),
    [weights, latestWeight]
  );

  // ------------------------------------------------------------------ medidas
  const openNewMeasure = () => {
    setEditingMeasureId(null);
    setMeasureForm({ ...emptyMeasureForm, measuredAt: Date.now() });
    setMeasureVisible(true);
  };

  const openEditMeasure = (entry: (typeof entries)[number]) => {
    setEditingMeasureId(entry.id);
    const toField = (value: number | null | undefined) =>
      value != null ? String(cmToUnit(value, unit)).replace('.', ',') : '';
    setMeasureForm({
      measuredAt: entry.measuredAt,
      waist: toField(entry.waist),
      hip: toField(entry.hip),
      abdomen: toField((entry as any).abdomen),
      chest: toField(entry.chest),
      arm: toField(entry.arm),
      thigh: toField(entry.thigh),
      neck: toField((entry as any).neck),
      notes: entry.notes ?? '',
    });
    setMeasureVisible(true);
  };

  const saveMeasure = async () => {
    const payload: Record<string, any> = { measuredAt: measureForm.measuredAt, notes: measureForm.notes.trim() || null };
    let hasAny = false;
    for (const item of fieldsToShow) {
      const raw = (measureForm as any)[item.key] as string;
      const parsed = parseBodyCm(raw.replace(/\./g, ','));
      if (parsed.error) {
        AppAlert.alert('Medida inválida', `${item.label}: ${parsed.error}`);
        return;
      }
      if (parsed.value != null) {
        payload[item.key] = unitToCm(parsed.value, unit);
        hasAny = true;
      } else {
        payload[item.key] = null;
      }
    }
    if (!hasAny) {
      AppAlert.alert('Sem medidas', 'Informe pelo menos uma medida.');
      return;
    }
    try {
      if (editingMeasureId) await updateEntry.mutateAsync({ id: editingMeasureId, data: payload as any });
      else await createEntry.mutateAsync({ id: generateId(), ...payload } as any);
      setMeasureVisible(false);
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const removeMeasure = async (id: string) => {
    const row = entries.find((entry) => entry.id === id);
    await deleteEntry.mutateAsync(id);
    if (row) setUndoMeasure(row);
  };

  const undoRemoveMeasure = async () => {
    if (!undoMeasure) return;
    const { id, ...rest } = undoMeasure;
    await createEntry.mutateAsync({ id, ...rest });
    setUndoMeasure(null);
  };

  // --------------------------------------------------------------- composição
  const openNewComp = () => {
    setEditingWeightId(null);
    setCompForm({ ...emptyCompForm, measuredAt: Date.now(), time: timeOf(Date.now()), device: deviceFilter !== 'all' ? deviceFilter : '' });
    setCompVisible(true);
  };

  const openEditComp = (entry: (typeof weights)[number]) => {
    setEditingWeightId(entry.id);
    const str = (value: number | null | undefined) => (value != null ? String(value).replace('.', ',') : '');
    setCompForm({
      measuredAt: entry.measuredAt,
      time: timeOf(entry.measuredAt),
      weight: str(entry.weight),
      height: str(entry.height),
      bodyFat: str(entry.bodyFat),
      muscleMass: str(entry.muscleMass),
      fatMassKg: str(entry.fatMassKg),
      leanMassKg: str(entry.leanMassKg),
      skeletalMuscleKg: str(entry.skeletalMuscleKg),
      visceralFat: str(entry.visceralFat),
      bodyWaterPct: str(entry.bodyWaterPct),
      boneMassKg: str(entry.boneMassKg),
      bmrKcal: str(entry.bmrKcal),
      device: entry.device ?? '',
      notes: entry.notes ?? '',
    });
    setCompVisible(true);
  };

  const saveComp = async () => {
    const weight = parseNum(compForm.weight);
    if (weight == null) {
      AppAlert.alert('Peso inválido', 'Informe o peso em kg.');
      return;
    }
    const payload = {
      weight,
      height: parseNum(compForm.height),
      bodyFat: parseNum(compForm.bodyFat),
      muscleMass: parseNum(compForm.muscleMass),
      fatMassKg: parseNum(compForm.fatMassKg),
      leanMassKg: parseNum(compForm.leanMassKg),
      skeletalMuscleKg: parseNum(compForm.skeletalMuscleKg),
      visceralFat: parseNum(compForm.visceralFat),
      bodyWaterPct: parseNum(compForm.bodyWaterPct),
      boneMassKg: parseNum(compForm.boneMassKg),
      bmrKcal: parseNum(compForm.bmrKcal),
      device: compForm.device.trim() || null,
      notes: compForm.notes.trim() || null,
      measuredAt: withTime(compForm.measuredAt, compForm.time),
      source: 'manual' as const,
    };
    try {
      if (editingWeightId) {
        await updateWeight.mutateAsync({ id: editingWeightId, data: payload });
      } else {
        await createWeight.mutateAsync({ id: generateId(), ...payload });
      }
      setCompVisible(false);
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const removeWeight = async (id: string) => {
    const row = weights.find((entry) => entry.id === id);
    await deleteWeight.mutateAsync(id);
    if (row) setUndoWeight(row);
  };

  const undoRemoveWeight = async () => {
    if (!undoWeight) return;
    const { id, ...rest } = undoWeight;
    await createWeight.mutateAsync({ id, ...rest });
    setUndoWeight(null);
  };

  const addPhoto = async () => {
    setPhotoBusy(true);
    try {
      const id = generateId();
      const picked = await pickProgressPhoto(id);
      await createPhoto.mutateAsync({
        id,
        takenAt: Date.now(),
        fileUri: picked.fileUri,
        dataUri: picked.dataUri,
        thumbnail: picked.thumbnail,
        createdAt: Date.now(),
      });
    } catch (error) {
      AppAlert.alert('Foto não adicionada', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <ScreenHeader title="Medidas" subtitle="Medidas corporais, composição e tendências" />

        <View style={styles.tabs}>
          <View style={styles.tabsChips}>
            {([
              ['medidas', 'Medidas'],
              ['composicao', 'Composição'],
              ['fotos', 'Fotos'],
            ] as const).map(([id, label]) => (
              <TouchableOpacity
                key={id}
                style={[styles.tab, { backgroundColor: colors.cardAlt }, tab === id && styles.tabActive]}
                onPress={() => setTab(id)}
                accessibilityRole="button"
                accessibilityState={{ selected: tab === id }}
              >
                <Text style={[styles.tabText, { color: colors.textMuted }, tab === id && styles.tabTextActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Button
            variant="primary"
            size="small"
            style={styles.tabsAction}
            onPress={() => (tab === 'medidas' ? openNewMeasure() : tab === 'composicao' ? openNewComp() : addPhoto())}
            loading={photoBusy}
          >
            Registrar
          </Button>
        </View>

        <View style={styles.periodRow}>
          {([[30, '30d'], [90, '90d'], [180, '180d'], [0, 'Tudo']] as const).map(([days, label]) => {
            const active = period === days;
            return (
              <TouchableOpacity
                key={days}
                style={[styles.periodChip, { backgroundColor: colors.cardAlt }, active && { backgroundColor: colors.primarySoft }]}
                onPress={() => setPeriod(days)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.periodChipText, { color: colors.textMuted }, active && { color: colors.primary }]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {tab === 'medidas' ? (
          <>
            {undoMeasure && (
              <Card style={styles.undoCard} padding={12}>
                <Text style={styles.undoText}>Medição removida.</Text>
                <Button variant="ghost" size="small" onPress={undoRemoveMeasure}>Desfazer</Button>
              </Card>
            )}

            {entries.length === 0 ? (
              <Card tone="weight">
                <EmptyState
                  icon="resize-outline"
                  title="Nenhuma medida registrada"
                  description="Escolha em Ajustes quais medidas acompanhar e registre a primeira."
                  actionLabel="Registrar medida"
                  onAction={openNewMeasure}
                  tone="weight"
                />
              </Card>
            ) : (
              <>
                <View style={styles.latestGrid}>
                  {fieldsToShow.map((item) => {
                    const value = latestMeasure ? (latestMeasure as any)[item.key] : null;
                    const series = seriesForField(entries, item.key);
                    const first = series[0]?.value;
                    const last = series[series.length - 1]?.value;
                    const delta = first != null && last != null && series.length > 1 ? last - first : null;
                    const fieldTone = toneFromCategoryColor(item.color);
                    return (
                      <Card key={item.key} padding={14} style={styles.latestCard} tone={fieldTone}>
                        <View style={styles.latestHeader}>
                          <ToneIcon
                            name={FIELD_ICONS[item.key] ?? 'body'}
                            tone={fieldTone ?? 'weight'}
                            size={15}
                            boxSize={28}
                          />
                          <Text style={[styles.latestLabel, fieldTone ? { color: categoryInk[fieldTone] } : null]}>
                            {item.label}
                          </Text>
                        </View>
                        <Text style={[styles.latestValue, { color: colors.text }]}>
                          {value != null ? formatMeasure(value, unit) : '—'}
                        </Text>
                        {delta != null ? (
                          <Text style={[styles.latestDelta, { color: delta <= 0 ? '#15803d' : '#dc2626' }]}>
                            {delta > 0 ? '+' : ''}{formatMeasure(Math.abs(delta), unit)} desde o 1º registro
                          </Text>
                        ) : (
                          <Text style={styles.latestHint}>sem comparação</Text>
                        )}
                      </Card>
                    );
                  })}
                </View>

                <View style={[styles.ratioRow, !wide && { flexDirection: 'column' }]}>
                  <Card padding={14} style={styles.ratioCard} tone="goal">
                    <View style={styles.titleRow}>
                      <ToneIcon name="git-compare" tone="goal" size={15} boxSize={28} />
                      <Text style={[styles.ratioLabel, { color: categoryInk.goal }]}>Relação cintura/quadril</Text>
                    </View>
                    <Text style={[styles.ratioValue, { color: colors.text }]}>
                      {whr != null ? whr.toFixed(2).replace('.', ',') : '—'}
                    </Text>
                    <Text style={[styles.ratioHint, { color: colors.textBody }]}>
                      Número neutro calculado (cintura ÷ quadril). Sem classificação de risco.
                    </Text>
                  </Card>
                  <Card padding={14} style={styles.ratioCard} tone="diary">
                    <View style={styles.titleRow}>
                      <ToneIcon name="analytics" tone="diary" size={15} boxSize={28} />
                      <Text style={[styles.ratioLabel, { color: categoryInk.diary }]}>Relação cintura/altura</Text>
                    </View>
                    <Text style={[styles.ratioValue, { color: colors.text }]}>
                      {whtr != null ? whtr.toFixed(2).replace('.', ',') : '—'}
                    </Text>
                    <Text style={[styles.ratioHint, { color: colors.textBody }]}>
                      {whtr != null ? 'Número neutro calculado (cintura ÷ altura). Sem classificação de risco.' : 'Informe altura e cintura para calcular.'}
                    </Text>
                  </Card>
                </View>

                <View style={styles.section}>
                  <View style={styles.titleRow}>
                    <ToneIcon name="trending-up" tone={toneFromCategoryColor(selectedField.color) ?? 'weight'} />
                    <Text style={styles.sectionTitle}>Evolução</Text>
                  </View>
                  <View style={styles.chips}>
                    {fieldsToShow.map((item) => {
                      const active = selectedField.key === item.key;
                      return (
                        <TouchableOpacity
                          key={item.key}
                          onPress={() => setField(item.key)}
                          style={[styles.chip, active && { backgroundColor: `${item.color}1f`, borderColor: item.color }]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.chipText, active && { color: item.color, fontWeight: '700' }]}>{item.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Card padding={16} tone={toneFromCategoryColor(selectedField.color) ?? 'weight'}>
                    {chartSeries.length === 0 ? (
                      <EmptyState
                        icon="analytics-outline"
                        title="Sem registros no período"
                        description={`Nenhuma medição de ${selectedField.label.toLowerCase()} neste recorte.`}
                        actionLabel="Ver tudo"
                        onAction={() => setPeriod(0)}
                        tone="weight"
                      />
                    ) : (
                      <VitalsChart
                        series={[{ label: `${selectedField.label} (${unit})`, color: selectedField.color, points: chartSeries }]}
                        height={180}
                        unit={unit}
                      />
                    )}
                  </Card>
                </View>

                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <View style={styles.titleRow}>
                      <ToneIcon name="time" tone="calendar" />
                      <Text style={styles.sectionTitle}>Histórico ({filteredMeasures.length})</Text>
                    </View>
                    <Text style={styles.ratioHint}>Mais recentes primeiro</Text>
                  </View>
                  {filteredMeasures.length === 0 ? (
                    <Card padding={0} tone="calendar">
                      <Text style={styles.emptyText}>Nenhuma medição neste período.</Text>
                    </Card>
                  ) : (
                    <>
                      {measureGroups.map((group) => (
                        <View key={group.key} style={styles.historyGroup}>
                          <HistoryMonthHeader label={group.label} count={group.items.length} tone="weight" />
                          <Card padding={0} tone="calendar">
                            {group.items.map((entry, index) => (
                              <View key={entry.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <Text style={styles.rowDate}>{formatDateOnly(entry.measuredAt)}</Text>
                                  <Text style={styles.rowValues} numberOfLines={2}>
                                    {fieldsToShow
                                      .filter((item) => (entry as any)[item.key] != null)
                                      .map((item) => `${item.label} ${formatMeasure((entry as any)[item.key], unit)}`)
                                      .join(' · ') || 'Sem medidas'}
                                  </Text>
                                  {entry.notes ? <Text style={styles.rowNotes} numberOfLines={2}>{entry.notes}</Text> : null}
                                </View>
                                <TouchableOpacity style={styles.iconBtn} onPress={() => openEditMeasure(entry)} accessibilityRole="button" accessibilityLabel="Editar medição">
                                  <Ionicons name="create-outline" size={18} color="#0284c7" />
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.iconBtn} onPress={() => removeMeasure(entry.id)} accessibilityRole="button" accessibilityLabel="Excluir medição">
                                  <Ionicons name="trash-outline" size={18} color="#dc2626" />
                                </TouchableOpacity>
                              </View>
                            ))}
                          </Card>
                        </View>
                      ))}
                      <HistoryFooter
                        shown={measureHistory.shownCount}
                        total={measureHistory.total}
                        onShowMore={measureHistory.showMore}
                        onCollapse={measureHistory.collapse}
                        pageSize={6}
                      />
                    </>
                  )}
                </View>
              </>
            )}
          </>
        ) : tab === 'composicao' ? (
          <>
            {undoWeight && (
              <Card style={styles.undoCard} padding={12}>
                <Text style={styles.undoText}>Registro de composição removido.</Text>
                <Button variant="ghost" size="small" onPress={undoRemoveWeight}>Desfazer</Button>
              </Card>
            )}

            <Card style={styles.warnBox} padding={12} tone="diary">
              <ToneIcon name="information-circle" tone="diary" size={16} boxSize={28} />
              <Text style={[styles.warnText, { color: colors.textBody }]}>
                Valores de bioimpedância variam entre aparelhos e condições (hidratação, horário). Compare apenas registros do mesmo aparelho/fonte. Massa gorda e magra sem valor informado são calculadas pelo peso × % de gordura e aparecem marcadas como “calculado”.
              </Text>
            </Card>

            {devices.length > 0 && (
              <View style={styles.chips}>
                {['all', ...devices].map((device) => {
                  const active = deviceFilter === device;
                  return (
                    <TouchableOpacity
                      key={device}
                      style={[styles.chip, active && { backgroundColor: '#e0f2fe', borderColor: '#0284c7' }]}
                      onPress={() => {
                        setDeviceFilter(device);
                        setCompareFromId('');
                        setCompareToId('');
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.chipText, active && { color: colors.primary, fontWeight: '700' }]}>
                        {device === 'all' ? 'Todos os aparelhos' : device}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {weights.length === 0 ? (
              <Card tone="weight">
                <EmptyState
                  icon="body-outline"
                  title="Nenhum registro de peso/composição"
                  description="Registre peso e, se tiver, os valores da bioimpedância na mesma data/hora."
                  actionLabel="Registrar"
                  onAction={openNewComp}
                  tone="weight"
                />
              </Card>
            ) : (
              <>
                <Card padding={16} style={{ gap: 8 }} tone="weight">
                  <View style={styles.titleRow}>
                    <ToneIcon name="stats-chart" tone="weight" />
                    <Text style={[styles.chartTitle, { color: categoryInk.weight }]}>Peso, massa magra e massa gorda (kg)</Text>
                  </View>
                  {compSeries[0].points.length === 0 ? (
                    <Text style={styles.emptyText}>Nenhum registro de composição neste recorte.</Text>
                  ) : (
                    <VitalsChart series={compSeries} height={210} unit="kg" />
                  )}
                  <Text style={styles.ratioHint}>
                    Pontos com apenas peso aparecem na linha de peso. Massa magra/gorda usa o valor informado ou o calculado (peso × % gordura).
                  </Text>
                </Card>

                <Card padding={16} style={{ gap: 10 }} tone="goal">
                  <View style={styles.titleRow}>
                    <ToneIcon name="swap-vertical" tone="goal" />
                    <Text style={[styles.chartTitle, { color: categoryInk.goal }]}>Do que mudou</Text>
                  </View>
                  {comparable.length < 2 ? (
                    <Text style={styles.emptyText}>
                      Informe o aparelho/fonte em pelo menos dois registros para comparar massa gorda e massa magra entre datas.
                    </Text>
                  ) : (
                    <>
                      <Text style={styles.compareLabel}>De:</Text>
                      <View style={styles.chips}>
                        {comparable.map((entry) => {
                          const active = fromEntry?.id === entry.id;
                          return (
                            <TouchableOpacity
                              key={`from-${entry.id}`}
                              style={[styles.chip, active && { backgroundColor: '#e0f2fe', borderColor: '#0284c7' }]}
                              onPress={() => setCompareFromId(entry.id ?? '')}
                            >
                              <Text style={[styles.chipText, active && { color: colors.primary, fontWeight: '700' }]}>{formatDateOnly(entry.measuredAt).slice(0, 5)}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <Text style={styles.compareLabel}>Até:</Text>
                      <View style={styles.chips}>
                        {comparable.map((entry) => {
                          const active = toEntry?.id === entry.id;
                          return (
                            <TouchableOpacity
                              key={`to-${entry.id}`}
                              style={[styles.chip, active && { backgroundColor: '#dcfce7', borderColor: '#15803d' }]}
                              onPress={() => setCompareToId(entry.id ?? '')}
                            >
                              <Text style={[styles.chipText, active && { color: '#15803d', fontWeight: '700' }]}>{formatDateOnly(entry.measuredAt).slice(0, 5)}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      {change ? (
                        <View style={styles.changeBox}>
                          <Text style={styles.changeTitle}>
                            {change.fatDelta != null
                              ? `${change.fatDelta > 0 ? '+' : ''}${formatDose(change.fatDelta, 'kg')} de massa gorda`
                              : 'Massa gorda indisponível'}
                            {' · '}
                            {change.leanDelta != null
                              ? `${change.leanDelta > 0 ? '+' : ''}${formatDose(change.leanDelta, 'kg')} de massa magra`
                              : 'Massa magra indisponível'}
                          </Text>
                          <Text style={styles.ratioHint}>
                            Mesmo aparelho: {change.device} · {formatDateOnly(change.fromAt)} → {formatDateOnly(change.toAt)}
                            {(change.fatComputed || change.leanComputed) ? ' · inclui valor calculado' : ''}
                          </Text>
                        </View>
                      ) : (
                        <Text style={styles.emptyText}>Escolha duas datas diferentes do mesmo aparelho.</Text>
                      )}
                    </>
                  )}
                </Card>

                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <View style={styles.titleRow}>
                      <ToneIcon name="list" tone="weight" />
                      <Text style={styles.sectionTitle}>Registros ({compEntries.length})</Text>
                    </View>
                    <Text style={styles.ratioHint}>
                      {refWeight ? `Referência: ${formatDateOnly(refWeight.measuredAt)}` : ''}
                    </Text>
                  </View>
                  {compEntries.length === 0 ? (
                    <Card padding={0} tone="calendar">
                      <Text style={styles.emptyText}>Nenhum registro neste período/aparelho.</Text>
                    </Card>
                  ) : (
                    <>
                      {compGroups.map((group) => (
                        <View key={group.key} style={styles.historyGroup}>
                          <HistoryMonthHeader label={group.label} count={group.items.length} tone="weight" />
                          <Card padding={0} tone="calendar">
                            {group.items.map((entry, index) => {
                              const raw = weights.find((w) => w.id === entry.id) as (typeof weights)[number] | undefined;
                              const fat = derivedFatMass(entry);
                              const lean = derivedLeanMass(entry);
                              return (
                                <View key={entry.id ?? index} style={[styles.row, index > 0 && styles.rowBorder]}>
                                  <View style={{ flex: 1, minWidth: 0 }}>
                                    <Text style={styles.rowDate}>
                                      {formatDateOnly(entry.measuredAt)} · {formatDose(entry.weight, 'kg')}
                                      {entry.device ? ` · ${entry.device}` : ''}
                                    </Text>
                                    <Text style={styles.rowValues} numberOfLines={2}>
                                      {[
                                        entry.bodyFat != null ? `Gordura ${String(entry.bodyFat).replace('.', ',')}%` : '',
                                        entry.muscleMass != null ? `Muscular ${formatDose(entry.muscleMass, 'kg')}` : '',
                                        entry.skeletalMuscleKg != null ? `Musc. esquelética ${formatDose(entry.skeletalMuscleKg, 'kg')}` : '',
                                        fat ? `Massa gorda ${formatDose(fat.value, 'kg')}${fat.computed ? ' (calculado)' : ''}` : '',
                                        lean ? `Massa magra ${formatDose(lean.value, 'kg')}${lean.computed ? ' (calculado)' : ''}` : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ') || 'Somente peso'}
                                    </Text>
                                    {entry.notes ? <Text style={styles.rowNotes}>{entry.notes}</Text> : null}
                                  </View>
                                  {raw && (
                                    <>
                                      <TouchableOpacity style={styles.iconBtn} onPress={() => openEditComp(raw)} accessibilityRole="button" accessibilityLabel="Editar registro">
                                        <Ionicons name="create-outline" size={18} color="#0284c7" />
                                      </TouchableOpacity>
                                      <TouchableOpacity style={styles.iconBtn} onPress={() => removeWeight(raw.id)} accessibilityRole="button" accessibilityLabel="Excluir registro">
                                        <Ionicons name="trash-outline" size={18} color="#dc2626" />
                                      </TouchableOpacity>
                                    </>
                                  )}
                                </View>
                              );
                            })}
                          </Card>
                        </View>
                      ))}
                      <HistoryFooter
                        shown={compHistory.shownCount}
                        total={compHistory.total}
                        onShowMore={compHistory.showMore}
                        onCollapse={compHistory.collapse}
                        pageSize={6}
                      />
                    </>
                  )}
                </View>
              </>
            )}
          </>
        ) : (
          <>
            <Card style={styles.warnBox} padding={12} tone="diary">
              <ToneIcon name="information-circle" tone="diary" size={16} boxSize={28} />
              <Text style={[styles.warnText, { color: colors.textBody }]}>
                As fotos ficam armazenadas localmente no aparelho/navegador (recomprimidas em JPEG ~1280 px, sem EXIF/GPS). Elas só entram no backup se você escolher incluí-las, o que aumenta o tamanho do arquivo. Excluir as fotos não apaga medidas nem peso.
              </Text>
            </Card>
            {sortedPhotos.length === 0 ? (
              <Card tone="mood">
                <EmptyState
                  icon="camera-outline"
                  title="Nenhuma foto de progresso"
                  description="Registre fotos para comparar duas datas lado a lado."
                  actionLabel="Adicionar foto"
                  onAction={addPhoto}
                  tone="weight"
                />
              </Card>
            ) : (
              <>
                <Card padding={16} style={{ gap: 10 }} tone="mood">
                  <View style={styles.titleRow}>
                    <ToneIcon name="images" tone="mood" />
                    <Text style={[styles.chartTitle, { color: categoryInk.mood }]}>Comparar antes e depois</Text>
                  </View>
                  <Text style={styles.compareLabel}>Antes:</Text>
                  <View style={styles.chips}>
                    {sortedPhotos.map((photo) => {
                      const active = photoA?.id === photo.id;
                      return (
                        <TouchableOpacity key={`a-${photo.id}`} style={[styles.chip, active && { backgroundColor: '#e0f2fe', borderColor: '#0284c7' }]} onPress={() => setComparePhotoA(photo.id)}>
                          <Text style={[styles.chipText, active && { color: colors.primary, fontWeight: '700' }]}>{formatDateOnly(photo.takenAt).slice(0, 5)}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={styles.compareLabel}>Depois:</Text>
                  <View style={styles.chips}>
                    {sortedPhotos.map((photo) => {
                      const active = photoB?.id === photo.id;
                      return (
                        <TouchableOpacity key={`b-${photo.id}`} style={[styles.chip, active && { backgroundColor: '#dcfce7', borderColor: '#15803d' }]} onPress={() => setComparePhotoB(photo.id)}>
                          <Text style={[styles.chipText, active && { color: '#15803d', fontWeight: '700' }]}>{formatDateOnly(photo.takenAt).slice(0, 5)}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {photoA && photoB && photoA.id !== photoB.id ? (
                    <View style={styles.compareRow}>
                      <View style={styles.compareCol}>
                        <Text style={styles.compareCaption}>Antes · {formatDateOnly(photoA.takenAt)}</Text>
                        <PhotoView photo={photoA} />
                      </View>
                      <View style={styles.compareCol}>
                        <Text style={styles.compareCaption}>Depois · {formatDateOnly(photoB.takenAt)}</Text>
                        <PhotoView photo={photoB} />
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.emptyText}>Escolha duas datas diferentes para comparar lado a lado.</Text>
                  )}
                </Card>

                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <View style={styles.titleRow}>
                      <ToneIcon name="camera" tone="mood" />
                      <Text style={styles.sectionTitle}>Fotos ({sortedPhotos.length})</Text>
                    </View>
                    <Button
                      variant="ghost"
                      size="small"
                      onPress={() =>
                        AppAlert.alert('Excluir todas as fotos', 'As medidas, peso e demais dados serão mantidos. Remover todas as fotos?', [
                          { text: 'Cancelar', style: 'cancel' },
                          { text: 'Excluir fotos', style: 'destructive', onPress: () => deleteAllPhotos.mutate() },
                        ])
                      }
                    >
                      Excluir só as fotos
                    </Button>
                  </View>
                  {photoGroups.map((group) => (
                    <View key={group.key} style={styles.historyGroup}>
                      <HistoryMonthHeader label={group.label} count={group.items.length} tone="mood" />
                      <Card padding={0} tone="calendar">
                        {group.items.map((photo, index) => (
                          <View key={photo.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                            <Image source={{ uri: photo.thumbnail ?? photo.fileUri ?? undefined }} style={styles.photoThumbSmall} />
                            <Text style={[styles.rowDate, { flex: 1 }]}>{formatDateOnly(photo.takenAt)}</Text>
                            <TouchableOpacity
                              style={styles.iconBtn}
                              onPress={() =>
                                AppAlert.alert('Excluir foto', 'Remover esta foto?', [
                                  { text: 'Cancelar', style: 'cancel' },
                                  { text: 'Excluir', style: 'destructive', onPress: () => deletePhoto.mutate(photo.id) },
                                ])
                              }
                              accessibilityRole="button"
                              accessibilityLabel="Excluir foto"
                            >
                              <Ionicons name="trash-outline" size={18} color="#dc2626" />
                            </TouchableOpacity>
                          </View>
                        ))}
                      </Card>
                    </View>
                  ))}
                  <HistoryFooter
                    shown={photoHistory.shownCount}
                    total={photoHistory.total}
                    onShowMore={photoHistory.showMore}
                    onCollapse={photoHistory.collapse}
                    pageSize={6}
                  />
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* Modal medidas */}
      <Modal visible={measureVisible} animationType="slide" transparent onRequestClose={() => setMeasureVisible(false)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMeasureVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingMeasureId ? 'Editar medidas' : 'Registrar medidas'}</Text>
              <TouchableOpacity onPress={() => setMeasureVisible(false)} accessibilityLabel="Fechar" hitSlop={10}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              <DateField label="Data" value={measureForm.measuredAt} onChange={(ms) => setMeasureForm((c) => ({ ...c, measuredAt: ms }))} />
              <View style={styles.formGrid}>
                {fieldsToShow.map((item) => (
                  <View key={item.key} style={styles.formField}>
                    <Input
                      label={`${item.label} (${unit})`}
                      value={(measureForm as any)[item.key]}
                      onChangeText={(value) => setMeasureForm((current) => ({ ...current, [item.key]: value }))}
                      placeholder={unit === 'in' ? 'Ex.: 32,5' : 'Ex.: 82,5'}
                      keyboardType="decimal-pad"
                    />
                  </View>
                ))}
              </View>
              <Input label="Observações (opcional)" value={measureForm.notes} onChangeText={(value) => setMeasureForm((c) => ({ ...c, notes: value }))} placeholder="Ex.: em jejum, mesma fita..." multiline numberOfLines={2} />
              <Text style={styles.ratioHint}>Ajuste quais medidas aparecem em Ajustes → Medidas e composição.</Text>
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setMeasureVisible(false)}>Cancelar</Button>
              <Button variant="primary" onPress={saveMeasure} loading={createEntry.isPending || updateEntry.isPending}>Salvar</Button>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal composição */}
      <Modal visible={compVisible} animationType="slide" transparent onRequestClose={() => setCompVisible(false)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCompVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingWeightId ? 'Editar peso e composição' : 'Registrar peso e composição'}</Text>
              <TouchableOpacity onPress={() => setCompVisible(false)} accessibilityLabel="Fechar" hitSlop={10}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              <View style={styles.formRow}>
                <DateField label="Data" value={compForm.measuredAt} onChange={(ms) => setCompForm((c) => ({ ...c, measuredAt: ms }))} style={{ flex: 1 }} />
                <View style={{ width: 120 }}>
                  <TimeField label="Hora" value={compForm.time} onChange={(time) => setCompForm((c) => ({ ...c, time }))} step={30} />
                </View>
              </View>
              <Input label="Peso (kg) *" value={compForm.weight} onChangeText={(v) => setCompForm((c) => ({ ...c, weight: v }))} keyboardType="decimal-pad" placeholder="Ex.: 78,4" />
              <View style={styles.formGrid}>
                {([
                  ['height', 'Altura (cm)'],
                  ['bodyFat', 'Gordura corporal (%)'],
                  ['muscleMass', 'Massa muscular aparelho (kg)'],
                  ['skeletalMuscleKg', 'Massa muscular esquelética (kg)'],
                  ['fatMassKg', 'Massa gorda aparelho (kg)'],
                  ['leanMassKg', 'Massa magra aparelho (kg)'],
                  ['visceralFat', 'Gordura visceral (nível)'],
                  ['bodyWaterPct', 'Água corporal (%)'],
                  ['boneMassKg', 'Massa óssea (kg)'],
                  ['bmrKcal', 'TMB (kcal)'],
                ] as const).map(([key, label]) => (
                  <View key={key} style={styles.formField}>
                    <Input
                      label={label}
                      value={(compForm as any)[key]}
                      onChangeText={(value) => setCompForm((current) => ({ ...current, [key]: value }))}
                      placeholder="Opcional"
                      keyboardType="decimal-pad"
                    />
                  </View>
                ))}
              </View>
              <Input
                label="Aparelho / fonte"
                value={compForm.device}
                onChangeText={(value) => setCompForm((c) => ({ ...c, device: value }))}
                placeholder="Ex.: Balança X, clínica Y"
                helperText="Compare massa gorda/magra só entre registros do mesmo aparelho."
              />
              {devices.length > 0 && (
                <View style={styles.chips}>
                  {devices.map((device) => (
                    <TouchableOpacity key={device} style={styles.chip} onPress={() => setCompForm((c) => ({ ...c, device }))}>
                      <Text style={styles.chipText}>{device}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <Input label="Observações (opcional)" value={compForm.notes} onChangeText={(value) => setCompForm((c) => ({ ...c, notes: value }))} multiline numberOfLines={2} />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setCompVisible(false)}>Cancelar</Button>
              <Button variant="primary" onPress={saveComp} loading={createWeight.isPending || updateWeight.isPending}>Salvar</Button>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = themed({
  root: { flex: 1, backgroundColor: '#ffffff' },
  scroll: { flex: 1, backgroundColor: '#ffffff' },
  content: { padding: 20, paddingBottom: 90, gap: 14 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tabsChips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, flexShrink: 1 },
  tabsAction: { marginLeft: 'auto' },
  tab: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  tabActive: { backgroundColor: '#0369a1' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#6b6b6b' },
  tabTextActive: { color: '#ffffff', fontWeight: '700' },
  periodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  periodChip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  periodChipActive: { backgroundColor: '#e0f2fe' },
  periodChipText: { fontSize: 12.5, fontWeight: '600', color: '#6b6b6b' },
  periodChipTextActive: { color: '#0369a1', fontWeight: '700' },
  undoCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#e0f2fe' },
  undoText: { flex: 1, fontSize: 12.5, fontWeight: '600', color: '#075985' },
  latestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  latestCard: { flexBasis: '30%', flexGrow: 1, minWidth: 104, gap: 4 },
  latestHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  latestLabel: { fontSize: 12, fontWeight: '600', color: '#6b6b6b' },
  latestValue: { fontSize: 18, fontWeight: '700', color: '#171717' },
  latestDelta: { fontSize: 10.5, fontWeight: '600' },
  latestHint: { fontSize: 10.5, color: '#6b6b6b' },
  ratioRow: { flexDirection: 'row', gap: 10 },
  ratioCard: { flex: 1, gap: 2 },
  ratioLabel: { fontSize: 12, fontWeight: '600', color: '#6b6b6b' },
  ratioValue: { fontSize: 22, fontWeight: '700', color: '#171717' },
  ratioHint: { fontSize: 11.5, color: '#6b6b6b', lineHeight: 16 },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  historyGroup: { gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#171717' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0', borderWidth: 1.5, borderColor: 'transparent' },
  chipText: { fontSize: 12.5, fontWeight: '600', color: '#6b6b6b' },
  chartTitle: { fontSize: 15, fontWeight: '700', color: '#171717' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#ececec' },
  rowDate: { fontSize: 13, fontWeight: '700', color: '#171717' },
  rowValues: { fontSize: 12.5, color: '#404040', marginTop: 2, lineHeight: 18 },
  rowNotes: { fontSize: 11.5, color: '#6b6b6b', marginTop: 2, fontStyle: 'italic' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 12.5, color: '#6b6b6b', padding: 16, textAlign: 'center', lineHeight: 18 },
  warnBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#e0f2fe' },
  warnText: { flex: 1, fontSize: 12, color: '#075985', lineHeight: 17 },
  compareLabel: { fontSize: 12.5, fontWeight: '700', color: '#404040' },
  changeBox: { backgroundColor: '#f5f5f5', borderRadius: 14, padding: 12, gap: 4 },
  changeTitle: { fontSize: 14, fontWeight: '700', color: '#171717' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modalContent: { backgroundColor: '#fff', borderRadius: 22, width: '100%', maxWidth: 560, maxHeight: '92%', overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18, borderBottomWidth: 1, borderBottomColor: '#ececec' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#171717', flex: 1 },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 18, gap: 12 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, padding: 18, borderTopWidth: 1, borderTopColor: '#ececec' },
  formRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  formField: { flexBasis: '46%', flexGrow: 1, minWidth: 130 },
  compareRow: { flexDirection: 'row', gap: 10 },
  compareCol: { flex: 1, gap: 6 },
  compareCaption: { fontSize: 12, fontWeight: '600', color: '#404040', textAlign: 'center' },
  compareImageWrap: { aspectRatio: 3 / 4, borderRadius: 16, overflow: 'hidden', backgroundColor: '#f0f0f0', alignItems: 'center', justifyContent: 'center' },
  compareImage: { width: '100%', height: '100%' },
  photoThumbSmall: { width: 44, height: 56, borderRadius: 10, backgroundColor: '#f0f0f0' },
});

function PhotoView({ photo }: { photo: { id: string; fileUri?: string | null; thumbnail?: string | null } }) {
  const { data } = useProgressPhotoData(photo.fileUri ? null : photo.id);
  const uri = photo.fileUri ?? data?.dataUri ?? photo.thumbnail ?? undefined;
  return (
    <View style={styles.compareImageWrap}>
      {uri ? <Image source={{ uri }} style={styles.compareImage} resizeMode="cover" /> : <Text style={styles.emptyText}>Imagem indisponível</Text>}
    </View>
  );
}
