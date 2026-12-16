'use client';

import { useState, useMemo, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, AppAlert, DateField, TimeField, AppIcon, ToneIcon, HistoryFooter, HistoryMonthHeader, useProgressiveList } from '@/components/ui';
import { groupByMonth } from '@/utils/history';
import { formatDose, maskDateInput, parseDateInput, parseJson } from '@/utils/format';
import { ALL_FRONT_SITE_IDS, recommendedSiteId, resolveRotationCycle } from '@/utils/rotation';
import { dateKey, monthLabel, monthMatrix } from '@/utils/dailyLog';
import { isAppliedLate, normalizeToleranceDays } from '@/utils/adherence';
import { inventoryWarnings } from '@/utils/inventory';
import { useActiveMedication, useInjections, useUpcomingInjections, useInjectionStats, useAdministerInjection, useGenerateInjectionSchedule, useInventory, useUpdateInjection, useDeleteInjection, useSettings } from '@/hooks';
import { themed, useTheme } from '@/theme';
import { categoryInk } from '@/theme/tokens';

const INJECTION_SITES = [
  { id: 'abdomen_left', label: 'Abdômen Esquerdo' },
  { id: 'abdomen_right', label: 'Abdômen Direito' },
  { id: 'thigh_left', label: 'Coxa Esquerda' },
  { id: 'thigh_right', label: 'Coxa Direita' },
  { id: 'arm_left', label: 'Braço Esquerdo' },
  { id: 'arm_right', label: 'Braço Direito' },
];

