'use client';

import { useState, useEffect, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, ScreenHeader, AppAlert, DateField, TimeField, Switch, AppIcon } from '@/components/ui';
import { formatDate, formatDateOnly, formatDose, frequencyLabel, titrationStepLabel, generateId, maskDateInput, parseDateInput, parseJson } from '@/utils/format';
import { normalizeSteps, doseAtTime, intervalDaysFor } from '@/utils/dosing';
import { useActiveMedication, useUserMedications, useInjections, useGenerateInjectionSchedule, useCreateInjection, useDeleteInjection, useUpdateUserMedication } from '@/hooks';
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
  const updateMedication = useUpdateUserMedication();

  const [selectedMed, setSelectedMed] = useState<typeof userMeds[0] | null>(activeMed || userMeds[0] || null);
  const [holdDose, setHoldDose] = useState(!!selectedMed?.holdDose);
  const [formData, setFormData] = useState({
    startDate: Date.now(),
    endDate: '',
    frequency: 'weekly',
    injectionDay: 0,
    injectionTime: '09:00',
    dose: '',
    intervalDays: null as number | null,
  });

  // Ao abrir a tela por link direto/recarregar, os dados ainda não chegaram no
  // primeiro render: sem isto o medicamento ficava nulo e a tela aparecia vazia.
  useEffect(() => {
    if (!selectedMed) {
      const fallback = activeMed || userMeds[0] || null;
      if (fallback) setSelectedMed(fallback);
    }
  }, [activeMed, userMeds, selectedMed]);

  // Mantém a dose: sincroniza ao trocar de tratamento.
  useEffect(() => {
    setHoldDose(!!selectedMed?.holdDose);
  }, [selectedMed?.id, selectedMed?.holdDose]);

  useEffect(() => {
    if (selectedMed) {
      setFormData(prev => ({
        ...prev,
        frequency: selectedMed.frequency === 'daily' ? 'daily' : 'weekly',
        injectionDay: selectedMed.injectionDay || 0,
        injectionTime: selectedMed.injectionTime || '09:00',
        dose: String(selectedMed.currentDose),
        intervalDays: selectedMed.intervalDays ?? null,
      }));
    }
  }, [selectedMed]);

  /**
   * Prévia calculada a partir do formulário atual.
   * Antes ela era gerada dentro do onChangeText, então lia o estado ANTERIOR
   * e mostrava uma dose atrasada em relação ao que estava digitado.
   */
  const preview = useMemo(() => {
    if (!selectedMed) return { schedule: [] as { date: number; dose: number }[], invalidEnd: false };

    const { frequency, injectionDay, injectionTime, dose, startDate, endDate, intervalDays } = formData;
    const [hour, minute] = (injectionTime || '09:00').split(':').map(Number);
    const start = new Date(startDate);
    start.setHours(Number.isFinite(hour) ? hour : 9, Number.isFinite(minute) ? minute : 0, 0, 0);

    const endMs = endDate ? parseDateInput(endDate) : null;
    const invalidEnd = !!endDate && endMs == null;
    const end = endMs != null ? new Date(endMs) : new Date(startDate + 365 * 24 * 60 * 60 * 1000);

    let current = new Date(start);
    const schedule: { date: number; dose: number }[] = [];
    const steps = holdDose
      ? []
      : normalizeSteps(parseJson<any[]>(selectedMed.titrationSchedule, []));
    const fallback = parseFloat(String(dose).replace(',', '.')) || 0;
    const stepDays = intervalDaysFor(frequency, intervalDays);
    let guard = 0;

    while (current <= end && schedule.length < 200 && guard++ < 800) {
      if (frequency === 'weekly' && stepDays === 7) {
        if (injectionDay !== undefined && current.getDay() !== injectionDay) {
          current.setDate(current.getDate() + 1);
          continue;
        }
        schedule.push({ date: current.getTime(), dose: doseAtTime(steps, start.getTime(), current.getTime(), fallback) });
        current.setDate(current.getDate() + 7);
      } else if (stepDays > 0) {
        schedule.push({ date: current.getTime(), dose: doseAtTime(steps, start.getTime(), current.getTime(), fallback) });
        current.setDate(current.getDate() + stepDays);
      } else {
        break;
      }
    }
    return { schedule, invalidEnd };
  }, [selectedMed, formData, holdDose]);

  const previewSchedule = preview.schedule;

  // Primeira mudança de dose prevista pela titulação (para avisar o usuário).
  const nextDoseChange = useMemo(() => {
    const first = previewSchedule[0]?.dose;
    return previewSchedule.find((item) => item.dose !== first) ?? null;
  }, [previewSchedule]);

  const toggleHoldDose = async (value: boolean) => {
    if (!selectedMed) return;
    setHoldDose(value);
    try {
      await updateMedication.mutateAsync({ id: selectedMed.id, data: { holdDose: value } });
    } catch (error) {
      setHoldDose(!value);
      AppAlert.alert(
        'Não foi possível alterar',
        error instanceof Error ? error.message : 'Tente novamente.'
      );
    }
  };

  const handleGenerate = async () => {
    if (!selectedMed) return;
    const endMs = formData.endDate ? parseDateInput(formData.endDate) : null;
    if (formData.endDate && endMs == null) {
      AppAlert.alert('Data inválida', 'Use o formato dd/mm/aaaa, por exemplo 31/12/2026.');
      return;
    }
    if (endMs != null && endMs < formData.startDate) {
      AppAlert.alert('Data inválida', 'A data de fim precisa ser depois do início.');
      return;
    }
    const result = await generateSchedule.mutateAsync({
      userMedicationId: selectedMed.id,
      startDate: formData.startDate,
      endDate: endMs ?? undefined,
      frequency: formData.frequency,
      injectionDay: formData.frequency === 'weekly' ? formData.injectionDay : undefined,
      injectionTime: formData.injectionTime,
      dose: parseFloat(String(formData.dose).replace(',', '.')) || undefined,
      doseUnit: selectedMed.doseUnit || 'mg',
      titrationSteps: parseJson<any[]>(selectedMed.titrationSchedule, []),
      intervalDays: formData.intervalDays,
      holdDose,
    });
    AppAlert.alert(
      'Tudo certo',
      `${result.created} dose(s) agendada(s).` +
        (result.replaced ? ` ${result.replaced} pendente(s) anterior(es) substituída(s).` : '')
    );
  };

  const handleSingleAdd = async () => {
    if (!selectedMed || !formData.dose) {
      AppAlert.alert('Erro', 'Informe a dose');
      return;
    }
    const dose = parseFloat(String(formData.dose).replace(',', '.'));
    if (!Number.isFinite(dose) || dose <= 0) {
      AppAlert.alert('Dose inválida', 'Digite um número, por exemplo 2,5.');
      return;
    }
    await createInjection.mutateAsync({
      id: generateId(),
      userMedicationId: selectedMed.id,
      scheduledAt: formData.startDate,
      dose,
      doseUnit: selectedMed.doseUnit,
      status: 'pending',
    });
    AppAlert.alert('Tudo certo', 'Dose adicionada à agenda.');
  };

  if (!selectedMed && userMeds.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <AppIcon name="calendar" size={52} />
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
      <Text style={styles.medicalNote}>
        Ferramenta de organização pessoal. Não substitui orientação médica.
      </Text>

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
              <Text style={styles.medOptionDetail}>
                {formatDose(med.currentDose, med.doseUnit)} •{' '}
                {med.intervalDays ? `a cada ${med.intervalDays} dias` : frequencyLabel(med.frequency)}
              </Text>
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
                {parseJson<any[]>(selectedMed.titrationSchedule, []).map((step: any, idx: number) => (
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
                Etapa atual: {(selectedMed.titrationStep ?? 0) + 1} de {parseJson<any[]>(selectedMed.titrationSchedule, []).length}
              </Text>
            </Card>
          )}

          {/* Configuração do Agendamento */}
          <Card style={styles.configCard}>
            <Text style={styles.sectionTitle}>Novo Agendamento</Text>
            
            <Input
              label="Dose Base"
              value={formData.dose}
              onChangeText={v => setFormData({ ...formData, dose: v })}
              placeholder={`${selectedMed.currentDose} ${selectedMed.doseUnit}`}
              keyboardType="decimal-pad"
            />

            <View style={styles.holdRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.holdTitle}>Manter a dose atual</Text>
                <Text style={styles.holdDesc}>
                  Não aumenta com a titulação. Todas as aplicações usam a dose base.
                </Text>
              </View>
              <Switch value={holdDose} onValueChange={toggleHoldDose} />
            </View>

            {!holdDose && nextDoseChange && (
              <Text style={styles.holdHint}>
                A titulação aumentaria para {formatDose(nextDoseChange.dose, selectedMed.doseUnit)} em{' '}
                {formatDateOnly(nextDoseChange.date)}. Ative “Manter a dose atual” para continuar em{' '}
                {formatDose(parseFloat(String(formData.dose).replace(',', '.')) || selectedMed.currentDose, selectedMed.doseUnit)}.
              </Text>
            )}
            {holdDose && (
              <Text style={styles.holdHintOk}>
                Doses fixas em {formatDose(parseFloat(String(formData.dose).replace(',', '.')) || selectedMed.currentDose, selectedMed.doseUnit)}.
              </Text>
            )}

            <View style={styles.formRow}>
              <DateField
                label="Início"
                value={formData.startDate}
                onChange={(ms) => setFormData({ ...formData, startDate: ms })}
                style={{ flex: 1 }}
              />
              <Input
                label="Fim (opcional)"
                value={formData.endDate}
                onChangeText={v => setFormData({ ...formData, endDate: maskDateInput(v) })}
                placeholder="dd/mm/aaaa"
                keyboardType="numeric"
                style={{ flex: 1 }}
              />
            </View>
            {preview.invalidEnd && (
              <Text style={styles.invalidDate}>Data de fim inválida — use dd/mm/aaaa.</Text>
            )}

            <View style={styles.formRow}>
              <View style={[styles.frequencySelector, { flex: 1 }]}>
                <Text style={styles.modalSectionTitle}>Frequência</Text>
                <View style={styles.freqOptions}>
                  {(['weekly', 'daily'] as const).map(opt => (
                    <TouchableOpacity
                      key={opt}
                      style={[
                        styles.freqOpt,
                        formData.frequency === opt && styles.freqOptSelected,
                      ]}
                      onPress={() => setFormData({ ...formData, frequency: opt })}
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
                        onPress={() => setFormData({ ...formData, injectionDay: idx })}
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

            <Text style={styles.modalSectionTitle}>Intervalo entre aplicações</Text>
            <View style={[styles.dayOptions, { flexWrap: 'wrap' }]}>
              <TouchableOpacity
                style={[styles.dayOpt, { minWidth: 74 }, formData.intervalDays == null && styles.dayOptSelected]}
                onPress={() => setFormData({ ...formData, intervalDays: null })}
              >
                <Text style={[styles.dayOptLabel, formData.intervalDays == null && styles.dayOptLabelSelected]}>
                  Padrão
                </Text>
              </TouchableOpacity>
              {[5, 7, 10, 14, 15, 30].map(dias => (
                <TouchableOpacity
                  key={dias}
                  style={[styles.dayOpt, { minWidth: 46 }, formData.intervalDays === dias && styles.dayOptSelected]}
                  onPress={() => setFormData({ ...formData, intervalDays: dias })}
                >
                  <Text style={[styles.dayOptLabel, formData.intervalDays === dias && styles.dayOptLabelSelected]}>
                    {dias}d
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TimeField
              label="Horário"
              value={formData.injectionTime}
              onChange={(time) => setFormData({ ...formData, injectionTime: time })}
              step={30}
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
                      <Button
                        variant="outline"
                        size="small"
                        accessibilityLabel="Editar injeção"
                        onPress={() => router.push(`/injection/${inj.id}`)}
                      >
                        <Ionicons name="create-outline" size={16} color="#3b82f6" />
                      </Button>
                      <Button
                        variant="destructive"
                        size="small"
                        accessibilityLabel="Excluir injeção agendada"
                        onPress={() => AppAlert.alert('Excluir', 'Remover esta injeção agendada?', [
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
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#f2f5f9' },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center', marginBottom: 24 },
  header: { gap: 4 },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 14, color: '#71717a' },
  medSelector: { padding: 16 },
  medSelectorLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 12 },
  medOptions: { gap: 8 },
  medOption: { padding: 16, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 12 },
  medOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  medOptionName: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  medOptionDetail: { fontSize: 13, color: '#71717a', marginTop: 2 },
  titrationCard: { padding: 16 },
  titrationSteps: { flexDirection: 'row', gap: 8, overflow: 'hidden', marginBottom: 12 },
  titrationStep: { flex: 1, minWidth: 80, alignItems: 'center', gap: 8, paddingVertical: 12, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e9f0' },
  titrationStepDone: { backgroundColor: '#f0fdf4', borderColor: '#16a34a' },
  titrationStepActive: { backgroundColor: '#fff', borderColor: '#16a34a', borderWidth: 2 },
  titrationStepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#e4e9f0', justifyContent: 'center', alignItems: 'center' },
  titrationStepNumDone: { backgroundColor: '#16a34a' },
  titrationStepNumActive: { backgroundColor: '#16a34a' },
  titrationStepInfo: { alignItems: 'center' },
  titrationWeek: { fontSize: 11, color: '#71717a' },
  titrationDose: { fontSize: 13, fontWeight: '600', color: '#18181b' },
  titrationNote: { fontSize: 12, color: '#71717a', textAlign: 'center' },
  configCard: { padding: 16 },
  invalidDate: { fontSize: 12, color: '#ef4444', fontWeight: '600' },
  medicalNote: { fontSize: 11.5, color: '#71717a', lineHeight: 16 },
  holdRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  holdTitle: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  holdDesc: { fontSize: 11.5, color: '#71717a', marginTop: 2, lineHeight: 16 },
  holdHint: { fontSize: 11.5, color: '#9a3412', lineHeight: 16 },
  holdHintOk: { fontSize: 11.5, color: '#166534', lineHeight: 16, fontWeight: '600' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b', marginBottom: 16 },
  formRow: { flexDirection: 'row', gap: 12 },
  frequencySelector: { flex: 1 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  freqOptions: { flexDirection: 'row', gap: 8 },
  freqOpt: { flex: 1, padding: 12, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 8, alignItems: 'center' },
  freqOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  freqOptLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  freqOptLabelSelected: { color: '#16a34a' },
  daySelector: { flex: 1 },
  dayOptions: { flexDirection: 'row', gap: 6 },
  dayOpt: { flex: 1, padding: 10, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 8, alignItems: 'center' },
  dayOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  dayOptLabel: { fontSize: 12, fontWeight: '600', color: '#3f3f46' },
  dayOptLabelSelected: { color: '#16a34a' },
  previewCard: { padding: 16 },
  previewHeader: { marginBottom: 12 },
  previewList: { gap: 8 },
  previewItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#eef2f7' },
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