'use client';

import { useMemo, useState } from 'react';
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
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Card,
  Button,
  Input,
  Badge,
  AppAlert,
  EmptyState,
  BarChart,
  HistoryFooter,
  HistoryMonthHeader,
  useProgressiveList,
  Reveal,
} from '@/components/ui';
import { groupByMonth } from '@/utils/history';
import { formatDate, generateId } from '@/utils/format';
import {
  useActiveMedication,
  useInjections,
  useSideEffects,
  useCreateSideEffect,
  useUpdateSideEffect,
  useDeleteSideEffect,
  useResolveSideEffect,
  useCommonSideEffects,
} from '@/hooks';
import { themed, useTheme, type ThemeColors } from '@/theme';
import { category, categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';
import {
  averageEffectDuration,
  daysAfterLastDose,
  effectDurationHours,
  effectsByDaysAfterDose,
  filterEffectsByPeriod,
  formatEffectDuration,
} from '@/utils/sideEffects';
import { isInjectionSiteReaction } from '@/utils/rotation';

/** Ícones coloridos do Flaticon usados nesta tela. */
const ICONS = {
  effects: require('../../assets/flaticon/effects.png'),
  trophy: require('../../assets/flaticon/trophy.png'),
  calendar: require('../../assets/flaticon/calendar.png'),
  info: require('../../assets/flaticon/info.png'),
  diary: require('../../assets/flaticon/diary.png'),
} as const;

type FlatIconName = keyof typeof ICONS;
type Severity = 'mild' | 'moderate' | 'severe';

const SEVERITY_META: Record<Severity, { label: string; tone: CategoryTone }> = {
  mild: { label: 'Leve', tone: 'stock' },
  moderate: { label: 'Moderado', tone: 'effect' },
  severe: { label: 'Severo', tone: 'alert' },
};

const SEVERITY_BADGE: Record<Severity, 'success' | 'warning' | 'danger'> = {
  mild: 'success',
  moderate: 'warning',
  severe: 'danger',
};

function severityMeta(severity: string): { label: string; tone: CategoryTone } {
  return SEVERITY_META[severity as Severity] ?? SEVERITY_META.mild;
}

function severityBadge(severity: string): 'success' | 'warning' | 'danger' {
  return SEVERITY_BADGE[severity as Severity] ?? 'success';
}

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

function StatMini({ value, label }: { value: string | number; label: string }) {
  const { colors } = useTheme();
  return (
    <Card padding={12} style={styles.statMini}>
      <Text style={[styles.statMiniValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={[styles.statMiniLabel, { color: colors.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
    </Card>
  );
}

export default function SideEffectsScreen() {
  const { colors, isDark } = useTheme(); // assina mudanças de tema — as cores vêm de themed()
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const cardRadius = 18;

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
  const [nameError, setNameError] = useState<string | null>(null);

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
    setNameError(null);
    setEditingSE(null);
  };

  const openNewModal = () => {
    resetForm();
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    resetForm();
  };

  const handleSave = async () => {
    if (!activeMed) return;
    if (!formData.name.trim()) {
      setNameError('Informe o nome do efeito para salvar o registro.');
      AppAlert.alert('Campo obrigatório', 'Informe o nome do efeito.');
      return;
    }
    setNameError(null);
    try {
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
      closeModal();
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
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
    setNameError(null);
    setShowModal(true);
  };

  // Superfícies e cores derivadas do tema (claro/escuro).
  const itemSurface = isDark ? colors.cardAlt : colors.surface;
  const segmentedTrack = isDark ? colors.card : colors.surfaceAlt;
  const segmentedActive = isDark ? colors.primarySoft : colors.surface;
  const segmentedActiveText = isDark ? colors.primaryDark : colors.infoDark;
  const itemBorder = colors.border;

  if (!activeMed) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: colors.background }]}>
        <IconTile icon="effects" tone="effect" size={56} iconSize={38} />
        <Text style={[styles.emptyTitle, { color: colors.text }]}>Nenhum medicamento ativo</Text>
        <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>Configure seu medicamento em Ajustes</Text>
        <Button variant="primary" onPress={() => router.push('/settings')}>
          Ir para Ajustes
        </Button>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.content, { paddingHorizontal: isWide ? 24 : 16 }]}
    >
      <View style={styles.inner}>
        {/* Cabeçalho */}
        <Reveal delay={0}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[styles.pageTitle, { color: colors.text }]}>Efeitos</Text>
              <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
                Como você se sente hoje e sintomas que quer acompanhar.
              </Text>
            </View>
            <Button
              variant="primary"
              onPress={openNewModal}
              leftIcon={<Ionicons name="add" size={18} color="#ffffff" />}
              style={!isWide ? styles.headerButtonFull : undefined}
              accessibilityLabel="Registrar novo efeito"
            >
              Novo registro
            </Button>
          </View>
        </Reveal>

        {/* Nota de registro pessoal */}
        <View
          style={[
            styles.infoNote,
            { backgroundColor: colors.infoSoft, borderColor: colors.primaryBorder },
          ]}
          accessibilityRole="summary"
        >
          <Image source={ICONS.info} style={styles.infoIcon} resizeMode="contain" accessible={false} />
          <Text style={[styles.infoText, { color: colors.textBody }]}>
            <Text style={[styles.infoStrong, { color: colors.text }]}>Registro pessoal, não é diagnóstico.</Text> O
            VITRACK apenas guarda o que você anota sobre sintomas. Ele não interpreta os dados, não sugere tratamento
            e não substitui uma avaliação profissional. Se algo incomodar, procure orientação de saúde.
          </Text>
        </View>

        {/* Período + filtro de status */}
        <View style={[styles.filterBar, isWide && styles.filterBarRow]}>
          <View
            style={[styles.segmented, { backgroundColor: segmentedTrack, borderColor: colors.border }]}
            accessibilityRole="tablist"
            accessibilityLabel="Período dos registros"
          >
            {([[30, '30d'], [90, '90d'], [180, '180d'], [0, 'Tudo']] as const).map(([days, label]) => {
              const active = period === days;
              return (
                <TouchableOpacity
                  key={days}
                  style={[
                    styles.segBtn,
                    active && { backgroundColor: segmentedActive, borderColor: colors.border },
                    !active && styles.segBtnIdle,
                  ]}
                  onPress={() => setPeriod(days)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={days === 0 ? 'Todo o período' : `Últimos ${days} dias`}
                >
                  <Text
                    style={[
                      styles.segBtnText,
                      { color: active ? segmentedActiveText : colors.textMuted },
                      active && styles.segBtnTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View
            style={[styles.segmented, styles.segmentedGrow, { backgroundColor: segmentedTrack, borderColor: colors.border }]}
            accessibilityRole="tablist"
            accessibilityLabel="Filtrar registros por status"
          >
            {([
              { id: 'all', label: `Todos (${sideEffects.length})` },
              { id: 'active', label: `Ativos (${activeList.length})` },
              { id: 'resolved', label: `Resolvidos (${resolvedEffects.length})` },
            ] as const).map((item) => {
              const active = filter === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.segBtn,
                    styles.segBtnGrow,
                    active && { backgroundColor: segmentedActive, borderColor: colors.border },
                    !active && styles.segBtnIdle,
                  ]}
                  onPress={() => setFilter(item.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={item.label}
                >
                  <Text
                    style={[
                      styles.segBtnText,
                      { color: active ? segmentedActiveText : colors.textMuted },
                      active && styles.segBtnTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Resumo */}
        <View style={styles.summaryRow} accessibilityLabel="Resumo dos registros no período">
          <StatMini value={activeList.length} label="Ativos" />
          <StatMini value={resolvedEffects.length} label="Resolvidos" />
          <StatMini value={formatEffectDuration(averageDuration)} label="Duração média" />
        </View>

        {/* Quando aparecem */}
        {linkedEffects > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <IconTile icon="calendar" tone="effect" size={30} iconSize={21} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Quando aparecem</Text>
              </View>
              <Text style={[styles.sectionHint, { color: colors.textMuted }]}>Dias após a última aplicação</Text>
            </View>
            <Card padding={16} style={{ gap: 10 }}>
              <Text style={[styles.chartHint, { color: colors.textBody }]}>
                Efeitos registrados por dias após a última aplicação aplicada
              </Text>
              <BarChart
                data={timingBuckets}
                height={84}
                color={category.effect}
                accessibilityLabel="Distribuição dos efeitos por dias após a aplicação"
              />
            </Card>
          </View>
        )}

        {/* Efeitos Ativos */}
        {filter !== 'resolved' && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <IconTile icon="effects" tone="effect" size={30} iconSize={21} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Ativos</Text>
              </View>
              <Text style={[styles.sectionHint, { color: colors.textMuted }]}>Toque em resolver quando melhorar</Text>
            </View>
            {activeList.length === 0 ? (
              <Card padding={0} style={{ borderRadius: cardRadius }}>
                <EmptyState
                  icon="checkmark-circle-outline"
                  title="Nenhum efeito ativo"
                  description="Que bom! Registre um sintoma se aparecer."
                  actionLabel="Registrar efeito"
                  onAction={openNewModal}
                  tone="effect"
                />
              </Card>
            ) : (
              <Card padding={12} style={{ gap: 8, borderRadius: cardRadius }}>
                {activeList.map((se) => {
                  const meta = severityMeta(se.severity);
                  const ink = toneInk(meta.tone, isDark, colors);
                  const days = daysAfterLastDose(se.startedAt, doseTimes);
                  return (
                    <View
                      key={se.id}
                      style={[styles.record, { backgroundColor: itemSurface, borderColor: itemBorder }]}
                    >
                      <View style={styles.recordHead}>
                        <IconTile icon="effects" tone={meta.tone} size={34} iconSize={23} />
                        <View style={styles.recordInfo}>
                          <View style={styles.recordTitleRow}>
                            <Text style={[styles.seName, { color: colors.text }]}>{se.name}</Text>
                            <Badge variant={severityBadge(se.severity)} size="small">
                              {meta.label}
                            </Badge>
                          </View>
                          <Text style={[styles.seDate, { color: colors.textMuted }]}>
                            Iniciado em {formatDate(se.startedAt)} · {formatDate(se.startedAt, true)}
                          </Text>
                        </View>
                      </View>
                      {days != null ? (
                        <Text style={[styles.afterDose, { color: ink }]}>
                          {days === 0
                            ? 'No dia da última aplicação'
                            : `${days} dia${days === 1 ? '' : 's'} após a última aplicação`}
                        </Text>
                      ) : null}
                      {se.notes ? (
                        <Text style={[styles.seNotes, { color: colors.textBody }]}>{se.notes}</Text>
                      ) : null}
                      <View style={[styles.seActions, !isWide && styles.seActionsWrap]}>
                        <Button
                          variant="outline"
                          size="small"
                          onPress={() => handleResolve(se)}
                          leftIcon={<Ionicons name="checkmark-circle-outline" size={16} color={colors.successDark} />}
                          style={{ borderColor: colors.successDark }}
                          textStyle={{ color: colors.successDark }}
                          accessibilityLabel={`Resolver ${se.name}`}
                        >
                          Resolver
                        </Button>
                        <View style={styles.seIconActions}>
                          <TouchableOpacity
                            style={[styles.iconButton, { backgroundColor: itemSurface, borderColor: itemBorder }]}
                            hitSlop={4}
                            onPress={() => openEditModal(se)}
                            accessibilityRole="button"
                            accessibilityLabel={`Editar ${se.name}`}
                          >
                            <Ionicons name="create-outline" size={18} color={colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.iconButton, { backgroundColor: itemSurface, borderColor: itemBorder }]}
                            hitSlop={4}
                            onPress={() => handleDelete(se)}
                            accessibilityRole="button"
                            accessibilityLabel={`Excluir ${se.name}`}
                          >
                            <Ionicons name="trash-outline" size={18} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>
        )}

        {/* Efeitos Resolvidos */}
        {(filter === 'resolved' || resolvedEffects.length > 0) && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <IconTile icon="trophy" tone="stock" size={30} iconSize={21} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Resolvidos</Text>
              </View>
              <Text style={[styles.sectionHint, { color: colors.textMuted }]}>
                {resolvedEffects.length} no histórico
              </Text>
            </View>
            {resolvedEffects.length === 0 ? (
              <Card padding={22} style={[styles.emptyCard, { borderRadius: cardRadius }]}>
                <IconTile icon="trophy" tone="stock" size={44} iconSize={30} />
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>Nenhum efeito resolvido ainda</Text>
              </Card>
            ) : (
              <>
                {groupedResolved.map((group) => (
                  <View key={group.key} style={styles.historyGroup}>
                    <HistoryMonthHeader label={group.label} count={group.items.length} tone="stock" />
                    <Card padding={12} style={{ borderRadius: cardRadius }}>
                      <View style={{ gap: 8 }}>
                        {group.items.map((se) => {
                          const meta = severityMeta(se.severity);
                          const ink = toneInk(meta.tone, isDark, colors);
                          const days = daysAfterLastDose(se.startedAt, doseTimes);
                          const duration = effectDurationHours(se);
                          return (
                            <View
                              key={se.id}
                              style={[styles.resolvedRow, { backgroundColor: itemSurface, borderColor: itemBorder }]}
                            >
                              <View
                                style={[
                                  styles.resolvedIcon,
                                  { backgroundColor: categoryTintFor(meta.tone, isDark) },
                                ]}
                              >
                                <Ionicons name="checkmark" size={15} color={ink} />
                              </View>
                              <View style={styles.resolvedInfo}>
                                <View style={styles.resolvedTitleRow}>
                                  <Text style={[styles.resolvedName, { color: colors.text }]}>{se.name}</Text>
                                  <Badge variant={severityBadge(se.severity)} size="small">
                                    {meta.label}
                                  </Badge>
                                </View>
                                {days != null ? (
                                  <Text style={[styles.afterDose, { color: isDark ? colors.primaryDark : colors.infoDark }]}>
                                    {days === 0
                                      ? 'No dia da última aplicação'
                                      : `${days} dia${days === 1 ? '' : 's'} após a última aplicação`}
                                  </Text>
                                ) : null}
                                <Text style={[styles.resolvedMeta, { color: colors.textMuted }]}>
                                  {formatDate(se.startedAt)} → {formatDate(se.endedAt || 0)}
                                  {duration != null ? ` · ${formatEffectDuration(duration)}` : ''}
                                </Text>
                              </View>
                              <TouchableOpacity
                                style={[styles.iconButton, { backgroundColor: itemSurface, borderColor: itemBorder }]}
                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                onPress={() => handleDelete(se)}
                                accessibilityRole="button"
                                accessibilityLabel={`Excluir ${se.name}`}
                              >
                                <Ionicons name="trash-outline" size={17} color={colors.danger} />
                              </TouchableOpacity>
                            </View>
                          );
                        })}
                      </View>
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
                <IconTile icon="diary" tone="mood" size={30} iconSize={21} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Efeitos comuns</Text>
              </View>
              <Text style={[styles.sectionHint, { color: colors.textMuted }]}>Toque para registrar</Text>
            </View>
            <View style={styles.commonGrid}>
              {(commonEffects ?? []).map((effect) => (
                <TouchableOpacity
                  key={effect}
                  style={[
                    styles.commonChip,
                    { backgroundColor: itemSurface, borderColor: colors.border },
                  ]}
                  onPress={() => {
                    setEditingSE(null);
                    setNameError(null);
                    setFormData({ name: effect, severity: 'mild', notes: '' });
                    setShowModal(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Registrar ${effect}`}
                >
                  <Ionicons name="add" size={15} color={colors.primary} />
                  <Text style={[styles.commonChipText, { color: colors.textSecondary }]}>{effect}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* Modal Novo/Editar */}
        <Modal visible={showModal} animationType="slide" transparent={true}>
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeModal} accessibilityLabel="Fechar" />
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  {editingSE ? 'Editar efeito' : 'Registrar efeito'}
                </Text>
                <TouchableOpacity
                  style={[styles.modalClose, { backgroundColor: isDark ? colors.cardAlt : colors.card }]}
                  onPress={closeModal}
                  accessibilityRole="button"
                  accessibilityLabel="Fechar"
                >
                  <Ionicons name="close" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
                <Input
                  label="Nome do efeito"
                  value={formData.name}
                  onChangeText={(v) => {
                    setFormData({ ...formData, name: v });
                    if (nameError) setNameError(null);
                  }}
                  placeholder="Ex: Náusea, Dor de cabeça..."
                  autoCapitalize="words"
                  error={nameError ?? undefined}
                  maxLength={80}
                />

                <View style={{ gap: 8 }}>
                  <Text style={[styles.modalSectionTitle, { color: colors.text }]}>Intensidade</Text>
                  <View style={styles.severityOptions} accessibilityRole="radiogroup">
                    {(['mild', 'moderate', 'severe'] as const).map((sev) => {
                      const selected = formData.severity === sev;
                      const meta = SEVERITY_META[sev];
                      const ink = toneInk(meta.tone, isDark, colors);
                      return (
                        <TouchableOpacity
                          key={sev}
                          style={[
                            styles.severityOption,
                            { borderColor: colors.border, backgroundColor: itemSurface },
                            selected && {
                              borderColor: category[meta.tone],
                              backgroundColor: categoryTintFor(meta.tone, isDark),
                            },
                          ]}
                          onPress={() => setFormData({ ...formData, severity: sev })}
                          accessibilityRole="radio"
                          accessibilityState={{ selected, checked: selected }}
                          accessibilityLabel={`Intensidade ${meta.label}`}
                        >
                          <View style={[styles.severityDot, { backgroundColor: ink }]} />
                          <Text style={[styles.severityLabel, { color: selected ? ink : colors.textSecondary }]}>
                            {meta.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <Input
                  label="Observações (opcional)"
                  value={formData.notes}
                  onChangeText={(v) => setFormData({ ...formData, notes: v })}
                  placeholder="Detalhes, horário, intensidade..."
                  multiline
                  numberOfLines={3}
                  maxLength={280}
                />

                <Text style={[styles.modalHint, { color: colors.textMuted }]}>
                  Fica salvo só neste dispositivo. O VITRACK não interpreta os registros.
                </Text>
              </ScrollView>

              <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
                <Button variant="outline" onPress={closeModal} style={styles.modalFooterBtn}>
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  onPress={handleSave}
                  loading={createSE.isPending || updateSE.isPending}
                  style={styles.modalFooterBtn}
                >
                  {editingSE ? 'Salvar' : 'Adicionar'}
                </Button>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f4f5f7' },
  content: { paddingTop: 20, paddingBottom: 110, gap: 14 },
  inner: { width: '100%', maxWidth: 1240, alignSelf: 'center', gap: 14 },

  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 8 },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: '#14243b', marginTop: 6, textAlign: 'center' },
  emptyDesc: { fontSize: 14, color: '#6b7a90', textAlign: 'center', marginBottom: 12 },

  header: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  headerText: { flex: 1, minWidth: 200, gap: 4 },
  headerButtonFull: { alignSelf: 'stretch' },
  pageTitle: { fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, color: '#14243b' },
  pageSubtitle: { fontSize: 13.5, lineHeight: 20, color: '#6b7a90' },

  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 14,
  },
  infoIcon: { width: 24, height: 24, marginTop: 1 },
  infoText: { flex: 1, fontSize: 12.5, lineHeight: 19 },
  infoStrong: { fontWeight: '800' },

  filterBar: { gap: 8 },
  filterBarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  segmented: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  segmentedGrow: { alignSelf: 'stretch', flexGrow: 1, flexShrink: 1, flexBasis: 280 },
  segBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segBtnGrow: { flex: 1, paddingHorizontal: 6 },
  segBtnIdle: { borderColor: 'transparent' },
  segBtnText: { fontSize: 12.5, fontWeight: '700' },
  segBtnTextActive: { fontWeight: '800' },

  summaryRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  statMini: { flexGrow: 1, flexBasis: 96, minWidth: 96, borderRadius: 16, gap: 2 },
  statMiniValue: { fontSize: 22, lineHeight: 26, fontWeight: '800', letterSpacing: -0.4 },
  statMiniLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },

  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
  sectionTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  sectionHint: { fontSize: 12, color: '#6b7a90' },

  iconTile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },

  chartHint: { fontSize: 12, color: '#52657e', textAlign: 'center', lineHeight: 17 },
  afterDose: { fontSize: 12, fontWeight: '700', marginTop: 5, lineHeight: 16 },

  record: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  recordHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recordInfo: { flex: 1, minWidth: 0 },
  recordTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  seName: { fontSize: 15, fontWeight: '800', color: '#14243b' },
  seDate: { fontSize: 12, color: '#6b7a90', marginTop: 3, lineHeight: 16 },
  seNotes: { fontSize: 13, lineHeight: 19, marginTop: 6 },
  seActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  seActionsWrap: { justifyContent: 'space-between' },
  seIconActions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  emptyCard: { alignItems: 'center', gap: 8 },
  emptyText: { fontSize: 14.5, fontWeight: '700', color: '#344862', textAlign: 'center' },

  historyGroup: { gap: 8 },
  resolvedRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 11, borderWidth: 1, borderRadius: 12 },
  resolvedIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  resolvedInfo: { flex: 1, minWidth: 0 },
  resolvedTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  resolvedName: { fontSize: 14, fontWeight: '800', color: '#14243b' },
  resolvedMeta: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90', marginTop: 4 },

  commonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  commonChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 999,
  },
  commonChipText: { fontSize: 13, fontWeight: '600' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(10, 20, 35, 0.5)', justifyContent: 'center', padding: 16 },
  modalContent: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '88%',
    alignSelf: 'center',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  modalTitle: { flex: 1, fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  modalClose: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 18, gap: 16 },
  modalSectionTitle: { fontSize: 13.5, fontWeight: '800' },
  severityOptions: { flexDirection: 'row', gap: 8 },
  severityOption: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 6,
    borderWidth: 1.5,
    borderRadius: 12,
  },
  severityDot: { width: 9, height: 9, borderRadius: 5 },
  severityLabel: { fontSize: 13, fontWeight: '700' },
  modalHint: { fontSize: 12, lineHeight: 17 },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    flexWrap: 'wrap',
  },
  modalFooterBtn: { flexGrow: 1, flexBasis: 120 },
});
