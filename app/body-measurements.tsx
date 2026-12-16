'use client';

import { useMemo, useState } from 'react';
import { View, Text, ScrollView, Modal, Pressable, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  ScreenHeader,
  Card,
  Button,
  Input,
  DateField,
  AppAlert,
  EmptyState,
  VitalsChart,
  Badge,
} from '@/components/ui';
import {
  useBodyMeasurements,
  useCreateBodyMeasurement,
  useUpdateBodyMeasurement,
  useDeleteBodyMeasurement,
} from '@/hooks';
import { formatDateOnly, formatDate, generateId } from '@/utils/format';
import {
  BODY_FIELDS,
  fieldDelta,
  latestMeasurement,
  parseBodyCm,
  seriesForField,
  type BodyField,
} from '@/utils/bodyMeasurements';
import { themed } from '@/theme';

const emptyForm = {
  measuredAt: Date.now(),
  waist: '',
  hip: '',
  chest: '',
  arm: '',
  thigh: '',
  notes: '',
};

export default function BodyMeasurementsScreen() {
  const { data: entries = [] } = useBodyMeasurements();
  const createEntry = useCreateBodyMeasurement();
  const updateEntry = useUpdateBodyMeasurement();
  const deleteEntry = useDeleteBodyMeasurement();

  const [field, setField] = useState<BodyField>('waist');
  const [visible, setVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  const latest = useMemo(() => latestMeasurement(entries), [entries]);
  const series = useMemo(() => seriesForField(entries, field), [entries, field]);
  const selectedField = BODY_FIELDS.find((item) => item.key === field) ?? BODY_FIELDS[0];

  const openNew = () => {
    setEditingId(null);
    setForm({ ...emptyForm, measuredAt: Date.now() });
    setVisible(true);
  };

  const openEdit = (entry: (typeof entries)[number]) => {
    setEditingId(entry.id);
    setForm({
      measuredAt: entry.measuredAt,
      waist: entry.waist != null ? String(entry.waist).replace('.', ',') : '',
      hip: entry.hip != null ? String(entry.hip).replace('.', ',') : '',
      chest: entry.chest != null ? String(entry.chest).replace('.', ',') : '',
      arm: entry.arm != null ? String(entry.arm).replace('.', ',') : '',
      thigh: entry.thigh != null ? String(entry.thigh).replace('.', ',') : '',
      notes: entry.notes ?? '',
    });
    setVisible(true);
  };

  const handleSave = async () => {
    const parsed = {
      waist: parseBodyCm(form.waist),
      hip: parseBodyCm(form.hip),
      chest: parseBodyCm(form.chest),
      arm: parseBodyCm(form.arm),
      thigh: parseBodyCm(form.thigh),
    };
    for (const item of Object.values(parsed)) {
      if (item.error) {
        AppAlert.alert('Medida inválida', item.error);
        return;
      }
    }
    const hasAny = Object.values(parsed).some((item) => item.value != null);
    if (!hasAny) {
      AppAlert.alert('Sem medidas', 'Informe pelo menos uma medida em cm.');
      return;
    }
    const payload = {
      measuredAt: form.measuredAt,
      waist: parsed.waist.value,
      hip: parsed.hip.value,
      chest: parsed.chest.value,
      arm: parsed.arm.value,
      thigh: parsed.thigh.value,
      notes: form.notes.trim() || null,
    };
    try {
      if (editingId) {
        await updateEntry.mutateAsync({ id: editingId, data: payload });
      } else {
        await createEntry.mutateAsync({ id: generateId(), ...payload });
      }
      setVisible(false);
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const handleDelete = (id: string) => {
    AppAlert.alert('Excluir medição', 'Remover esta medição de medidas corporais?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => deleteEntry.mutate(id) },
    ]);
  };

  return (
    <View style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <ScreenHeader
          title="Medidas corporais"
          subtitle="Cintura, quadril e outras medidas em cm"
          action={
            <Button variant="primary" size="small" onPress={openNew}>
              Registrar
            </Button>
          }
        />

        {entries.length === 0 ? (
          <Card>
            <EmptyState
              icon="resize-outline"
              title="Nenhuma medida registrada"
              description="Anote cintura, quadril ou outras medidas para acompanhar a evolução além do peso."
              actionLabel="Registrar medida"
              onAction={openNew}
              tone="weight"
            />
          </Card>
        ) : (
          <>
            <View style={styles.latestGrid}>
              {BODY_FIELDS.map((item) => {
                const value = latest ? latest[item.key] : null;
                const delta = fieldDelta(entries, item.key);
                return (
                  <Card key={item.key} padding={14} style={styles.latestCard}>
                    <View style={styles.latestHeader}>
                      <View style={[styles.dot, { backgroundColor: item.color }]} />
                      <Text style={styles.latestLabel}>{item.label}</Text>
                    </View>
                    <Text style={styles.latestValue}>
                      {value != null ? `${String(value).replace('.', ',')} cm` : '—'}
                    </Text>
                    {delta != null ? (
                      <Text style={[styles.latestDelta, { color: delta <= 0 ? '#15803d' : '#dc2626' }]}>
                        {delta > 0 ? '+' : ''}
                        {String(delta).replace('.', ',')} cm desde o início
                      </Text>
                    ) : (
                      <Text style={styles.latestHint}>sem comparação</Text>
                    )}
                  </Card>
                );
              })}
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Evolução</Text>
              <View style={styles.chips}>
                {BODY_FIELDS.map((item) => {
                  const active = field === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      onPress={() => setField(item.key)}
                      style={[styles.chip, active && { backgroundColor: `${item.color}1f`, borderColor: item.color }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`Ver evolução de ${item.label}`}
                    >
                      <Text style={[styles.chipText, active && { color: item.color, fontWeight: '700' }]}>{item.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Card padding={16} style={{ gap: 8 }}>
                {series.length === 0 ? (
                  <Text style={styles.emptyChart}>Sem registros de {selectedField.label.toLowerCase()}.</Text>
                ) : (
                  <VitalsChart
                    series={[{ label: `${selectedField.label} (cm)`, color: selectedField.color, points: series }]}
                    height={180}
                    unit="cm"
                  />
                )}
              </Card>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Histórico ({entries.length})</Text>
              <Card padding={0}>
                {entries.map((entry, index) => (
                  <View key={entry.id} style={[styles.row, index > 0 && styles.rowBorder]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.rowDate}>{formatDateOnly(entry.measuredAt)} · {formatDate(entry.measuredAt).split(' ').slice(-1)[0]}</Text>
                      <Text style={styles.rowValues} numberOfLines={2}>
                        {BODY_FIELDS.filter((item) => entry[item.key] != null)
                          .map((item) => `${item.label} ${String(entry[item.key]).replace('.', ',')} cm`)
                          .join(' · ') || 'Sem medidas'}
                      </Text>
                      {entry.notes ? <Text style={styles.rowNotes} numberOfLines={2}>{entry.notes}</Text> : null}
                    </View>
                    <TouchableOpacity
                      style={styles.iconButton}
                      hitSlop={4}
                      onPress={() => openEdit(entry)}
                      accessibilityRole="button"
                      accessibilityLabel="Editar medição"
                    >
                      <Ionicons name="create-outline" size={17} color="#0284c7" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.iconButton}
                      hitSlop={4}
                      onPress={() => handleDelete(entry.id)}
                      accessibilityRole="button"
                      accessibilityLabel="Excluir medição"
                    >
                      <Ionicons name="trash-outline" size={17} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                ))}
              </Card>
            </View>
          </>
        )}
      </ScrollView>

      <Modal visible={visible} animationType="slide" transparent onRequestClose={() => setVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingId ? 'Editar medidas' : 'Registrar medidas'}</Text>
              <TouchableOpacity onPress={() => setVisible(false)} accessibilityLabel="Fechar" hitSlop={10}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
            >
              <DateField
                label="Data"
                value={form.measuredAt}
                onChange={(ms) => setForm((current) => ({ ...current, measuredAt: ms }))}
              />
              <View style={styles.formGrid}>
                {BODY_FIELDS.map((item) => (
                  <View key={item.key} style={styles.formField}>
                    <Input
                      label={`${item.label} (cm)`}
                      value={form[item.key]}
                      onChangeText={(value) => setForm((current) => ({ ...current, [item.key]: value }))}
                      placeholder="Ex.: 82,5"
                      keyboardType="decimal-pad"
                    />
                  </View>
                ))}
              </View>
              <Input
                label="Observações (opcional)"
                value={form.notes}
                onChangeText={(value) => setForm((current) => ({ ...current, notes: value }))}
                placeholder="Ex.: em jejum, mesma fita..."
                multiline
                numberOfLines={3}
              />
              <Badge variant="default" size="small">Medidas pessoais em cm; não substituem avaliação profissional.</Badge>
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setVisible(false)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                onPress={handleSave}
                loading={createEntry.isPending || updateEntry.isPending}
              >
                Salvar
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themed({
  root: { flex: 1, backgroundColor: '#ffffff' },
  scroll: { flex: 1, backgroundColor: '#ffffff' },
  content: { padding: 20, paddingBottom: 90, gap: 16 },
  latestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  latestCard: { flexBasis: '30%', flexGrow: 1, minWidth: 104, gap: 4 },
  latestHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  latestLabel: { fontSize: 12, fontWeight: '600', color: '#6b6b6b' },
  latestValue: { fontSize: 19, fontWeight: '700', color: '#171717' },
  latestDelta: { fontSize: 11, fontWeight: '600' },
  latestHint: { fontSize: 11, color: '#6b6b6b' },
  section: { gap: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#171717' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0', borderWidth: 1.5, borderColor: 'transparent' },
  chipText: { fontSize: 12.5, fontWeight: '600', color: '#6b6b6b' },
  emptyChart: { fontSize: 13, color: '#6b6b6b', textAlign: 'center', paddingVertical: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#ececec' },
  rowDate: { fontSize: 13, fontWeight: '700', color: '#171717' },
  rowValues: { fontSize: 12.5, color: '#404040', marginTop: 2, lineHeight: 18 },
  rowNotes: { fontSize: 11.5, color: '#6b6b6b', marginTop: 2, fontStyle: 'italic' },
  iconButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f0f0f0' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalContent: { backgroundColor: '#fff', borderRadius: 22, width: '100%', maxWidth: 520, maxHeight: '92%', overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#ececec' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#171717' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 14 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  formField: { flexBasis: '46%', flexGrow: 1, minWidth: 130 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: '#ececec' },
});
