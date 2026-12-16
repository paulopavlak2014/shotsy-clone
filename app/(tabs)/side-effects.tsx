'use client';

import { useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, AppAlert, AppIcon, EmptyState, BarChart, ToneIcon, HistoryFooter, HistoryMonthHeader, useProgressiveList } from '@/components/ui';
import { groupByMonth } from '@/utils/history';
import { formatDate, generateId } from '@/utils/format';
import { useActiveMedication, useInjections, useSideEffects, useCreateSideEffect, useUpdateSideEffect, useDeleteSideEffect, useResolveSideEffect, useCommonSideEffects } from '@/hooks';
import { themed, useTheme } from '@/theme';
import { averageEffectDuration, daysAfterLastDose, effectDurationHours, effectsByDaysAfterDose, filterEffectsByPeriod, formatEffectDuration } from '@/utils/sideEffects';
import { category, categoryInk, type CategoryTone } from '@/theme/tokens';
import { isInjectionSiteReaction } from '@/utils/rotation';

const SEVERITY_COLORS = {
  mild: { bg: '#dcfce7', text: '#166534', border: '#86efac', label: 'Leve' },
  moderate: { bg: '#fff7ed', text: '#9a3412', border: '#fdba74', label: 'Moderado' },
  severe: { bg: '#fef2f2', text: '#991b1b', border: '#fca5a5', label: 'Severo' },
};

