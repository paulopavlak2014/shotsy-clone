'use client';

import { useState, useEffect, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, ScreenHeader, AppAlert, DateField, TimeField, Switch, AppIcon } from '@/components/ui';
import { formatDateOnly, formatDose, frequencyLabel, titrationStepLabel, generateId, maskDateInput, parseDateInput, parseJson } from '@/utils/format';
import { normalizeSteps, doseAtTime, intervalDaysFor } from '@/utils/dosing';
import { dateKey, monthLabel, monthMatrix } from '@/utils/dailyLog';
import { useActiveMedication, useUserMedications, useInjections, useGenerateInjectionSchedule, useCreateInjection, useDeleteInjection, useUpdateUserMedication, useUpdateInjection } from '@/hooks';
import { themed, useTheme } from '@/theme';

const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** Primeira letra maiúscula, sem capitalizar as preposições. */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "13/12 · sábado" a partir de YYYY-MM-DD. */
function dayTitle(key: string): string {
  const date = new Date(`${key}T12:00:00`);
  if (Number.isNaN(date.getTime())) return key;
  return capitalize(
    date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', weekday: 'long' })
  );
}

export default function DosePlannerScreen() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: userMeds = [] } = useUserMedications();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const generateSchedule = useGenerateInjectionSchedule();
  const createInjection = useCreateInjection();
  const deleteInjection = useDeleteInjection();
  const updateInjection = useUpdateInjection();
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

  const titrationSteps = useMemo(
    () => normalizeSteps(parseJson<any[]>(selectedMed?.titrationSchedule, [])),
    [selectedMed]
  );

  const pendingInjections = useMemo(
    () =>
      injections
        .filter((injection) => injection.status === 'pending')
        .sort((a, b) => a.scheduledAt - b.scheduledAt),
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

  // Na primeira carga, abre o mês/dia da próxima injeção agendada.
  useEffect(() => {
    if (initialized || pendingInjections.length === 0) return;
    const next =
      pendingInjections.find((injection) => injection.scheduledAt >= Date.now()) ?? pendingInjections[0];
    const date = new Date(next.scheduledAt);
    setSelectedDay(dateKey(next.scheduledAt));
    setCursor({ year: date.getFullYear(), month: date.getMonth() });
    setInitialized(true);
  }, [pendingInjections, initialized]);

  const monthCount = useMemo(() => {
    const prefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;
    return pendingInjections.filter((injection) => dateKey(injection.scheduledAt).startsWith(prefix)).length;
  }, [pendingInjections, cursor]);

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
        <AppIcon name="calendar" size={44} />
        <Text style={styles.emptyTitle}>Nenhum medicamento configurado</Text>
        <Text style={styles.emptyDesc}>Adicione um medicamento em Ajustes primeiro</Text>
        <Button variant="primary" onPress={() => router.push('/settings')}>
          Ir para Ajustes
        </Button>
      </View>
    );
  }

  const baseDose =
    parseFloat(String(formData.dose).replace(',', '.')) || selectedMed?.currentDose || 0;
  const doseRange = previewSchedule.length
    ? previewSchedule[0].dose === previewSchedule[previewSchedule.length - 1].dose
      ? formatDose(previewSchedule[0].dose, selectedMed?.doseUnit ?? 'mg')
      : `${formatDose(previewSchedule[0].dose, selectedMed?.doseUnit ?? 'mg')} → ${formatDose(
          previewSchedule[previewSchedule.length - 1].dose,
          selectedMed?.doseUnit ?? 'mg'
        )}`
    : null;

  const configCard = (
    <Card style={styles.configCard}>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Novo agendamento</Text>
          {selectedMed ? (
            <Text style={styles.cardHint}>
              {selectedMed.name} · {formatDose(baseDose, selectedMed.doseUnit)}
            </Text>
          ) : null}
        </View>
      </View>

      <Input
        label="Dose base"
        value={formData.dose}
        onChangeText={v => setFormData({ ...formData, dose: v })}
        placeholder={`${selectedMed?.currentDose ?? ''} ${selectedMed?.doseUnit ?? ''}`.trim()}
        keyboardType="decimal-pad"
      />

      <View style={styles.holdRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.holdTitle}>Manter a dose atual</Text>
          <Text style={styles.holdDesc}>Não aumenta com a titulação.</Text>
        </View>
        <Switch value={holdDose} onValueChange={toggleHoldDose} />
      </View>

      {!holdDose && nextDoseChange && (
        <Text style={styles.holdHint}>
          A titulação aumentaria para {formatDose(nextDoseChange.dose, selectedMed?.doseUnit ?? 'mg')} em{' '}
          {formatDateOnly(nextDoseChange.date)}.
        </Text>
      )}
      {holdDose && (
        <Text style={styles.holdHintOk}>
          Doses fixas em {formatDose(baseDose, selectedMed?.doseUnit ?? 'mg')}.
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

      <View style={styles.fieldLabelRow}>
        <Text style={styles.fieldLabel}>Frequência</Text>
        <Text style={styles.fieldLabel}>Horário</Text>
      </View>
      <View style={styles.formRow}>
        <View style={styles.segmented}>
          {(['weekly', 'daily'] as const).map(opt => (
            <TouchableOpacity
              key={opt}
              style={[styles.segment, formData.frequency === opt && styles.segmentActive]}
              onPress={() => setFormData({ ...formData, frequency: opt })}
              accessibilityRole="button"
              accessibilityState={{ selected: formData.frequency === opt }}
            >
              <Text style={[styles.segmentLabel, formData.frequency === opt && styles.segmentLabelActive]}>
                {frequencyLabel(opt)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ flex: 1 }}>
          <TimeField
            value={formData.injectionTime}
            onChange={(time) => setFormData({ ...formData, injectionTime: time })}
            step={30}
          />
        </View>
      </View>

      {formData.frequency === 'weekly' && (
        <>
          <Text style={styles.fieldLabel}>Dia da semana</Text>
          <View style={styles.dayOptions}>
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day, idx) => (
              <TouchableOpacity
                key={idx}
                style={[styles.dayOpt, formData.injectionDay === idx && styles.dayOptSelected]}
                onPress={() => setFormData({ ...formData, injectionDay: idx })}
                accessibilityRole="button"
                accessibilityState={{ selected: formData.injectionDay === idx }}
              >
                <Text style={[styles.dayOptLabel, formData.injectionDay === idx && styles.dayOptLabelActive]}>
                  {day}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      <Text style={styles.fieldLabel}>Intervalo entre aplicações</Text>
      <View style={styles.dayOptions}>
        <TouchableOpacity
          style={[styles.dayOpt, styles.intervalOpt, formData.intervalDays == null && styles.dayOptSelected]}
          onPress={() => setFormData({ ...formData, intervalDays: null })}
          accessibilityRole="button"
          accessibilityState={{ selected: formData.intervalDays == null }}
        >
          <Text style={[styles.dayOptLabel, formData.intervalDays == null && styles.dayOptLabelActive]}>
            Padrão
          </Text>
        </TouchableOpacity>
        {[5, 7, 10, 14, 15, 30].map(dias => (
          <TouchableOpacity
            key={dias}
            style={[styles.dayOpt, styles.intervalOpt, formData.intervalDays === dias && styles.dayOptSelected]}
            onPress={() => setFormData({ ...formData, intervalDays: dias })}
            accessibilityRole="button"
            accessibilityState={{ selected: formData.intervalDays === dias }}
          >
            <Text style={[styles.dayOptLabel, formData.intervalDays === dias && styles.dayOptLabelActive]}>
              {dias}d
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </Card>
  );

  const previewCard = (
    <Card style={styles.previewCard}>
      <View style={styles.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Prévia</Text>
          <Text style={styles.cardHint}>
            {previewSchedule.length === 0
              ? 'Nenhuma dose no período'
              : `${previewSchedule.length} dose${previewSchedule.length > 1 ? 's' : ''}${
                  doseRange ? ` · ${doseRange}` : ''
                }`}
          </Text>
        </View>
        {previewSchedule.length > 0 && (
          <Badge variant="success" size="small">
            {formatDateOnly(previewSchedule[0].date)}
          </Badge>
        )}
      </View>

      {previewSchedule.length > 0 ? (
        <>
          <View style={[styles.previewGrid, wide && styles.previewGridWide]}>
            {previewSchedule.slice(0, 8).map((item, idx) => (
              <View key={idx} style={[styles.previewItem, wide && styles.previewItemWide]}>
                <View style={styles.previewDateWrap}>
                  <Text style={styles.previewDate}>{formatDateOnly(item.date)}</Text>
                  <Text style={styles.previewWeek}>{WEEKDAY_SHORT[new Date(item.date).getDay()]}</Text>
                </View>
                <Text style={styles.previewDose}>{formatDose(item.dose, selectedMed?.doseUnit ?? 'mg')}</Text>
              </View>
            ))}
          </View>
          {previewSchedule.length > 8 && (
            <Text style={styles.previewMore}>+ {previewSchedule.length - 8} doses no período</Text>
          )}
        </>
      ) : (
        <Text style={styles.previewEmpty}>Ajuste as datas e a frequência para ver as doses.</Text>
      )}

      <View style={styles.previewActions}>
        <Button
          variant="primary"
          onPress={handleGenerate}
          loading={generateSchedule.isPending}
          style={{ flex: 1 }}
        >
          <Ionicons name="calendar-outline" size={16} color="#fff" />
          <Text> Criar ({previewSchedule.length})</Text>
        </Button>
        <Button variant="outline" size="small" onPress={handleSingleAdd}>
          <Ionicons name="add" size={16} color="#0284c7" />
          <Text> Única</Text>
        </Button>
      </View>
    </Card>
  );

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader title="Planejador de doses" subtitle="Monte a agenda e veja a prévia antes de salvar" />

      <Text style={styles.medicalNote}>
        Ferramenta de organização pessoal. Não substitui orientação médica.
      </Text>

      {userMeds.length > 1 && (
        <Card style={styles.medSelector}>
          <Text style={styles.fieldLabel}>Medicamento</Text>
          <View style={styles.medOptions}>
            {userMeds.map(med => {
              const active = selectedMed?.id === med.id;
              return (
                <TouchableOpacity
                  key={med.id}
                  style={[styles.medChip, active && styles.medChipActive]}
                  onPress={() => setSelectedMed(med)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <AppIcon name="medkit" size={14} color={active ? '#166534' : '#71717a'} />
                  <Text style={[styles.medChipText, active && styles.medChipTextActive]}>
                    {med.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>
      )}

      {titrationSteps.length > 0 && (
        <Card style={styles.titrationCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Titulação</Text>
            <Text style={styles.cardHint}>
              Etapa {(selectedMed?.titrationStep ?? 0) + 1} de {titrationSteps.length}
            </Text>
          </View>
          <View style={styles.stepsRow}>
            {titrationSteps.map((step: any, idx: number) => {
              const current = idx === (selectedMed?.titrationStep ?? 0);
              const done = idx < (selectedMed?.titrationStep ?? 0);
              return (
                <View key={idx} style={[styles.step, done && styles.stepDone, current && styles.stepCurrent]}>
                  <Text style={[styles.stepDose, (done || current) && styles.stepDoseActive]}>
                    {formatDose(step.dose, selectedMed?.doseUnit ?? 'mg')}
                  </Text>
                  <Text style={styles.stepWeek} numberOfLines={1}>
                    {titrationStepLabel(step)}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>
      )}

      <View style={[styles.columns, wide && styles.columnsWide]}>
        <View style={[styles.column, wide && styles.columnWide]}>{configCard}</View>
        <View style={[styles.column, wide && styles.columnWide]}>{previewCard}</View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Agendadas</Text>
          <TouchableOpacity onPress={() => router.push('/injections')} accessibilityRole="button">
            <Text style={styles.linkText}>Ver todas</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.agendaRow, wide && styles.agendaRowWide]}>
          <Card style={[styles.calendarCard, wide && styles.halfCard]}>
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
              <Text key={`${day}-${index}`} style={styles.weekday}>
                {day}
              </Text>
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
                    <Text style={[styles.dayText, isSelected && styles.dayTextSelected]}>
                      {Number(key.slice(8))}
                    </Text>
                    {hasDoses && <View style={[styles.dayDot, isSelected && styles.dayDotSelected]} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </Card>

        <Card style={[styles.dayCard, wide && styles.halfCard]}>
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
                if (editingId === inj.id) {
                  return (
                    <View key={inj.id} style={styles.dayEditRow}>
                      <Text style={styles.dayTime}>{time}</Text>
                      <Input
                        value={editingDose}
                        onChangeText={setEditingDose}
                        keyboardType="decimal-pad"
                        style={{ flex: 1 }}
                      />
                      <Button
                        variant="primary"
                        size="small"
                        onPress={() => saveDose(inj)}
                        loading={updateInjection.isPending}
                      >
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
                    <View style={styles.scheduledActions}>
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
                        accessibilityLabel="Excluir injeção agendada"
                        onPress={() =>
                          AppAlert.alert('Excluir', 'Remover esta injeção agendada?', [
                            { text: 'Cancelar', style: 'cancel' },
                            {
                              text: 'Excluir',
                              style: 'destructive',
                              onPress: () => deleteInjection.mutate(inj.id),
                            },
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
        </View>
      </View>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 40, gap: 14 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#f2f5f9' },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center', marginBottom: 24 },
  medicalNote: { fontSize: 11.5, color: '#71717a', lineHeight: 16 },
  medSelector: { padding: 12, gap: 8 },
  medOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  medChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    backgroundColor: '#fff',
  },
  medChipActive: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  medChipText: { fontSize: 12.5, fontWeight: '600', color: '#52525b' },
  medChipTextActive: { color: '#166534' },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#18181b' },
  cardHint: { fontSize: 11.5, color: '#71717a', marginTop: 2 },
  titrationCard: { padding: 14, gap: 10 },
  stepsRow: { flexDirection: 'row', gap: 6 },
  step: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    backgroundColor: '#fff',
    alignItems: 'center',
    gap: 1,
  },
  stepDone: { borderColor: '#bbf7d0', backgroundColor: '#f0fdf4' },
  stepCurrent: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  stepDose: { fontSize: 12, fontWeight: '700', color: '#71717a' },
  stepDoseActive: { color: '#166534' },
  stepWeek: { fontSize: 9, color: '#a1a1aa' },
  columns: { gap: 14 },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { gap: 14 },
  columnWide: { flex: 1 },
  configCard: { padding: 14, gap: 12 },
  holdRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  holdTitle: { fontSize: 13.5, fontWeight: '600', color: '#18181b' },
  holdDesc: { fontSize: 11, color: '#71717a', marginTop: 1 },
  holdHint: { fontSize: 11.5, color: '#9a3412', lineHeight: 16 },
  holdHintOk: { fontSize: 11.5, color: '#166534', lineHeight: 16, fontWeight: '600' },
  invalidDate: { fontSize: 11.5, color: '#ef4444', fontWeight: '600' },
  formRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  fieldLabelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.4 },
  segmented: { flexDirection: 'row', gap: 4, backgroundColor: '#eef2f7', padding: 4, borderRadius: 10 },
  segment: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8 },
  segmentActive: { backgroundColor: '#fff' },
  segmentLabel: { fontSize: 12.5, fontWeight: '600', color: '#71717a' },
  segmentLabelActive: { color: '#166534' },
  dayOptions: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },
  dayOpt: {
    flex: 1,
    minWidth: 40,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    backgroundColor: '#fff',
    alignItems: 'center',
  },
  dayOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  dayOptLabel: { fontSize: 11.5, fontWeight: '600', color: '#52525b' },
  dayOptLabelActive: { color: '#166534' },
  intervalOpt: { flex: 0, minWidth: 52 },
  previewCard: { padding: 14, gap: 10 },
  previewGrid: { gap: 0 },
  previewGridWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
  },
  previewItemWide: { width: '47%', flexGrow: 1 },
  previewDateWrap: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  previewDate: { fontSize: 12.5, fontWeight: '600', color: '#3f3f46' },
  previewWeek: { fontSize: 10, color: '#a1a1aa' },
  previewDose: { fontSize: 12.5, fontWeight: '700', color: '#18181b' },
  previewMore: { fontSize: 11.5, color: '#71717a', marginTop: 4 },
  previewEmpty: { fontSize: 12, color: '#71717a' },
  previewActions: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 2 },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: '#18181b' },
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
  agendaRow: { gap: 12 },
  agendaRowWide: { flexDirection: 'row', alignItems: 'flex-start' },
  halfCard: { width: '49%' },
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
  list: { gap: 8 },
  scheduledCard: { padding: 12 },
  scheduledRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scheduledDate: { alignItems: 'center', minWidth: 38 },
  scheduledDay: { fontSize: 20, fontWeight: '700', color: '#18181b' },
  scheduledMonth: { fontSize: 10.5, color: '#71717a', textTransform: 'uppercase' },
  scheduledInfo: { flex: 1 },
  scheduledTime: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  scheduledMeta: { fontSize: 12, color: '#71717a', marginTop: 1 },
  scheduledActions: { flexDirection: 'row', gap: 6 },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: { padding: 20, alignItems: 'center', gap: 4 },
  emptyText: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
});
