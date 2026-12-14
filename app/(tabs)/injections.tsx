'use client';

import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, AppAlert, DateField, TimeField, AppIcon } from '@/components/ui';
import { formatDateOnly, formatDose, maskDateInput, parseDateInput, parseJson } from '@/utils/format';
import { inventoryWarnings } from '@/utils/inventory';
import { useActiveMedication, useInjections, useUpcomingInjections, useInjectionStats, useAdministerInjection, useSkipInjection, useGenerateInjectionSchedule, useInventory } from '@/hooks';
import { themed, useTheme } from '@/theme';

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

export default function InjectionsScreen() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: upcoming = [] } = useUpcomingInjections(activeMed?.id, 10);
  const { data: stats } = useInjectionStats(activeMed?.id);
  const { data: inventory = [] } = useInventory(activeMed?.id);
  const administerInjection = useAdministerInjection();
  const skipInjection = useSkipInjection();
  const generateSchedule = useGenerateInjectionSchedule();

  const [showModal, setShowModal] = useState(false);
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

  const handleSkip = async (inj: typeof injections[0]) => {
    AppAlert.alert('Pular injeção', 'Tem certeza?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Pular', onPress: () => skipInjection.mutate(inj.id), style: 'destructive' },
    ]);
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

  const openAdministerModal = (inj: typeof injections[0]) => {
    setEditingInjection(inj);
    setFormData({
      dose: String(activeMed?.currentDose || ''),
      site: '',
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
          <Ionicons name="calendar-outline" size={18} color="#16a34a" />
          <Text>Agendar</Text>
        </Button>
      </View>

      <Text style={styles.medicalNote}>
        Registro pessoal. Não substitui orientação médica.
      </Text>

      {/* Resumo rápido */}
      <View style={styles.summaryRow}>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{upcoming.length}</Text>
          <Text style={styles.summaryLabel}>Próximas</Text>
        </Card>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{stats?.administered ?? 0}</Text>
          <Text style={styles.summaryLabel}>Realizadas</Text>
        </Card>
        <Card style={styles.summaryCard}>
          <Text style={[styles.summaryValue, { color: '#16a34a' }]}>
            {stats ? `${stats.adherence}%` : '—'}
          </Text>
          <Text style={styles.summaryLabel}>Aderência</Text>
        </Card>
      </View>

      {/* Aviso de estoque */}
      {inventoryWarnings(inventory).length > 0 && (
        <Card style={styles.stockWarning}>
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

      {/* Próximas Injeções */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Próximas ({upcoming.length})</Text>
        {upcoming.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>Nenhuma injeção agendada</Text>
            <Button variant="outline" size="small" onPress={openScheduleModal}>
              Criar agendamento
            </Button>
          </Card>
        ) : (
          <View style={styles.list}>
            {upcoming.slice(0, 10).map(inj => (
              <Card key={inj.id} style={[styles.injCard, inj.scheduledAt < Date.now() && styles.injCardOverdue]}>
                <View style={styles.injRow}>
                  <View style={styles.injDate}>
                    <Text style={styles.injDay}>{new Date(inj.scheduledAt).getDate()}</Text>
                    <Text style={styles.injMonth}>{new Date(inj.scheduledAt).toLocaleDateString('pt-BR', { month: 'short' })}</Text>
                  </View>
                  <View style={styles.injInfo}>
                    <Text style={styles.injTime}>{new Date(inj.scheduledAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Text>
                    <Text style={styles.injDose}>{formatDose(inj.dose, inj.doseUnit)}</Text>
                    <View style={styles.injStatusRow}>
                      {inj.scheduledAt < Date.now() ? (
                        <Badge variant="danger" size="small">Atrasada</Badge>
                      ) : (
                        <Badge variant="warning" size="small">{STATUS_LABELS.pending.label}</Badge>
                      )}
                    </View>
                  </View>
                  <View style={styles.injActions}>
                    <TouchableOpacity
                      style={styles.actionPrimary}
                      accessibilityRole="button"
                      accessibilityLabel={`Registrar aplicação de ${formatDateOnly(inj.scheduledAt)}`}
                      onPress={() => openAdministerModal(inj)}
                    >
                      <Ionicons name="checkmark" size={18} color="#fff" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionIcon}
                      accessibilityRole="button"
                      accessibilityLabel={`Editar dose de ${formatDateOnly(inj.scheduledAt)}`}
                      onPress={() => router.push(`/injection/${inj.id}`)}
                    >
                      <Ionicons name="create-outline" size={17} color="#3b82f6" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.actionIcon}
                      accessibilityRole="button"
                      accessibilityLabel={`Pular aplicação de ${formatDateOnly(inj.scheduledAt)}`}
                      onPress={() => handleSkip(inj)}
                    >
                      <Ionicons name="play-skip-forward-outline" size={16} color="#6b7280" />
                    </TouchableOpacity>
                  </View>
                </View>
              </Card>
            ))}
          </View>
        )}
      </View>

      {/* Histórico */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Histórico ({pastInjections.length})</Text>
        </View>
        {pastInjections.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>Nenhuma injeção realizada ainda</Text>
          </Card>
        ) : (
          <View style={styles.list}>
            {pastInjections.slice(0, 50).map(item => (
              <Card key={item.id} style={styles.historyCard}>
                <View style={styles.historyRow}>
                  <View style={styles.historyDate}>
                    <Text style={styles.historyDay}>{new Date(item.administeredAt || item.scheduledAt).getDate()}</Text>
                    <Text style={styles.historyMonth}>{new Date(item.administeredAt || item.scheduledAt).toLocaleDateString('pt-BR', { month: 'short' })}</Text>
                  </View>
                  <View style={styles.historyInfo}>
                    <View style={styles.historyMain}>
                      <Text style={styles.historyTime}>{new Date(item.administeredAt || item.scheduledAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Text>
                      <Text style={styles.historyDose}>{item.dose} {item.doseUnit}</Text>
                    </View>
                    <View style={styles.historyMeta}>
                      {item.site && (
                        <Badge variant="default" size="small">
                          {INJECTION_SITES.find(s => s.id === item.site)?.label || item.site}
                        </Badge>
                      )}
                      <Badge variant={item.status === 'administered' ? 'success' : item.status === 'skipped' ? 'default' : 'danger'} size="small">
                        {STATUS_LABELS[item.status as keyof typeof STATUS_LABELS]?.label}
                      </Badge>
                    </View>
                    {item.notes && <Text style={styles.historyNotes}>{item.notes}</Text>}
                  </View>
                </View>
              </Card>
            ))}
            {pastInjections.length > 50 && (
              <Text style={styles.historyNotes}>Mostrando as 50 mais recentes.</Text>
            )}
          </View>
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
                    <AppIcon name="location" size={16} color={formData.site === site.id ? '#16a34a' : '#71717a'} />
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

              <View style={styles.modalSectionTitle}>A cada quantos dias é a toma?</View>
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

              <View style={styles.modalSectionTitle}>Frequência</View>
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
                  <View style={styles.modalSectionTitle}>Dia da semana</View>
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
  freqLabelSelected: { color: '#16a34a' },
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
  intervalLabelSelected: { color: '#16a34a' },
  dayOptions: { flexDirection: 'row', gap: 8 },
  dayOption: { flex: 1, padding: 12, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 8, alignItems: 'center' },
  dayOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  dayLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  dayLabelSelected: { color: '#16a34a' },
});