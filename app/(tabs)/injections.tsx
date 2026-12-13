'use client';

import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, AppAlert, DateField } from '@/components/ui';
import { formatDateOnly, formatDose, maskDateInput, parseDateInput, parseJson } from '@/utils/format';
import { useActiveMedication, useInjections, useUpcomingInjections, useAdministerInjection, useSkipInjection, useGenerateInjectionSchedule } from '@/hooks';
import { themed, useTheme } from '@/theme';

const INJECTION_SITES = [
  { id: 'abdomen_left', label: 'Abdômen Esquerdo', icon: '📍' },
  { id: 'abdomen_right', label: 'Abdômen Direito', icon: '📍' },
  { id: 'thigh_left', label: 'Coxa Esquerda', icon: '📍' },
  { id: 'thigh_right', label: 'Coxa Direita', icon: '📍' },
  { id: 'arm_left', label: 'Braço Esquerdo', icon: '📍' },
  { id: 'arm_right', label: 'Braço Direito', icon: '📍' },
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
  });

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
      intervalDays: activeMed.intervalDays,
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
        <Text style={styles.emptyIcon}>💉</Text>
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
        <Button variant="outline" size="small" onPress={() => setShowScheduleModal(true)}>
          <Ionicons name="calendar-outline" size={18} color="#16a34a" />
          <Text>Agendar</Text>
        </Button>
      </View>

      {/* Próximas Injeções */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Próximas ({upcoming.length})</Text>
        {upcoming.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>Nenhuma injeção agendada</Text>
            <Button variant="outline" size="small" onPress={() => setShowScheduleModal(true)}>
              Criar agendamento
            </Button>
          </Card>
        ) : (
          <View style={styles.list}>
            {upcoming.slice(0, 10).map(inj => (
              <Card key={inj.id} style={styles.injCard}>
                <View style={styles.injRow}>
                  <View style={styles.injDate}>
                    <Text style={styles.injDay}>{new Date(inj.scheduledAt).getDate()}</Text>
                    <Text style={styles.injMonth}>{new Date(inj.scheduledAt).toLocaleDateString('pt-BR', { month: 'short' })}</Text>
                  </View>
                  <View style={styles.injInfo}>
                    <Text style={styles.injTime}>{new Date(inj.scheduledAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Text>
                    <View style={styles.injStatusRow}>
                      {inj.scheduledAt < Date.now() ? (
                        <Badge variant="danger" size="small">Atrasada</Badge>
                      ) : (
                        <Badge variant="warning" size="small">{STATUS_LABELS.pending.label}</Badge>
                      )}
                    </View>
                  </View>
                  <View style={styles.injActions}>
                    <Button
                      variant="primary"
                      size="small"
                      accessibilityLabel={`Registrar aplicação de ${formatDateOnly(inj.scheduledAt)}`}
                      onPress={() => openAdministerModal(inj)}
                    >
                      <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
                    </Button>
                    <Button
                      variant="outline"
                      size="small"
                      accessibilityLabel={`Pular aplicação de ${formatDateOnly(inj.scheduledAt)}`}
                      onPress={() => handleSkip(inj)}
                    >
                      <Ionicons name="play-skip-forward-outline" size={18} color="#6b7280" />
                    </Button>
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
                <Ionicons name="close-outline" size={24} color="#71717a" />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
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
                    <Text style={styles.siteIcon}>{site.icon}</Text>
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
            </View>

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
                <Ionicons name="close-outline" size={24} color="#71717a" />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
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
              {activeMed.intervalDays ? (
                <Text style={styles.freqHint}>
                  Intervalo do tratamento: a cada {activeMed.intervalDays} dias (definido em Ajustes).
                </Text>
              ) : null}

              {scheduleData.frequency === 'weekly' && (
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

              <Input
                label="Horário"
                value={scheduleData.injectionTime}
                onChangeText={v => setScheduleData({ ...scheduleData, injectionTime: v })}
                placeholder="09:00"
                keyboardType="numeric"
              />
            </View>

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
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#fafafa' },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center', marginBottom: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 14, color: '#71717a', marginTop: 2 },
  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  emptyCard: { padding: 20, alignItems: 'center' },
  emptyText: { fontSize: 14, color: '#71717a', marginBottom: 12 },
  list: { gap: 8 },
  injCard: { padding: 16 },
  injRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  injDate: { alignItems: 'center', paddingVertical: 8 },
  injDay: { fontSize: 24, fontWeight: '700', color: '#18181b' },
  injMonth: { fontSize: 12, color: '#71717a', textTransform: 'uppercase' },
  injInfo: { flex: 1 },
  injTime: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  injStatusRow: { marginTop: 4 },
  injActions: { flexDirection: 'row', gap: 8 },
  historyCard: { padding: 16 },
  historyRow: { flexDirection: 'row', gap: 16 },
  historyDate: { alignItems: 'center', paddingVertical: 8, minWidth: 50 },
  historyDay: { fontSize: 20, fontWeight: '700', color: '#18181b' },
  historyMonth: { fontSize: 11, color: '#71717a', textTransform: 'uppercase' },
  historyInfo: { flex: 1 },
  historyMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  historyTime: { fontSize: 14, color: '#71717a' },
  historyDose: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  historyMeta: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  historyNotes: { fontSize: 12, color: '#71717a', marginTop: 8, fontStyle: 'italic' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20, alignSelf: 'stretch', },
  modalContent: { backgroundColor: '#fff', borderRadius: 16, maxHeight: '85%', width: '100%', maxWidth: 520, },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e4e7' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalBody: { padding: 20, gap: 16 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  sitesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  siteOption: { 
    flex: 1, 
    minWidth: '45%', 
    padding: 12, 
    borderWidth: 1, 
    borderColor: '#e4e4e7', 
    borderRadius: 10, 
    alignItems: 'center',
    gap: 4,
  },
  siteOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  siteIcon: { fontSize: 20 },
  siteLabel: { fontSize: 12, color: '#3f3f46', textAlign: 'center' },
  siteLabelSelected: { color: '#16a34a', fontWeight: '600' },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: '#e4e4e7' },
  frequencyOptions: { flexDirection: 'row', gap: 12 },
  freqOption: { flex: 1, padding: 16, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 10, alignItems: 'center' },
  freqOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  freqLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
  freqLabelSelected: { color: '#16a34a' },
  freqHint: { fontSize: 12, color: '#71717a' },
  dayOptions: { flexDirection: 'row', gap: 8 },
  dayOption: { flex: 1, padding: 12, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 8, alignItems: 'center' },
  dayOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  dayLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  dayLabelSelected: { color: '#16a34a' },
});