const STATUS_LABELS = {
  pending: { label: 'Pendente', color: '#f97316' },
  administered: { label: 'Realizada', color: '#16a34a' },
  skipped: { label: 'Pulada', color: '#6b7280' },
  missed: { label: 'Perdida', color: '#ef4444' },
};

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function dayTitle(key: string): string {
  const date = new Date(`${key}T12:00:00`);
  if (Number.isNaN(date.getTime())) return key;
  return capitalize(date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', weekday: 'long' }));
}

export default function InjectionsScreen() {
  const { colors } = useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: upcoming = [] } = useUpcomingInjections(activeMed?.id, 10);
  const { data: stats } = useInjectionStats(activeMed?.id);
  const { data: inventory = [] } = useInventory(activeMed?.id);
  const administerInjection = useAdministerInjection();
  const generateSchedule = useGenerateInjectionSchedule();

  const [showModal, setShowModal] = useState(false);
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const { data: settings } = useSettings();
  const toleranceDays = normalizeToleranceDays(settings?.adherenceToleranceDays);
  const deleteInjection = useDeleteInjection();
  const [editingInjection, setEditingInjection] = useState<typeof injections[0] | null>(null);
  const [formData, setFormData] = useState({
    dose: '',
    site: '',
    notes: '',
    scheduledAt: Date.now(),
  });
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleData, setScheduleData] = useState({
    startDate: Date.now(),
    endDate: '',
    frequency: 'weekly',
    injectionDay: 0,
    injectionTime: '09:00',
    intervalDays: null as number | null,
  });

  const openScheduleModal = () => {
    setScheduleData({
      startDate: Date.now(),
      endDate: '',
      frequency: activeMed?.frequency === 'daily' ? 'daily' : 'weekly',
      injectionDay: activeMed?.injectionDay ?? 0,
      injectionTime: activeMed?.injectionTime ?? '09:00',
      intervalDays: activeMed?.intervalDays ?? null,
    });
    setShowScheduleModal(true);
  };

  const pastInjections = injections.filter(i => i.status !== 'pending').sort((a, b) => (b.administeredAt ?? 0) - (a.administeredAt ?? 0));
  const pastHistoryPage = useProgressiveList(pastInjections, { pageSize: 8 });
  const groupedPastHistory = useMemo(
    () => groupByMonth(pastHistoryPage.visibleItems, (item) => item.administeredAt || item.scheduledAt),
    [pastHistoryPage.visibleItems]
  );

  const handleAdminister = async (inj: typeof injections[0]) => {
    if (!formData.dose) {
      AppAlert.alert('Erro', 'Informe a dose');
      return;
    }
    const dose = parseFloat(String(formData.dose).replace(',', '.'));
    if (!Number.isFinite(dose) || dose <= 0) {
      AppAlert.alert('Dose inválida', 'Digite um número, por exemplo 2,5.');
      return;
    }
    // A dose editada precisa ser salva: antes o modal pedia a dose e o valor
    // digitado era descartado, ficando a dose programada no histórico.
    await administerInjection.mutateAsync({
      id: inj.id,
      administeredAt: Date.now(),
      site: formData.site || undefined,
      notes: formData.notes || undefined,
      dose,
      doseUnit: activeMed?.doseUnit,
    });
    setShowModal(false);
    resetForm();
  };

  const handleSaveSchedule = async () => {
    if (!activeMed) return;
    const endMs = scheduleData.endDate ? parseDateInput(scheduleData.endDate) : null;
    if (scheduleData.endDate && endMs == null) {
      AppAlert.alert('Data inválida', 'Use o formato dd/mm/aaaa, por exemplo 31/12/2026.');
      return;
    }
    if (endMs != null && endMs < scheduleData.startDate) {
      AppAlert.alert('Data inválida', 'A data de fim precisa ser depois do início.');
      return;
    }
    const result = await generateSchedule.mutateAsync({
      userMedicationId: activeMed.id,
      startDate: scheduleData.startDate,
      endDate: endMs ?? undefined,
      frequency: scheduleData.frequency,
      injectionDay: scheduleData.frequency === 'weekly' ? scheduleData.injectionDay : undefined,
      injectionTime: scheduleData.injectionTime,
      dose: activeMed.currentDose,
      doseUnit: activeMed.doseUnit,
      // Sem o plano de titulação a agenda nasceria toda na dose atual.
      titrationSteps: parseJson(activeMed.titrationSchedule, []),
      intervalDays: scheduleData.intervalDays ?? activeMed.intervalDays,
      holdDose: !!activeMed.holdDose,
    });
    setShowScheduleModal(false);
    AppAlert.alert(
      'Tudo certo',
      `${result.created} dose(s) agendada(s).` +
        (result.replaced ? ` ${result.replaced} pendente(s) anterior(es) substituída(s).` : '')
    );
  };

  const resetForm = () => {
    setFormData({ dose: '', site: '', notes: '', scheduledAt: Date.now() });
    setEditingInjection(null);
  };

  // Calendário de agendadas
  const updateInjection = useUpdateInjection();
  const pendingInjections = useMemo(
    () => injections.filter((i) => i.status === 'pending').sort((a, b) => a.scheduledAt - b.scheduledAt),
    [injections]
  );
  const todayKey = dateKey(Date.now());
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string>(todayKey);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDose, setEditingDose] = useState('');
  const [initialized, setInitialized] = useState(false);

  const pendingByDay = useMemo(() => {
    const map = new Map<string, typeof pendingInjections>();
    for (const injection of pendingInjections) {
      const key = dateKey(injection.scheduledAt);
      const list = map.get(key) ?? [];
      list.push(injection);
      map.set(key, list);
    }
    return map;
  }, [pendingInjections]);

  const dayInjections = pendingByDay.get(selectedDay) ?? [];

  const monthCount = useMemo(() => {
    const prefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;
    return pendingInjections.filter((i) => dateKey(i.scheduledAt).startsWith(prefix)).length;
  }, [pendingInjections, cursor]);

  // Na primeira carga, abre o mês/dia da próxima injeção agendada.
  useEffect(() => {
    if (initialized || pendingInjections.length === 0) return;
    const next = pendingInjections.find((i) => i.scheduledAt >= Date.now()) ?? pendingInjections[0];
    setSelectedDay(dateKey(next.scheduledAt));
    setCursor({ year: new Date(next.scheduledAt).getFullYear(), month: new Date(next.scheduledAt).getMonth() });
    setInitialized(true);
  }, [pendingInjections, initialized]);

  const changeMonth = (delta: number) => {
    const date = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: date.getFullYear(), month: date.getMonth() });
  };

  const startEditing = (injection: typeof pendingInjections[number]) => {
    setEditingId(injection.id);
    setEditingDose(String(injection.dose).replace('.', ','));
  };

  const saveDose = async (injection: typeof pendingInjections[number]) => {
    const value = parseFloat(editingDose.replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) {
      AppAlert.alert('Dose inválida', 'Digite um número, por exemplo 2,5.');
      return;
    }
    try {
      await updateInjection.mutateAsync({ id: injection.id, data: { dose: value } });
      setEditingId(null);
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const rotationAllowed = (() => {
    const fromCatalog = parseJson<string[]>(activeMed?.injectionSites ?? null, []);
    const source = Array.isArray(fromCatalog) && fromCatalog.length > 0 ? fromCatalog : [...ALL_FRONT_SITE_IDS];
    return source.filter((id) => (ALL_FRONT_SITE_IDS as readonly string[]).includes(id));
  })();
  const rotationCycle = resolveRotationCycle(
    rotationAllowed,
    Array.isArray(settings?.rotationCycle) ? (settings.rotationCycle as string[]) : null
  );
  const recommendedRotationSite = recommendedSiteId(
    rotationCycle,
    rotationCycle.map((id) => {
      const used = injections.filter((i) => i.status === 'administered' && i.site === id);
      const lastUsed = used.reduce((max, i) => Math.max(max, i.administeredAt ?? 0), 0);
      return { id, count: used.length, lastUsed };
    })
  );

  const openAdministerModal = (inj: typeof injections[0]) => {
    setEditingInjection(inj);
    setFormData({
      dose: String(activeMed?.currentDose || ''),
      site: recommendedRotationSite ?? '',
      notes: '',
      scheduledAt: inj.scheduledAt,
    });
    setShowModal(true);
  };

  if (!activeMed) {
    return (
      <View style={styles.emptyContainer}>
        <AppIcon name="medkit" size={44} />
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
          <Text style={styles.pageTitle}>Injeções</Text>
          <Text style={styles.pageSubtitle}>{activeMed.name} • {formatDose(activeMed.currentDose, activeMed.doseUnit)}</Text>
        </View>
        <Button variant="outline" size="small" onPress={openScheduleModal}>
          <Ionicons name="calendar-outline" size={18} color="#0284c7" />
          <Text>Agendar</Text>
        </Button>
      </View>

      <Text style={styles.medicalNote}>
        Registro pessoal. Não substitui orientação médica.
      </Text>

      {/* Resumo rápido */}
      <View style={styles.summaryRow}>
        <Card style={styles.summaryCard} tone="dose">
          <View style={styles.summaryTop}>
            <ToneIcon name="calendar" tone="dose" size={13} boxSize={24} />
            <Text style={[styles.summaryValue, { color: categoryInk.dose }]}>{upcoming.length}</Text>
          </View>
          <Text style={[styles.summaryLabel, { color: colors.textBody }]}>Próximas</Text>
        </Card>
        <Card style={styles.summaryCard} tone="stock">
          <View style={styles.summaryTop}>
            <ToneIcon name="checkmark-circle" tone="stock" size={13} boxSize={24} />
            <Text style={[styles.summaryValue, { color: categoryInk.stock }]}>{stats?.administered ?? 0}</Text>
          </View>
          <Text style={[styles.summaryLabel, { color: colors.textBody }]}>Realizadas</Text>
        </Card>
        <Card style={styles.summaryCard} tone="goal">
          <View style={styles.summaryTop}>
            <ToneIcon name="pie-chart" tone="goal" size={13} boxSize={24} />
            <Text style={[styles.summaryValue, { color: categoryInk.goal }]}>
              {stats ? `${stats.adherence}%` : '—'}
            </Text>
          </View>
          <Text style={[styles.summaryLabel, { color: colors.textBody }]}>Aderência</Text>
        </Card>
      </View>

      {/* Aviso de estoque */}
      {activeMed?.phase !== 'off' && inventoryWarnings(inventory).length > 0 && (
        <Card style={styles.stockWarning} tone="effect">
          <Text style={styles.stockWarningTitle}>Estoque</Text>
          {inventoryWarnings(inventory).map((warning, index) => (
            <Text key={`${warning.itemId}-${warning.kind}-${index}`} style={styles.stockWarningText}>
              • {warning.message}
            </Text>
          ))}
          <Button variant="ghost" size="small" onPress={() => router.push('/inventory')}>
            Ver estoque
          </Button>
        </Card>
      )}

      {/* Próximas Injeções — Calendário */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.rowTitle}>
            <ToneIcon name="calendar" tone="calendar" />
            <Text style={styles.sectionTitle}>Próximas ({pendingInjections.length})</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/dose-planner')} accessibilityRole="button">
            <Text style={styles.linkText}>Planejar</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.viewToggle}>
          {([
            ['calendar', 'Calendário', 'calendar-outline'],
            ['list', 'Lista', 'list-outline'],
          ] as const).map(([mode, label, icon]) => {
            const active = viewMode === mode;
            return (
              <TouchableOpacity
                key={mode}
                style={[styles.viewToggleBtn, active && styles.viewToggleBtnActive]}
                onPress={() => setViewMode(mode)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Ver próximas em ${label.toLowerCase()}`}
              >
                <Ionicons name={icon} size={16} color={active ? '#0369a1' : '#737373'} />
                <Text style={[styles.viewToggleText, active && styles.viewToggleTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {pendingInjections.length === 0 ? (
          <Card style={styles.emptyCard} tone="calendar">
            <AppIcon name="calendar" size={28} color="#a1a1aa" />
            <Text style={styles.emptyText}>Nenhuma injeção agendada</Text>
            <Text style={styles.emptyDesc}>{'Use "Agendar" ou a aba Planejar.'}</Text>
            <Button variant="outline" size="small" onPress={openScheduleModal}>
              Criar agendamento
            </Button>
          </Card>
        ) : (
          <>
            {viewMode === 'calendar' ? (
              <>
              <Card style={styles.calendarCard} tone="calendar">
              <View style={styles.calendarHeader}>
                <TouchableOpacity
                  onPress={() => changeMonth(-1)}
                  style={styles.calendarArrow}
                  accessibilityRole="button"
                  accessibilityLabel="Mês anterior"
                >
                  <Ionicons name="chevron-back" size={18} color="#3f3f46" />
                </TouchableOpacity>
                <View style={styles.calendarTitleWrap}>
                  <Text style={styles.calendarTitle}>{capitalize(monthLabel(cursor.year, cursor.month))}</Text>
                  <Text style={styles.calendarSub}>
                    {monthCount === 0 ? 'Sem doses' : `${monthCount} dose${monthCount > 1 ? 's' : ''} no mês`}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => changeMonth(1)}
                  style={styles.calendarArrow}
                  accessibilityRole="button"
                  accessibilityLabel="Próximo mês"
                >
                  <Ionicons name="chevron-forward" size={18} color="#3f3f46" />
                </TouchableOpacity>
              </View>

              <View style={styles.weekRow}>
                {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((day, index) => (
                  <Text key={`${day}-${index}`} style={styles.weekday}>{day}</Text>
                ))}
              </View>

              {monthMatrix(cursor.year, cursor.month).map((week, weekIndex) => (
                <View key={`week-${weekIndex}`} style={styles.weekRow}>
                  {week.map((key, dayIndex) => {
                    if (!key) {
                      return <View key={`empty-${weekIndex}-${dayIndex}`} style={styles.dayCell} />;
                    }
                    const hasDoses = pendingByDay.has(key);
                    const isSelected = key === selectedDay;
                    const isToday = key === todayKey;
                    return (
                      <TouchableOpacity
                        key={key}
                        style={[
                          styles.dayCell,
                          hasDoses && styles.dayCellHas,
                          isToday && !isSelected && styles.dayCellToday,
                          isSelected && styles.dayCellSelected,
                        ]}
                        onPress={() => setSelectedDay(key)}
                        hitSlop={5}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${key}${hasDoses ? ', com injeção agendada' : ''}`}
                      >
                        <Text style={[styles.dayText, isSelected && styles.dayTextSelected]}>{Number(key.slice(8))}</Text>
                        {hasDoses && <View style={[styles.dayDot, isSelected && styles.dayDotSelected]} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </Card>

            <Card style={styles.dayCard} tone="dose">
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{dayTitle(selectedDay)}</Text>
                  <Text style={styles.cardHint}>
                    {dayInjections.length === 0
                      ? 'Nenhuma injeção neste dia'
                      : `${dayInjections.length} injeção${dayInjections.length > 1 ? 'ões' : ''}`}
                  </Text>
                </View>
              </View>

              {dayInjections.length === 0 ? (
                <Text style={styles.previewEmpty}>Escolha outro dia no calendário.</Text>
              ) : (
                <View style={styles.dayList}>
                  {dayInjections.map((inj) => {
                    const time = new Date(inj.scheduledAt).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    const isOverdue = inj.scheduledAt < Date.now();
                    if (editingId === inj.id) {
                      return (
                        <View key={inj.id} style={styles.dayEditRow}>
                          <Text style={styles.dayTime}>{time}</Text>
                          <Input value={editingDose} onChangeText={setEditingDose} keyboardType="decimal-pad" style={{ flex: 1 }} />
                          <Button variant="primary" size="small" onPress={() => saveDose(inj)} loading={updateInjection.isPending}>
                            Salvar
                          </Button>
                          <TouchableOpacity
                            style={styles.iconButton}
                            hitSlop={4}
                            onPress={() => setEditingId(null)}
                            accessibilityRole="button"
                            accessibilityLabel="Cancelar edição"
                          >
                            <Ionicons name="close" size={16} color="#71717a" />
                          </TouchableOpacity>
                        </View>
                      );
                    }
                    return (
                      <View key={inj.id} style={styles.dayItem}>
                        <Text style={styles.dayTime}>{time}</Text>
                        <Text style={styles.dayDose}>{formatDose(inj.dose, inj.doseUnit)}</Text>
                        {isOverdue && <Badge variant="danger" size="small" style={styles.dayBadge}>Atrasada</Badge>}
                        <View style={styles.scheduledActions}>
                          <TouchableOpacity
                            style={styles.dayActionPrimary}
                            hitSlop={2}
                            accessibilityRole="button"
                            accessibilityLabel={`Registrar aplicação ${time}`}
                            onPress={() => openAdministerModal(inj)}
                          >
                            <Ionicons name="checkmark" size={16} color="#fff" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.iconButton}
                            hitSlop={4}
                            onPress={() => startEditing(inj)}
                            accessibilityRole="button"
                            accessibilityLabel="Editar dose"
                          >
                            <Ionicons name="create-outline" size={16} color="#3b82f6" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.iconButton}
                            hitSlop={4}
                            accessibilityRole="button"
                            accessibilityLabel="Excluir agendamento"
                            onPress={() =>
                              AppAlert.alert('Excluir', 'Remover esta injeção agendada?', [
                                { text: 'Cancelar', style: 'cancel' },
                                { text: 'Excluir', style: 'destructive', onPress: () => router.push(`/injection/${inj.id}`) },
                              ])
                            }
                          >
                            <Ionicons name="trash-outline" size={16} color="#ef4444" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
              </Card>
              </>
            ) : (
              <Card padding={0} tone="dose">
                {pendingInjections.map((inj, index) => {
                  const at = new Date(inj.scheduledAt);
                  const isOverdue = inj.scheduledAt < Date.now();
                  const time = at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                  if (editingId === inj.id) {
                    return (
                      <View key={inj.id} style={[styles.dayEditRow, styles.listRowPad, index > 0 && styles.rowBorder]}>
                        <Text style={styles.dayTime}>{time}</Text>
                        <Input value={editingDose} onChangeText={setEditingDose} keyboardType="decimal-pad" style={{ flex: 1 }} accessibilityLabel="Dose" />
                        <Button variant="primary" size="small" onPress={() => saveDose(inj)} loading={updateInjection.isPending}>
                          Salvar
                        </Button>
                        <TouchableOpacity style={styles.iconButton} onPress={() => setEditingId(null)} accessibilityRole="button" accessibilityLabel="Cancelar edição">
                          <Ionicons name="close" size={16} color="#71717a" />
                        </TouchableOpacity>
                      </View>
                    );
                  }
                  return (
                    <View key={inj.id} style={[styles.listRowCompact, index > 0 && styles.rowBorder]}>
                      <View style={styles.listDateBox}>
                        <Text style={styles.listDay}>{at.getDate()}</Text>
                        <Text style={styles.listMonth}>{at.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.listDoseText}>{formatDose(inj.dose, inj.doseUnit)}</Text>
                        <Text style={styles.listMetaText}>{time} · {isOverdue ? 'Atrasada' : 'Pendente'}</Text>
                      </View>
                      <View style={styles.scheduledActions}>
                        <TouchableOpacity
                          style={styles.dayActionPrimary}
                          hitSlop={2}
                          accessibilityRole="button"
                          accessibilityLabel={`Registrar aplicação ${time}`}
                          onPress={() => openAdministerModal(inj)}
                        >
                          <Ionicons name="checkmark" size={16} color="#fff" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.iconButton}
                          hitSlop={4}
                          accessibilityRole="button"
                          accessibilityLabel="Editar dose"
                          onPress={() => startEditing(inj)}
                        >
                          <Ionicons name="create-outline" size={16} color="#0284c7" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.iconButton}
                          hitSlop={4}
                          accessibilityRole="button"
                          accessibilityLabel="Excluir agendamento"
                          onPress={() =>
                            AppAlert.alert('Excluir', 'Remover esta injeção agendada?', [
                              { text: 'Cancelar', style: 'cancel' },
                              { text: 'Excluir', style: 'destructive', onPress: () => deleteInjection.mutate(inj.id) },
                            ])
                          }
                        >
                          <Ionicons name="trash-outline" size={16} color="#ef4444" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </>
        )}
      </View>

      {/* Histórico */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.rowTitle}>
            <ToneIcon name="time" tone="dose" />
            <Text style={styles.sectionTitle}>Histórico ({pastInjections.length})</Text>
          </View>
          {pastInjections.length > 0 ? (
            <Text style={styles.historyOrderText}>Mais recentes primeiro</Text>
          ) : null}
        </View>
        {pastInjections.length === 0 ? (
          <Card style={styles.emptyCard} tone="calendar">
            <Text style={styles.emptyText}>Nenhuma injeção realizada ainda</Text>
          </Card>
        ) : (
          <>
            {groupedPastHistory.map((group) => (
              <View key={group.key} style={styles.historyGroup}>
                <HistoryMonthHeader label={group.label} count={group.items.length} tone="dose" />
                <Card padding={0} tone="calendar">
                  {group.items.map((item, index) => {
                    const at = item.administeredAt || item.scheduledAt;
                    const late = item.status === 'administered' && isAppliedLate(item, toleranceDays);
                    return (
                      <View key={item.id} style={[styles.historyRowCompact, index > 0 && styles.rowBorder]}>
                        <View style={styles.historyDateCompact}>
                          <Text style={styles.historyDayCompact}>{new Date(at).getDate()}</Text>
                          <Text style={styles.historyMonthCompact}>
                            {new Date(at).toLocaleDateString('pt-BR', { month: 'short' })}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.historyDoseCompact}>
                            {item.dose} {item.doseUnit}
                          </Text>
                          <Text style={styles.historyMetaCompact} numberOfLines={1}>
                            {new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                            {item.site ? ` · ${INJECTION_SITES.find((s) => s.id === item.site)?.label || item.site}` : ''}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          {late && <Badge variant="warning" size="small">Com atraso</Badge>}
                          <Badge
                            variant={item.status === 'administered' ? 'success' : item.status === 'skipped' ? 'default' : 'danger'}
                            size="small"
                          >
                            {STATUS_LABELS[item.status as keyof typeof STATUS_LABELS]?.label}
                          </Badge>
                        </View>
                      </View>
                    );
                  })}
                </Card>
              </View>
            ))}
            <HistoryFooter
              shown={pastHistoryPage.shownCount}
              total={pastHistoryPage.total}
              onShowMore={pastHistoryPage.showMore}
              onCollapse={pastHistoryPage.collapse}
              pageSize={8}
            />
          </>
        )}
      </View>

      {/* Modal Administrar Injeção */}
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
              <Text style={styles.modalTitle}>Registrar Injeção</Text>
              <TouchableOpacity onPress={() => { setShowModal(false); resetForm(); }}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScrollBody} contentContainerStyle={styles.modalBody}>
              <Input
                label="Dose"
                value={formData.dose}
                onChangeText={v => setFormData({ ...formData, dose: v })}
                placeholder={`${activeMed.currentDose} ${activeMed.doseUnit}`}
                keyboardType="decimal-pad"
              />

              <Text style={styles.modalSectionTitle}>Local da Injeção</Text>
              <View style={styles.sitesGrid}>
                {INJECTION_SITES.map(site => (
                  <TouchableOpacity
                    key={site.id}
                    style={[
                      styles.siteOption,
                      formData.site === site.id && styles.siteOptionSelected,
                    ]}
                    onPress={() => setFormData({ ...formData, site: formData.site === site.id ? '' : site.id })}
                  >
                    <AppIcon name="location" size={16} color={formData.site === site.id ? '#0284c7' : '#71717a'} />
                    <Text style={[
                      styles.siteLabel,
                      formData.site === site.id && styles.siteLabelSelected,
                    ]}>
                      {site.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Observações (opcional)"
                value={formData.notes}
                onChangeText={v => setFormData({ ...formData, notes: v })}
                placeholder="Ex: Dor no local, esqueci de rotacionar..."
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => { setShowModal(false); resetForm(); }}>
                Cancelar
              </Button>
              <Button variant="primary" onPress={() => handleAdminister(editingInjection!)} loading={administerInjection.isPending}>
                Confirmar
              </Button>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Agendar */}
      <Modal visible={showScheduleModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowScheduleModal(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Agendar Injeções</Text>
              <TouchableOpacity onPress={() => setShowScheduleModal(false)}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScrollBody} contentContainerStyle={styles.modalBody}>
              <DateField
                label="Data de início"
                value={scheduleData.startDate}
                onChange={(ms) => setScheduleData({ ...scheduleData, startDate: ms })}
              />

              <Input
                label="Data de fim (opcional)"
                value={scheduleData.endDate}
                onChangeText={v => setScheduleData({ ...scheduleData, endDate: maskDateInput(v) })}
                placeholder="dd/mm/aaaa — vazio = 1 ano"
                keyboardType="numeric"
              />

              <Text style={styles.modalSectionTitle}>A cada quantos dias é a toma?</Text>
              <View style={styles.intervalOptions}>
                <TouchableOpacity
                  style={[
                    styles.intervalOption,
                    { minWidth: 78 },
                    scheduleData.intervalDays == null && styles.intervalOptionSelected,
                  ]}
                  onPress={() => setScheduleData({ ...scheduleData, intervalDays: null })}
                >
                  <Text style={[styles.intervalLabel, scheduleData.intervalDays == null && styles.intervalLabelSelected]}>
                    Padrão
                  </Text>
                </TouchableOpacity>
                {[5, 7, 10, 14, 15, 30].map((dias) => (
                  <TouchableOpacity
                    key={dias}
                    style={[
                      styles.intervalOption,
                      scheduleData.intervalDays === dias && styles.intervalOptionSelected,
                    ]}
                    onPress={() => setScheduleData({ ...scheduleData, intervalDays: dias })}
                  >
                    <Text style={[styles.intervalLabel, scheduleData.intervalDays === dias && styles.intervalLabelSelected]}>
                      {dias}d
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.freqHint}>
                {scheduleData.intervalDays
                  ? `Uma aplicação a cada ${scheduleData.intervalDays} dias.`
                  : activeMed.intervalDays
                  ? `Padrão do tratamento: a cada ${activeMed.intervalDays} dias.`
                  : 'Segue a frequência escolhida abaixo.'}
              </Text>

              <Text style={styles.modalSectionTitle}>Frequência</Text>
              <View style={styles.frequencyOptions}>
                {['weekly', 'daily'].map(freq => (
                  <TouchableOpacity
                    key={freq}
                    style={[
                      styles.freqOption,
                      scheduleData.frequency === freq && styles.freqOptionSelected,
                    ]}
                    onPress={() => setScheduleData({ ...scheduleData, frequency: freq })}
                  >
                    <Text style={[
                      styles.freqLabel,
                      scheduleData.frequency === freq && styles.freqLabelSelected,
                    ]}>
                      {freq === 'weekly' ? 'Semanal' : 'Diária'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {scheduleData.frequency === 'weekly' &&
                ((scheduleData.intervalDays ?? activeMed.intervalDays) == null ||
                  (scheduleData.intervalDays ?? activeMed.intervalDays) === 7) && (
                <View>
                  <Text style={styles.modalSectionTitle}>Dia da semana</Text>
                  <View style={styles.dayOptions}>
                    {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day, idx) => (
                      <TouchableOpacity
                        key={idx}
                        style={[
                          styles.dayOption,
                          scheduleData.injectionDay === idx && styles.dayOptionSelected,
                        ]}
                        onPress={() => setScheduleData({ ...scheduleData, injectionDay: idx })}
                      >
                        <Text style={[
                          styles.dayLabel,
                          scheduleData.injectionDay === idx && styles.dayLabelSelected,
                        ]}>{day}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

              <TimeField
                label="Horário"
                value={scheduleData.injectionTime}
                onChange={(time) => setScheduleData({ ...scheduleData, injectionTime: time })}
                step={30}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setShowScheduleModal(false)}>
                Cancelar
              </Button>
              <Button variant="primary" onPress={handleSaveSchedule} loading={generateSchedule.isPending}>
                Criar Agendamento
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
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center', marginBottom: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 14, color: '#71717a', marginTop: 2 },
  section: { gap: 12 },
  summaryRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
  historyOrderText: { fontSize: 11.5, color: '#737373' },
  historyGroup: { gap: 8 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryCard: { flex: 1, minWidth: 100, paddingVertical: 10, alignItems: 'center', gap: 1 },
  summaryValue: { fontSize: 18, fontWeight: '800', color: '#18181b' },
  summaryLabel: { fontSize: 10.5, fontWeight: '600', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  injCardOverdue: { borderColor: '#ef4444', backgroundColor: '#fef2f2' },
  stockWarning: { padding: 14, gap: 4, backgroundColor: '#fff7ed', borderColor: '#fed7aa', borderWidth: 1 },
  stockWarningTitle: { fontSize: 13, fontWeight: '700', color: '#9a3412' },
  stockWarningText: { fontSize: 12, color: '#7c2d12', lineHeight: 17 },
  medicalNote: { fontSize: 11, color: '#71717a', lineHeight: 15 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  emptyCard: { padding: 20, alignItems: 'center' },
  emptyText: { fontSize: 14, color: '#71717a', marginBottom: 12 },
  list: { gap: 8 },
  injCard: { padding: 12 },
  injRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  injDate: { alignItems: 'center', minWidth: 38, paddingVertical: 2 },
  injDay: { fontSize: 20, fontWeight: '700', color: '#18181b' },
  injMonth: { fontSize: 10.5, color: '#71717a', textTransform: 'uppercase' },
  injInfo: { flex: 1 },
  injTime: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  injDose: { fontSize: 12, color: '#52525b', marginTop: 1 },
  injStatusRow: { marginTop: 3, flexDirection: 'row' },
  injActions: { flexDirection: 'row', gap: 6 },
  actionPrimary: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#15803d', alignItems: 'center', justifyContent: 'center' },
  actionIcon: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: '#e4e9f0', alignItems: 'center', justifyContent: 'center' },
  historyRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#ececec' },
  historyDateCompact: { alignItems: 'center', minWidth: 34 },
  historyDayCompact: { fontSize: 17, fontWeight: '700', color: '#171717' },
  historyMonthCompact: { fontSize: 10, color: '#737373', textTransform: 'uppercase' },
  historyDoseCompact: { fontSize: 14, fontWeight: '600', color: '#171717' },
  historyMetaCompact: { fontSize: 11.5, color: '#737373', marginTop: 1 },
  historyCard: { padding: 12 },
  historyRow: { flexDirection: 'row', gap: 16 },
  historyDate: { alignItems: 'center', paddingVertical: 2, minWidth: 42 },
  historyDay: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  historyMonth: { fontSize: 10.5, color: '#71717a', textTransform: 'uppercase' },
  historyInfo: { flex: 1 },
  historyMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  historyTime: { fontSize: 14, color: '#71717a' },
  historyDose: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  historyMeta: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  historyNotes: { fontSize: 12, color: '#71717a', marginTop: 8, fontStyle: 'italic' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20, alignSelf: 'stretch', },
  modalContent: { backgroundColor: '#fff', borderRadius: 20, maxHeight: '85%', width: '100%', maxWidth: 520, },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalBody: { padding: 20, gap: 16 },
  modalScrollBody: { maxHeight: 420 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  sitesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  siteOption: { 
    flex: 1, 
    minWidth: '45%', 
    padding: 12, 
    borderWidth: 1, 
    borderColor: '#e4e9f0', 
    borderRadius: 10, 
    alignItems: 'center',
    gap: 4,
  },
  siteOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  siteIcon: { fontSize: 20 },
  siteLabel: { fontSize: 12, color: '#3f3f46', textAlign: 'center' },
  siteLabelSelected: { color: '#16a34a', fontWeight: '600' },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: '#e4e9f0' },
  frequencyOptions: { flexDirection: 'row', gap: 12 },
  freqOption: { flex: 1, padding: 16, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 10, alignItems: 'center' },
  freqOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  freqLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
  freqLabelSelected: { color: '#0284c7' },
  freqHint: { fontSize: 12, color: '#71717a' },
  intervalOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  intervalOption: {
    minWidth: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    borderRadius: 8,
    alignItems: 'center',
  },
  intervalOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  intervalLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  intervalLabelSelected: { color: '#0284c7' },
  dayOptions: { flexDirection: 'row', gap: 8 },
  dayOption: { flex: 1, padding: 12, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 8, alignItems: 'center' },
  dayOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  dayLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  dayLabelSelected: { color: '#0284c7' },

  // Calendário
  viewToggle: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderRadius: 999, padding: 3, gap: 2, alignSelf: 'flex-start' },
  viewToggleBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  viewToggleBtnActive: { backgroundColor: '#ffffff' },
  viewToggleText: { fontSize: 12.5, fontWeight: '600', color: '#737373' },
  viewToggleTextActive: { color: '#0369a1', fontWeight: '700' },
  listRowCompact: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  listRowPad: { paddingHorizontal: 12, paddingVertical: 8 },
  listDateBox: { alignItems: 'center', minWidth: 34 },
  listDay: { fontSize: 17, fontWeight: '700', color: '#171717' },
  listMonth: { fontSize: 10, color: '#737373', textTransform: 'uppercase' },
  listDoseText: { fontSize: 14, fontWeight: '700', color: '#171717' },
  listMetaText: { fontSize: 11.5, color: '#737373', marginTop: 1 },
  linkText: { fontSize: 12.5, fontWeight: '600', color: '#16a34a' },
  calendarCard: { padding: 12, gap: 4 },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calendarArrow: { padding: 6 },
  calendarTitleWrap: { alignItems: 'center', gap: 1 },
  calendarTitle: { fontSize: 14, fontWeight: '700', color: '#18181b' },
  calendarSub: { fontSize: 10, color: '#71717a' },
  weekRow: { flexDirection: 'row', justifyContent: 'center' },
  weekday: { width: 34, textAlign: 'center', fontSize: 10, fontWeight: '700', color: '#a1a1aa', paddingVertical: 2 },
  dayCell: {
    width: 34,
    height: 32,
    margin: 2,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayCellHas: { backgroundColor: '#f0fdf4' },
  dayCellToday: { borderColor: '#86efac' },
  dayCellSelected: { backgroundColor: '#16a34a' },
  dayText: { fontSize: 12, fontWeight: '600', color: '#3f3f46' },
  dayTextSelected: { color: '#fff' },
  dayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#16a34a', marginTop: 1 },
  dayDotSelected: { backgroundColor: '#fff' },
  dayCard: { padding: 14, gap: 8 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#18181b' },
  cardHint: { fontSize: 11.5, color: '#71717a', marginTop: 1 },
  previewEmpty: { color: '#a1a1aa', textAlign: 'center', paddingVertical: 12 },
  dayList: { gap: 6 },
  dayItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
  },
  dayEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dayTime: { fontSize: 12.5, fontWeight: '600', color: '#3f3f46', minWidth: 42 },
  dayDose: { flex: 1, fontSize: 13.5, fontWeight: '700', color: '#18181b' },
  dayBadge: { marginRight: 8 },
  scheduledActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dayActionPrimary: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  iconButton: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: '#e4e9f0', alignItems: 'center', justifyContent: 'center' },
});