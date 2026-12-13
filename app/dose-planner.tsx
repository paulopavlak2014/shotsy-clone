'use client';

import { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, ScreenHeader, AppAlert } from '@/components/ui';
import { formatDate, generateId, formatDose, frequencyLabel, titrationStepLabel } from '@/utils/format';
import { normalizeSteps, doseAtTime, intervalDaysFor } from '@/utils/dosing';
import { useActiveMedication, useUserMedications, useInjections, useGenerateInjectionSchedule, useCreateInjection, useDeleteInjection } from '@/hooks';
import { themed, useTheme } from '@/theme';

export default function DosePlannerScreen() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: userMeds = [] } = useUserMedications();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const generateSchedule = useGenerateInjectionSchedule();
  const createInjection = useCreateInjection();
  const deleteInjection = useDeleteInjection();

  const [selectedMed, setSelectedMed] = useState<typeof userMeds[0] | null>(activeMed || userMeds[0] || null);
  const [formData, setFormData] = useState({
    startDate: Date.now(),
    endDate: '',
    frequency: 'weekly',
    injectionDay: 0,
    injectionTime: '09:00',
    dose: '',
  });
  const [previewSchedule, setPreviewSchedule] = useState<{ date: number; dose: number }[]>([]);

  useEffect(() => {
    if (selectedMed) {
      setFormData(prev => ({
        ...prev,
        frequency: selectedMed.frequency,
        injectionDay: selectedMed.injectionDay || 0,
        injectionTime: selectedMed.injectionTime || '09:00',
        dose: String(selectedMed.currentDose),
      }));
      generatePreview();
    }
  }, [selectedMed]);

  const generatePreview = () => {
    if (!selectedMed) return;
    const { frequency, injectionDay, injectionTime, dose, startDate, endDate } = formData;
    const [hour, minute] = injectionTime.split(':').map(Number);
    const start = new Date(startDate);
    start.setHours(hour, minute, 0, 0);
    let current = new Date(start);
    const end = endDate ? new Date(endDate) : new Date(startDate + 365 * 24 * 60 * 60 * 1000);
    
    const schedule: { date: number; dose: number }[] = [];
    // "Manter dose" ignora a titulação.
    const steps = selectedMed.holdDose
      ? []
      : normalizeSteps(selectedMed.titrationSchedule ? JSON.parse(selectedMed.titrationSchedule) : []);
    const fallback = parseFloat(String(dose).replace(',', '.')) || 0;
    const twice = frequency === 'twice-daily';
    const stepDays = intervalDaysFor(frequency, selectedMed.intervalDays);
    
    while (current <= end && schedule.length < (twice ? 104 : 52)) {
      if (frequency === 'weekly' && stepDays === 7) {
        if (injectionDay !== undefined && current.getDay() !== injectionDay) {
          current.setDate(current.getDate() + 1);
          continue;
        }
        schedule.push({ date: current.getTime(), dose: doseAtTime(steps, start.getTime(), current.getTime(), fallback) });
        current.setDate(current.getDate() + 7);
      } else if (frequency === 'daily' || twice) {
        schedule.push({ date: current.getTime(), dose: doseAtTime(steps, start.getTime(), current.getTime(), fallback) });
        if (twice) {
          const second = new Date(current);
          second.setHours(current.getHours() + 6, current.getMinutes(), 0, 0);
          schedule.push({ date: second.getTime(), dose: doseAtTime(steps, start.getTime(), second.getTime(), fallback) });
        }
        current.setDate(current.getDate() + 1);
      } else if (stepDays > 0) {
        // Intervalo personalizado (5, 10, 15, 30 dias...).
        schedule.push({ date: current.getTime(), dose: doseAtTime(steps, start.getTime(), current.getTime(), fallback) });
        current.setDate(current.getDate() + stepDays);
      } else {
        break;
      }
    }
    setPreviewSchedule(schedule);
  };

  const handleGenerate = async () => {
    if (!selectedMed) return;
    await generateSchedule.mutateAsync({
      userMedicationId: selectedMed.id,
      startDate: formData.startDate,
      endDate: formData.endDate ? new Date(formData.endDate).getTime() : undefined,
      frequency: formData.frequency,
      injectionDay: formData.frequency === 'weekly' ? formData.injectionDay : undefined,
      injectionTime: formData.injectionTime,
      dose: parseFloat(String(formData.dose).replace(',', '.')) || undefined,
      doseUnit: selectedMed.doseUnit || 'mg',
      titrationSteps: selectedMed.titrationSchedule ? JSON.parse(selectedMed.titrationSchedule) : [],
      intervalDays: selectedMed.intervalDays,
      holdDose: !!selectedMed.holdDose,
    });
    AppAlert.alert('Tudo certo', `${previewSchedule.length} doses agendadas.`);
  };

  const handleSingleAdd = async () => {
    if (!selectedMed || !formData.dose) {
      AppAlert.alert('Erro', 'Informe a dose');
      return;
    }
    await createInjection.mutateAsync({
      id: generateId(),
      userMedicationId: selectedMed.id,
      scheduledAt: formData.startDate,
      dose: parseFloat(String(formData.dose).replace(',', '.')),
      doseUnit: selectedMed.doseUnit,
      status: 'pending',
    });
    AppAlert.alert('Tudo certo', 'Dose adicionada à agenda.');
  };

  if (!selectedMed && userMeds.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>📅</Text>
        <Text style={styles.emptyTitle}>Nenhum medicamento configurado</Text>
        <Text style={styles.emptyDesc}>Adicione um medicamento em Ajustes primeiro</Text>
        <Button variant="primary" onPress={() => router.push('/settings')}>
          Ir para Ajustes
        </Button>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Header */}
      <ScreenHeader
        title="Planejador de Doses"
        subtitle="Crie agendamentos automáticos de injeções"
      />

      {/* Medicamento Selector */}
      <Card style={styles.medSelector}>
        <Text style={styles.medSelectorLabel}>Medicamento</Text>
        <View style={styles.medOptions}>
          {userMeds.map(med => (
            <TouchableOpacity
              key={med.id}
              style={[
                styles.medOption,
                selectedMed?.id === med.id && styles.medOptionSelected,
              ]}
              onPress={() => setSelectedMed(med)}
            >
              <Text style={styles.medOptionName}>{med.name}</Text>
              <Text style={styles.medOptionDetail}>{formatDose(med.currentDose, med.doseUnit)} • {frequencyLabel(med.frequency)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </Card>

      {selectedMed && (
        <>
          {/* Titulação Atual */}
          {selectedMed.titrationSchedule && (
            <Card style={styles.titrationCard}>
              <Text style={styles.sectionTitle}>Titulação Atual</Text>
              <View style={styles.titrationSteps}>
                {JSON.parse(selectedMed.titrationSchedule).map((step: any, idx: number) => (
                  <View key={idx} style={[
                    styles.titrationStep,
                    idx === (selectedMed.titrationStep ?? 0) && styles.titrationStepActive,
                    idx < (selectedMed.titrationStep ?? 0) && styles.titrationStepDone,
                  ]}>
                    <Text style={[
                      styles.titrationStepNum,
                      idx === (selectedMed.titrationStep ?? 0) ? styles.titrationStepNumActive : idx < (selectedMed.titrationStep ?? 0) ? styles.titrationStepNumDone : null,
                    ]}>
                      {idx + 1}
                    </Text>
                    <View style={styles.titrationStepInfo}>
                      <Text style={styles.titrationWeek}>{titrationStepLabel(step)}</Text>
                      <Text style={styles.titrationDose}>{step.dose} {selectedMed.doseUnit}</Text>
                    </View>
                  </View>
                ))}
              </View>
              <Text style={styles.titrationNote}>
                Etapa atual: {(selectedMed.titrationStep ?? 0) + 1} de {JSON.parse(selectedMed.titrationSchedule).length}
              </Text>
            </Card>
          )}

          {/* Configuração do Agendamento */}
          <Card style={styles.configCard}>
            <Text style={styles.sectionTitle}>Novo Agendamento</Text>
            
            <Input
              label="Dose Base"
              value={formData.dose}
              onChangeText={v => { setFormData({ ...formData, dose: v }); generatePreview(); }}
              placeholder={`${selectedMed.currentDose} ${selectedMed.doseUnit}`}
              keyboardType="decimal-pad"
            />

            <View style={styles.formRow}>
              <Input
                label="Início"
                value={formatDate(formData.startDate).split(' ')[0]}
                onChangeText={() => {}}
                editable={false}
                style={{ flex: 1 }}
              />
              <Input
                label="Fim (opcional)"
                value={formData.endDate ? formatDate(new Date(formData.endDate).getTime()).split(' ')[0] : ''}
                onChangeText={v => { setFormData({ ...formData, endDate: v }); generatePreview(); }}
                placeholder="Deixe vazio para 1 ano"
                style={{ flex: 1 }}
              />
            </View>

            <View style={styles.formRow}>
              <View style={[styles.frequencySelector, { flex: 1 }]}>
                <Text style={styles.modalSectionTitle}>Frequência</Text>
                <View style={styles.freqOptions}>
                  {(['weekly', 'daily', 'twice-daily'] as const).map(opt => (
                    <TouchableOpacity
                      key={opt}
                      style={[
                        styles.freqOpt,
                        formData.frequency === opt && styles.freqOptSelected,
                      ]}
                      onPress={() => { setFormData({ ...formData, frequency: opt }); generatePreview(); }}
                    >
                      <Text style={[
                        styles.freqOptLabel,
                        formData.frequency === opt && styles.freqOptLabelSelected,
                      ]}>
                        {frequencyLabel(opt)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              
              {formData.frequency === 'weekly' && (
                <View style={[styles.daySelector, { flex: 1 }]}>
                  <Text style={styles.modalSectionTitle}>Dia da Semana</Text>
                  <View style={styles.dayOptions}>
                    {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day, idx) => (
                      <TouchableOpacity
                        key={idx}
                        style={[
                          styles.dayOpt,
                          formData.injectionDay === idx && styles.dayOptSelected,
                        ]}
                        onPress={() => { setFormData({ ...formData, injectionDay: idx }); generatePreview(); }}
                      >
                        <Text style={[
                          styles.dayOptLabel,
                          formData.injectionDay === idx && styles.dayOptLabelSelected,
                        ]}>{day}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </View>

            <Input
              label="Horário"
              value={formData.injectionTime}
              onChangeText={v => { setFormData({ ...formData, injectionTime: v }); generatePreview(); }}
              placeholder="09:00"
              keyboardType="numeric"
            />
          </Card>

          {/* Preview */}
          <Card style={styles.previewCard}>
            <View style={styles.previewHeader}>
              <Text style={styles.sectionTitle}>Prévia ({previewSchedule.length} injeções)</Text>
            </View>
            <View style={styles.previewList}>
              {previewSchedule.slice(0, 10).map((item, idx) => (
                <View key={idx} style={styles.previewItem}>
                  <Text style={styles.previewDate}>{formatDate(item.date)}</Text>
                  <Text style={styles.previewDose}>{item.dose} {selectedMed.doseUnit}</Text>
                </View>
              ))}
              {previewSchedule.length > 10 && (
                <Text style={styles.previewMore}>... e mais {previewSchedule.length - 10} injeções</Text>
              )}
            </View>
          </Card>

          {/* Actions */}
          <View style={styles.actions}>
            <Button variant="primary" onPress={handleGenerate} loading={generateSchedule.isPending} style={styles.actionBtn}>
              <Ionicons name="calendar-outline" size={18} color="#fff" />
              <Text> Criar Agendamento ({previewSchedule.length})</Text>
            </Button>
            <Button variant="outline" onPress={handleSingleAdd} style={styles.actionBtn}>
              <Ionicons name="add-circle-outline" size={18} color="#16a34a" />
              <Text> Adicionar Injeção Única</Text>
            </Button>
          </View>
        </>
      )}

      {/* Injeções Agendadas Existentes */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Injeções Agendadas</Text>
        {injections.filter(i => i.status === 'pending').length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>Nenhuma injeção agendada</Text>
            <Text style={styles.emptyDesc}>Use o planejador acima para criar agendamentos</Text>
          </Card>
        ) : (
          <View style={styles.list}>
            {injections.filter(i => i.status === 'pending')
              .sort((a, b) => a.scheduledAt - b.scheduledAt)
              .slice(0, 20)
              .map(inj => (
                <Card key={inj.id} style={styles.scheduledCard}>
                  <View style={styles.scheduledRow}>
                    <View style={styles.scheduledDate}>
                      <Text style={styles.scheduledDay}>{new Date(inj.scheduledAt).getDate()}</Text>
                      <Text style={styles.scheduledMonth}>{new Date(inj.scheduledAt).toLocaleDateString('pt-BR', { month: 'short' })}</Text>
                    </View>
                    <View style={styles.scheduledInfo}>
                      <Text style={styles.scheduledTime}>{new Date(inj.scheduledAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Text>
                      <Badge variant="warning" size="small">Pendente</Badge>
                    </View>
                    <View style={styles.scheduledActions}>
                      <Button variant="outline" size="small" onPress={() => router.push(`/injection/${inj.id}`)}>
                        <Ionicons name="create-outline" size={16} color="#3b82f6" />
                      </Button>
                      <Button variant="destructive" size="small" onPress={() => AppAlert.alert('Excluir', 'Remover esta injeção agendada?', [
                        { text: 'Cancelar', style: 'cancel' },
                        { text: 'Excluir', style: 'destructive', onPress: () => deleteInjection.mutate(inj.id) },
                      ])}>
                        <Ionicons name="trash-outline" size={16} color="#fff" />
                      </Button>
                    </View>
                  </View>
                </Card>
              ))}
          </View>
        )}
      </View>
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
  header: { gap: 4 },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 14, color: '#71717a' },
  medSelector: { padding: 16 },
  medSelectorLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 12 },
  medOptions: { gap: 8 },
  medOption: { padding: 16, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 12 },
  medOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  medOptionName: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  medOptionDetail: { fontSize: 13, color: '#71717a', marginTop: 2 },
  titrationCard: { padding: 16 },
  titrationSteps: { flexDirection: 'row', gap: 8, overflow: 'hidden', marginBottom: 12 },
  titrationStep: { flex: 1, minWidth: 80, alignItems: 'center', gap: 8, paddingVertical: 12, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e4e7' },
  titrationStepDone: { backgroundColor: '#f0fdf4', borderColor: '#16a34a' },
  titrationStepActive: { backgroundColor: '#fff', borderColor: '#16a34a', borderWidth: 2 },
  titrationStepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#e4e4e7', justifyContent: 'center', alignItems: 'center' },
  titrationStepNumDone: { backgroundColor: '#16a34a' },
  titrationStepNumActive: { backgroundColor: '#16a34a' },
  titrationStepInfo: { alignItems: 'center' },
  titrationWeek: { fontSize: 11, color: '#71717a' },
  titrationDose: { fontSize: 13, fontWeight: '600', color: '#18181b' },
  titrationNote: { fontSize: 12, color: '#71717a', textAlign: 'center' },
  configCard: { padding: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b', marginBottom: 16 },
  formRow: { flexDirection: 'row', gap: 12 },
  frequencySelector: { flex: 1 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  freqOptions: { flexDirection: 'row', gap: 8 },
  freqOpt: { flex: 1, padding: 12, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 8, alignItems: 'center' },
  freqOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  freqOptLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  freqOptLabelSelected: { color: '#16a34a' },
  daySelector: { flex: 1 },
  dayOptions: { flexDirection: 'row', gap: 6 },
  dayOpt: { flex: 1, padding: 10, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 8, alignItems: 'center' },
  dayOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  dayOptLabel: { fontSize: 12, fontWeight: '600', color: '#3f3f46' },
  dayOptLabelSelected: { color: '#16a34a' },
  previewCard: { padding: 16 },
  previewHeader: { marginBottom: 12 },
  previewList: { gap: 8 },
  previewItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f4f4f5' },
  previewDate: { fontSize: 14, color: '#52525b' },
  previewDose: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  previewMore: { textAlign: 'center', color: '#71717a', marginTop: 8, fontSize: 13 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  actionBtn: { flex: 1 },
  list: { gap: 8 },
  scheduledCard: { padding: 16 },
  scheduledRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  scheduledDate: { alignItems: 'center', paddingVertical: 8, minWidth: 50 },
  scheduledDay: { fontSize: 20, fontWeight: '700', color: '#18181b' },
  scheduledMonth: { fontSize: 11, color: '#71717a', textTransform: 'uppercase' },
  scheduledInfo: { flex: 1 },
  scheduledTime: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  scheduledActions: { flexDirection: 'row', gap: 8 },
  emptyCard: { padding: 30, alignItems: 'center' },
  emptyText: { fontSize: 16, fontWeight: '600', color: '#3f3f46', marginBottom: 4 },
  section: { gap: 12 },
});