export default function SideEffectsScreen() {
  const { colors } = useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: sideEffects = [] } = useSideEffects(activeMed?.id);
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: commonEffects } = useCommonSideEffects();
  const createSE = useCreateSideEffect();
  const updateSE = useUpdateSideEffect();
  const deleteSE = useDeleteSideEffect();
  const resolveSE = useResolveSideEffect();

  const [showModal, setShowModal] = useState(false);
  const [editingSE, setEditingSE] = useState<typeof sideEffects[0] | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'resolved'>('all');

  const [period, setPeriod] = useState<30 | 90 | 180 | 0>(0);
  const [formData, setFormData] = useState({
    name: '',
    severity: 'mild' as 'mild' | 'moderate' | 'severe',
    notes: '',
  });

  const doseTimes = useMemo(
    () =>
      injections
        .filter((injection) => injection.status === 'administered')
        .map((injection) => injection.administeredAt ?? injection.scheduledAt),
    [injections]
  );
  const periodEffects = useMemo(
    () => filterEffectsByPeriod(sideEffects, period === 0 ? null : period),
    [sideEffects, period]
  );
  const activeList = periodEffects
    .filter((se) => !se.endedAt)
    .sort((a, b) => b.startedAt - a.startedAt);
  const resolvedEffects = periodEffects
    .filter((se) => se.endedAt)
    .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
  const resolvedPage = useProgressiveList(resolvedEffects, { pageSize: 8, resetKey: period });
  const groupedResolved = useMemo(
    () => groupByMonth(resolvedPage.visibleItems, (se) => se.endedAt ?? se.startedAt),
    [resolvedPage.visibleItems]
  );
  const timingBuckets = effectsByDaysAfterDose(periodEffects, doseTimes);
  const linkedEffects = timingBuckets.reduce((total, bucket) => total + bucket.value, 0);

  const averageDuration = averageEffectDuration(resolvedEffects);

  const resetForm = () => {
    setFormData({ name: '', severity: 'mild', notes: '' });
    setEditingSE(null);
  };

  const handleSave = async () => {
    if (!activeMed) return;
    if (!formData.name.trim()) {
      AppAlert.alert('Campo obrigatório', 'Informe o nome do efeito.');
      return;
    }
    if (editingSE) {
      await updateSE.mutateAsync({ id: editingSE.id, data: formData });
    } else {
      const reaction = isInjectionSiteReaction(formData.name);
      const lastApplied = reaction
        ? [...injections]
            .filter((injection) => injection.status === 'administered')
            .sort((a, b) => (b.administeredAt ?? b.scheduledAt) - (a.administeredAt ?? a.scheduledAt))[0] ?? null
        : null;
      await createSE.mutateAsync({
        id: generateId(),
        userMedicationId: activeMed.id,
        injectionId: lastApplied?.id ?? null,
        name: formData.name.trim(),
        severity: formData.severity,
        startedAt: Date.now(),
        endedAt: null,
        notes: formData.notes || null,
      });
    }
    setShowModal(false);
    resetForm();
  };

  const handleResolve = (se: typeof sideEffects[0]) => {
    AppAlert.alert('Resolver efeito', `Marcar "${se.name}" como resolvido?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Resolver', onPress: () => resolveSE.mutate(se.id), style: 'destructive' },
    ]);
  };

  const handleDelete = (se: typeof sideEffects[0]) => {
    AppAlert.alert('Excluir', `Excluir "${se.name}" permanentemente?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', onPress: () => deleteSE.mutate(se.id), style: 'destructive' },
    ]);
  };

  const openEditModal = (se: typeof sideEffects[0]) => {
    setEditingSE(se);
    setFormData({ name: se.name, severity: se.severity, notes: se.notes || '' });
    setShowModal(true);
  };

  if (!activeMed) {
    return (
      <View style={styles.emptyContainer}>
        <AppIcon name="alert-circle" size={44} />
        <Text style={styles.emptyTitle}>Nenhum medicamento ativo</Text>
        <Text style={styles.emptyDesc}>Configure seu medicamento em Ajustes</Text>
        <Button variant="primary" onPress={() => router.push('/settings')}>
          Ir para Ajustes
        </Button>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.pageTitle}>Efeitos Colaterais</Text>
          <Text style={styles.pageSubtitle}>Registre e acompanhe sintomas</Text>
        </View>
        <Button variant="primary" size="small" onPress={() => setShowModal(true)}>
          <Ionicons name="add-outline" size={18} color="#fff" />
          <Text> Novo</Text>
        </Button>
      </View>

      <View style={styles.periodRow}>
        {([[30, '30d'], [90, '90d'], [180, '180d'], [0, 'Tudo']] as const).map(([days, label]) => {
          const active = period === days;
          return (
            <TouchableOpacity
              key={days}
              style={[styles.periodChip, active && styles.periodChipActive]}
              onPress={() => setPeriod(days)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={days === 0 ? 'Todo o período' : `Últimos ${days} dias`}
            >
              <Text style={[styles.periodChipText, active && styles.periodChipTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Resumo */}
      <View style={styles.summaryRow}>
        <Card style={styles.summaryCard} tone="effect">
          <View style={[styles.summaryIcon, { backgroundColor: categoryInk.effect }]}>
            <AppIcon name="alert-circle" size={17} color="#ffffff" />
          </View>
          <View>
            <Text style={[styles.summaryValue, { color: colors.text }]}>{activeList.length}</Text>
            <Text style={[styles.summaryLabel, { color: categoryInk.effect }]}>Ativos</Text>
          </View>
        </Card>
        <Card style={styles.summaryCard} tone="stock">
          <View style={[styles.summaryIcon, { backgroundColor: categoryInk.stock }]}>
            <AppIcon name="checkmark-circle" size={17} color="#ffffff" />
          </View>
          <View>
            <Text style={[styles.summaryValue, { color: colors.text }]}>{resolvedEffects.length}</Text>
            <Text style={[styles.summaryLabel, { color: categoryInk.stock }]}>Resolvidos</Text>
          </View>
        </Card>
        <Card style={styles.summaryCard} tone="dose">
          <View style={[styles.summaryIcon, { backgroundColor: categoryInk.dose }]}>
            <AppIcon name="time" size={17} color="#ffffff" />
          </View>
          <View>
            <Text style={[styles.summaryValue, { color: colors.text }]}>
              {formatEffectDuration(averageDuration)}</Text>
            <Text style={[styles.summaryLabel, { color: categoryInk.dose }]}>Duração média</Text>
          </View>
        </Card>
      </View>

      {linkedEffects > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionTitleRow}>
            <ToneIcon name="calendar" tone="effect" />
            <Text style={styles.sectionTitle}>Quando aparecem</Text>
          </View>
          <Card style={styles.chartCard} tone="effect">
            <Text style={[styles.chartHint, { color: colors.textBody }]}>Efeitos registrados por dias após a última injeção aplicada</Text>
            <BarChart data={timingBuckets} height={84} color={category.effect} accessibilityLabel="Distribuição dos efeitos por dias após a injeção" />
          </Card>
        </View>
      )}

      {/* Filtros rápidos */}
      <View style={styles.filterRow}>
        {([
          { id: 'all', label: `Todos (${sideEffects.length})` },
          { id: 'active', label: `Ativos (${activeList.length})` },
          { id: 'resolved', label: `Resolvidos (${resolvedEffects.length})` },
        ] as const).map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[styles.filterChip, filter === item.id && styles.filterChipActive]}
            onPress={() => setFilter(item.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === item.id }}
          >
            <Text style={[styles.filterChipText, filter === item.id && styles.filterChipTextActive]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Efeitos Ativos */}
      {filter !== 'resolved' && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <ToneIcon name="alert-circle" tone="effect" />
              <Text style={styles.sectionTitle}>Ativos</Text>
            </View>
            <Text style={styles.sectionHint}>Toque em resolver quando melhorar</Text>
          </View>
          {activeList.length === 0 ? (
            <EmptyState
              icon="checkmark-circle-outline"
              title="Nenhum efeito ativo"
              description="Que bom! Registre um sintoma se aparecer."
              actionLabel="Registrar efeito"
              onAction={() => setShowModal(true)}
              tone="effect"
            />
          ) : (
            <View style={styles.list}>
              {activeList.map(se => {
                const severity = SEVERITY_COLORS[se.severity];
                const seTone: CategoryTone =
                  se.severity === 'severe' ? 'alert' : se.severity === 'moderate' ? 'effect' : 'stock';
                return (
                  <Card
                    key={se.id}
                    tone={seTone}
                    style={[styles.seCard, { borderLeftWidth: 4, borderLeftColor: severity.border }]}
                  >
                    <View style={styles.seHeader}>
                      <ToneIcon
                        name={se.severity === 'severe' ? 'warning' : se.severity === 'moderate' ? 'alert-circle' : 'information-circle'}
                        tone={seTone}
                        boxSize={34}
                      />
                      <View style={styles.seInfo}>
                        <View style={styles.seTitleRow}>
                          <Text style={[styles.seName, { color: colors.text }]}>{se.name}</Text>
                          <Badge
                            variant={se.severity === 'severe' ? 'danger' : se.severity === 'moderate' ? 'warning' : 'success'}
                            size="small"
                          >
                            {severity.label}
                          </Badge>
                        </View>
                        <Text style={[styles.seDate, { color: colors.textBody }]}>
                          Iniciado em {formatDate(se.startedAt)} · {formatDate(se.startedAt, true)}
                        </Text>
                      </View>
                    </View>
                    {(() => {
                      const days = daysAfterLastDose(se.startedAt, doseTimes);
                      return days != null ? (
                        <Text style={styles.afterDose}>
                          {days === 0 ? 'No dia da última injeção' : `${days} dia${days === 1 ? '' : 's'} após a última injeção`}
                        </Text>
                      ) : null;
                    })()}
                    {se.notes ? <Text style={styles.seNotes}>{se.notes}</Text> : null}
                    <View style={styles.seActions}>
                      <Button variant="outline" size="small" onPress={() => handleResolve(se)}>
                        <Ionicons name="checkmark-circle-outline" size={15} color="#16a34a" />
                        <Text> Resolver</Text>
                      </Button>
                      <TouchableOpacity
                        style={styles.iconButton}
                        hitSlop={4}
                        onPress={() => openEditModal(se)}
                        accessibilityRole="button"
                        accessibilityLabel={`Editar ${se.name}`}
                      >
                        <Ionicons name="create-outline" size={17} color="#3b82f6" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.iconButton}
                        hitSlop={4}
                        onPress={() => handleDelete(se)}
                        accessibilityRole="button"
                        accessibilityLabel={`Excluir ${se.name}`}
                      >
                        <Ionicons name="trash-outline" size={17} color="#ef4444" />
                      </TouchableOpacity>
                    </View>
                  </Card>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* Efeitos Resolvidos */}
      {(filter === 'resolved' || resolvedEffects.length > 0) && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <ToneIcon name="checkmark-circle" tone="stock" />
              <Text style={styles.sectionTitle}>Resolvidos</Text>
            </View>
            <Text style={styles.sectionHint}>{resolvedEffects.length} no histórico</Text>
          </View>
          {resolvedEffects.length === 0 ? (
            <Card style={styles.emptyCard} tone="stock">
              <View style={styles.emptyIconBox}>
                <AppIcon name="time" size={26} color="#71717a" />
              </View>
              <Text style={styles.emptyText}>Nenhum efeito resolvido ainda</Text>
            </Card>
          ) : (
            <>
              {groupedResolved.map((group) => (
                <View key={group.key} style={styles.historyGroup}>
                  <HistoryMonthHeader label={group.label} count={group.items.length} tone="stock" />
                  <Card style={styles.resolvedCard} tone="stock">
                    {group.items.map((se, index) => (
                      <View
                        key={se.id}
                        style={[styles.resolvedRow, index > 0 && styles.resolvedRowBorder]}
                      >
                        <View style={[styles.resolvedIcon, { backgroundColor: SEVERITY_COLORS[se.severity].bg }]}>
                          <Ionicons name="checkmark" size={14} color={SEVERITY_COLORS[se.severity].text} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.resolvedName}>{se.name}</Text>
                          {(() => {
                            const days = daysAfterLastDose(se.startedAt, doseTimes);
                            return days != null ? (
                              <Text style={styles.afterDose}>
                                {days === 0 ? 'No dia da última injeção' : `${days} dia${days === 1 ? '' : 's'} após a última injeção`}
                              </Text>
                            ) : null;
                          })()}
                          <Text style={styles.resolvedMeta}>
                            {formatDate(se.startedAt)} → {formatDate(se.endedAt || 0)}
                            {effectDurationHours(se) != null ? ` · ${formatEffectDuration(effectDurationHours(se))}` : ''}
                          </Text>
                        </View>
                        <Badge
                          variant={se.severity === 'severe' ? 'danger' : se.severity === 'moderate' ? 'warning' : 'success'}
                          size="small"
                        >
                          {SEVERITY_COLORS[se.severity].label}
                        </Badge>
                        <TouchableOpacity
                          onPress={() => handleDelete(se)}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          accessibilityRole="button"
                          accessibilityLabel={`Excluir ${se.name}`}
                        >
                          <Ionicons name="trash-outline" size={16} color="#ef4444" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </Card>
                </View>
              ))}
              <HistoryFooter
                shown={resolvedPage.shownCount}
                total={resolvedPage.total}
                onShowMore={resolvedPage.showMore}
                onCollapse={resolvedPage.collapse}
                pageSize={8}
              />
            </>
          )}
        </View>
      )}

      {/* Efeitos Comuns Sugeridos */}
      {(commonEffects?.length ?? 0) > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <ToneIcon name="add-circle" tone="goal" />
              <Text style={styles.sectionTitle}>Efeitos comuns</Text>
            </View>
            <Text style={styles.sectionHint}>Toque para registrar</Text>
          </View>
          <View style={styles.commonGrid}>
            {(commonEffects ?? []).map(effect => (
              <TouchableOpacity
                key={effect}
                style={styles.commonChip}
                onPress={() => {
                  setFormData({ name: effect, severity: 'mild', notes: '' });
                  setShowModal(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Registrar ${effect}`}
              >
                <Ionicons name="add" size={14} color="#16a34a" />
                <Text style={styles.commonChipText}>{effect}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* Modal Novo/Editar */}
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
              <Text style={styles.modalTitle}>{editingSE ? 'Editar Efeito' : 'Novo Efeito Colateral'}</Text>
              <TouchableOpacity onPress={() => { setShowModal(false); resetForm(); }} accessibilityLabel="Fechar">
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <Input
                label="Nome do efeito"
                value={formData.name}
                onChangeText={v => setFormData({ ...formData, name: v })}
                placeholder="Ex: Náusea, Dor de cabeça..."
                autoCapitalize="words"
              />

              <Text style={styles.modalSectionTitle}>Severidade</Text>
              <View style={styles.severityOptions}>
                {(['mild', 'moderate', 'severe'] as const).map(sev => {
                  const selected = formData.severity === sev;
                  const colors = SEVERITY_COLORS[sev];
                  return (
                    <TouchableOpacity
                      key={sev}
                      style={[
                        styles.severityOption,
                        selected && { borderColor: colors.border, backgroundColor: colors.bg },
                      ]}
                      onPress={() => setFormData({ ...formData, severity: sev })}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <View style={[styles.severityDot, { backgroundColor: colors.text }]} />
                      <Text style={[styles.severityLabel, selected && { color: colors.text }]}>
                        {colors.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Input
                label="Observações (opcional)"
                value={formData.notes}
                onChangeText={v => setFormData({ ...formData, notes: v })}
                placeholder="Detalhes, horário, intensidade..."
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => { setShowModal(false); resetForm(); }}>
                Cancelar
              </Button>
              <Button variant="primary" onPress={handleSave} loading={createSE.isPending || updateSE.isPending}>
                {editingSE ? 'Salvar' : 'Adicionar'}
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 96, gap: 16 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#f2f5f9' },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center', marginBottom: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  pageTitle: { fontSize: 26, fontWeight: '700', color: '#18181b', letterSpacing: -0.3 },
  pageSubtitle: { fontSize: 13.5, color: '#71717a', marginTop: 2 },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  periodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  periodChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  periodChipActive: { backgroundColor: '#e0f2fe' },
  periodChipText: { fontSize: 12.5, fontWeight: '600', color: '#737373' },
  periodChipTextActive: { color: '#0369a1', fontWeight: '700' },
  chartCard: { padding: 16, gap: 10 },
  chartHint: { fontSize: 12, color: '#737373', textAlign: 'center' },
  afterDose: { fontSize: 12, fontWeight: '600', color: '#0369a1', marginTop: 4 },
  summaryCard: { flexBasis: '30%', flexGrow: 1, minWidth: 130, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#ffedd5', alignItems: 'center', justifyContent: 'center' },
  summaryValue: { fontSize: 18, fontWeight: '800', color: '#18181b' },
  summaryLabel: { fontSize: 10.5, fontWeight: '600', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.4 },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: '#18181b' },
  sectionHint: { fontSize: 11.5, color: '#71717a' },
  filterRow: { flexDirection: 'row', gap: 6, backgroundColor: '#eef2f7', padding: 4, borderRadius: 12 },
  filterChip: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  filterChipActive: { backgroundColor: '#fff' },
  filterChipText: { fontSize: 12.5, fontWeight: '600', color: '#71717a' },
  filterChipTextActive: { color: '#166534' },
  emptyCard: { padding: 22, alignItems: 'center', gap: 4 },
  emptyIconBox: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#f0fdf4', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyText: { fontSize: 15, fontWeight: '600', color: '#3f3f46' },
  list: { gap: 8 },
  seCard: { padding: 14 },
  seHeader: { marginBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
  seInfo: { flex: 1 },
  seTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  seName: { fontSize: 15.5, fontWeight: '700', color: '#18181b' },
  seDate: { fontSize: 11.5, color: '#71717a', marginTop: 3 },
  seNotes: { fontSize: 12.5, color: '#52525b', lineHeight: 18, marginBottom: 10, fontStyle: 'italic' },
  seActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: '#e4e9f0', alignItems: 'center', justifyContent: 'center' },
  historyGroup: { gap: 8 },
  resolvedCard: { padding: 0, paddingHorizontal: 14, paddingVertical: 4 },
  resolvedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  resolvedRowBorder: { borderTopWidth: 1, borderTopColor: '#eef2f7' },
  resolvedIcon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  resolvedName: { fontSize: 13.5, fontWeight: '600', color: '#3f3f46' },
  resolvedMeta: { fontSize: 10.5, color: '#71717a', marginTop: 2 },
  commonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  commonChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e4e9f0',
    borderRadius: 999,
  },
  commonChipText: { fontSize: 12.5, color: '#3f3f46' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20, alignSelf: 'stretch' },
  modalContent: { backgroundColor: '#fff', borderRadius: 20, width: '100%', maxHeight: '85%', maxWidth: 520, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 16 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  severityOptions: { flexDirection: 'row', gap: 10 },
  severityOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: '#e4e9f0',
    borderRadius: 12,
  },
  severityDot: { width: 10, height: 10, borderRadius: 5 },
  severityLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: '#e4e9f0' },
});
