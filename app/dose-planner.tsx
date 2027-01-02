'use client';

import { useState, useEffect, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, ScreenHeader, AppAlert, DateField, TimeField, Switch, AppIcon, ToneIcon } from '@/components/ui';
import { formatDateOnly, formatDose, frequencyLabel, titrationStepLabel, generateId, maskDateInput, parseDateInput, parseJson } from '@/utils/format';
import {
  normalizeSteps,
  doseAtTime,
  intervalDaysFor,
  stepStartDays,
  titrationIndexAtTime,
  isIntervalBelowMinimum,
  normalizeCustomDoseHold,
  customHoldDoseSequence,
  resumedTitrationDose,
} from '@/utils/dosing';
import { dosageAlerts, stockCoverage } from '@/utils/inventory';
import { PHASE_DOSE_NOTICE, isFreePlanPhase, normalizePhase } from '@/utils/treatmentPhase';
import { dateKey, monthLabel, monthMatrix, parseDateKey } from '@/utils/dailyLog';
import { useActiveMedication, useUserMedications, useInjections, useGenerateInjectionSchedule, useCreateInjection, useDeleteInjection, useUpdateUserMedication, useUpdateInjection, useInventory } from '@/hooks';
import { themed, useTheme } from '@/theme';

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDoseValue(text: string): number {
  return parseFloat(String(text).replace(',', '.'));
}

function doseInputValue(value: number): string {
  return String(value).replace('.', ',');
}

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
  const { data: inventory = [] } = useInventory(selectedMed?.id ?? activeMed?.id);
  const medPhase = normalizePhase(selectedMed?.phase);
  const freePlan = isFreePlanPhase(medPhase);
  const isOffPhase = medPhase === 'off';
  const [holdDose, setHoldDose] = useState(!!selectedMed?.holdDose);
  const [customDoseText, setCustomDoseText] = useState(
    selectedMed?.customDose != null ? doseInputValue(selectedMed.customDose) : ''
  );
  const [customCountText, setCustomCountText] = useState(
    selectedMed?.customDoseCount != null ? String(selectedMed.customDoseCount) : ''
  );
  const [horizon, setHorizon] = useState<'12w' | 'stage' | 'custom'>('12w');
  const [stepShift, setStepShift] = useState(0);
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

  // Dose personalizada salva no tratamento: recarrega ao trocar de medicamento.
  useEffect(() => {
    setCustomDoseText(selectedMed?.customDose != null ? doseInputValue(selectedMed.customDose) : '');
    setCustomCountText(selectedMed?.customDoseCount != null ? String(selectedMed.customDoseCount) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMed?.id]);

  useEffect(() => {
    if (selectedMed) {
      setFormData(prev => ({
        ...prev,
        frequency: selectedMed.frequency === 'daily' ? 'daily' : 'weekly',
        injectionDay: selectedMed.injectionDay || 0,
        injectionTime: selectedMed.injectionTime || '09:00',
        dose: doseInputValue(selectedMed.currentDose),
        intervalDays: selectedMed.intervalDays ?? null,
      }));
    }
  }, [selectedMed]);

  /**
   * Prévia calculada a partir do formulário atual.
   * Antes ela era gerada dentro do onChangeText, então lia o estado ANTERIOR
   * e mostrava uma dose atrasada em relação ao que estava digitado.
   */
  const titrationSteps = useMemo(
    () => normalizeSteps(parseJson<any[]>(selectedMed?.titrationSchedule, [])),
    [selectedMed]
  );

  // Etapa derivada das doses realmente aplicadas (não só do calendário).
  const administeredDoses = useMemo(
    () =>
      injections
        .filter((injection) => injection.status === 'administered')
        .sort(
          (a, b) =>
            (a.administeredAt ?? a.scheduledAt) - (b.administeredAt ?? b.scheduledAt)
        ),
    [injections]
  );
  const derivedStep = useMemo(() => {
    if (titrationSteps.length === 0 || administeredDoses.length === 0 || !selectedMed || normalizePhase(selectedMed.phase) !== 'titration') return 0;
    const last = administeredDoses[administeredDoses.length - 1];
    const at = last.administeredAt ?? last.scheduledAt;
    return Math.max(
      0,
      Math.min(
        titrationSteps.length - 1,
        titrationIndexAtTime(titrationSteps, selectedMed.startDate, at)
      )
    );
  }, [titrationSteps, administeredDoses, selectedMed]);
  const effectiveStep = Math.max(
    0,
    Math.min(titrationSteps.length > 0 ? titrationSteps.length - 1 : 0, derivedStep + stepShift)
  );

  // Etapas deslocadas para a etapa efetiva começar no início do agendamento.
  const effectiveSteps = useMemo(() => {
    if (titrationSteps.length === 0 || medPhase !== 'titration') return [];
    const base = stepStartDays(titrationSteps[effectiveStep]);
    return titrationSteps.slice(effectiveStep).map((step) => {
      const offset = stepStartDays(step) - base;
      return offset % 7 === 0
        ? { week: 1 + offset / 7, dose: step.dose }
        : { day: 1 + offset, dose: step.dose };
    });
  }, [titrationSteps, effectiveStep, medPhase]);

  // Dose personalizada por N aplicações (opcional, só na fase de titulação).
  const customDoseFilled = customDoseText.trim() !== '';
  const customCountFilled = customCountText.trim() !== '';
  const parsedCustomDose = parseDoseValue(customDoseText);
  const parsedCustomCount = customCountText.trim() ? Number.parseInt(customCountText, 10) : NaN;
  const customPlan = normalizeCustomDoseHold(parsedCustomDose, parsedCustomCount);
  const customPlanActive = medPhase === 'titration' && !holdDose && customPlan != null;
  const customPlanIncomplete = (customDoseFilled || customCountFilled) && customPlan == null;
  const customDoseValue = customPlan?.dose ?? null;
  const customCountValue = customPlan?.count ?? null;
  const resumedDose =
    customPlanActive && customDoseValue != null
      ? resumedTitrationDose(effectiveSteps, customDoseValue)
      : null;

  const preview = useMemo(() => {
    if (!selectedMed) return { schedule: [] as { date: number; dose: number }[], invalidEnd: false };

    const { frequency, injectionDay, injectionTime, dose, startDate, endDate, intervalDays } = formData;
    const [hour, minute] = (injectionTime || '09:00').split(':').map(Number);
    const start = new Date(startDate);
    start.setHours(Number.isFinite(hour) ? hour : 9, Number.isFinite(minute) ? minute : 0, 0, 0);

    const customEndMs = endDate ? parseDateInput(endDate) : null;
    const invalidEnd = horizon === 'custom' && !!endDate && customEndMs == null;
    let end: Date;
    if (horizon === 'custom' && customEndMs != null) {
      end = new Date(customEndMs);
    } else if (horizon === 'stage' && effectiveSteps.length > 1) {
      const nextOffset = stepStartDays(effectiveSteps[1]);
      end = new Date(start.getTime() + Math.max(0, nextOffset - 1) * DAY_MS);
    } else {
      end = new Date(start.getTime() + 84 * DAY_MS);
    }

    let current = new Date(start);
    const dates: number[] = [];
    const steps = holdDose ? [] : effectiveSteps;
    const fallback = parseDoseValue(dose) || 0;
    const stepDays = intervalDaysFor(frequency, intervalDays);
    let guard = 0;

    while (current <= end && dates.length < 200 && guard++ < 800) {
      if (frequency === 'weekly' && stepDays === 7) {
        if (injectionDay !== undefined && current.getDay() !== injectionDay) {
          current.setDate(current.getDate() + 1);
          continue;
        }
        dates.push(current.getTime());
        current.setDate(current.getDate() + 7);
      } else if (stepDays > 0) {
        dates.push(current.getTime());
        current.setDate(current.getDate() + stepDays);
      } else {
        break;
      }
    }
    // Dose personalizada por N aplicações antes de retomar a titulação.
    const customDoses =
      customPlanActive && customDoseValue != null && customCountValue != null
        ? customHoldDoseSequence({
            dose: customDoseValue,
            count: customCountValue,
            totalApplications: dates.length,
            intervalDays: stepDays,
            steps: effectiveSteps,
            fallbackDose: fallback,
          })
        : null;
    const schedule = dates.map((date, index) => ({
      date,
      dose: customDoses
        ? customDoses[index] ?? fallback
        : doseAtTime(steps, start.getTime(), date, fallback),
    }));
    return { schedule, invalidEnd };
  }, [selectedMed, formData, holdDose, horizon, effectiveSteps, customPlanActive, customDoseValue, customCountValue]);

  const previewSchedule = preview.schedule;

  // Primeira mudança de dose prevista pela titulação (para avisar o usuário).
  const nextDoseChange = useMemo(() => {
    const first = previewSchedule[0]?.dose;
    return previewSchedule.find((item) => item.dose !== first) ?? null;
  }, [previewSchedule]);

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

  const effectiveInterval = intervalDaysFor(formData.frequency, formData.intervalDays);
  const minInterval = selectedMed?.minIntervalDays ?? null;
  const intervalTooShort = isIntervalBelowMinimum(effectiveInterval, minInterval);
  const existingPendingTimes = new Set(pendingInjections.map((injection) => injection.scheduledAt));
  const previewNew = previewSchedule.filter((item) => !existingPendingTimes.has(item.date));
  const previewDuplicates = previewSchedule.length - previewNew.length;
  const previewStock = stockCoverage(inventory, previewNew.map((item) => item.date), Date.now(), effectiveInterval);
  const previewDoseAlerts = dosageAlerts(
    inventory,
    previewNew.map((item) => ({ scheduledAt: item.date, dose: item.dose })),
    selectedMed?.doseUnit ?? 'mg'
  );
  const todayStart = parseDateKey(todayKey) ?? Date.now();
  const needsRetroactive = !!selectedMed && selectedMed.startDate < todayStart && administeredDoses.length === 0;

  const horizonEndMs = (): number | null => {
    if (horizon === 'custom') return parseDateInput(formData.endDate);
    if (horizon === 'stage' && effectiveSteps.length > 1) {
      return formData.startDate + Math.max(0, stepStartDays(effectiveSteps[1]) - 1) * DAY_MS;
    }
    return formData.startDate + 84 * DAY_MS;
  };

  // Marcos de mudança de dose da prévia (linha do tempo completa).
  const previewMilestones = useMemo(() => {
    if (previewSchedule.length === 0) return [];
    const blocks: { start: number; end: number; dose: number; count: number }[] = [];
    for (const item of previewSchedule) {
      const last = blocks[blocks.length - 1];
      if (last && last.dose === item.dose) {
        last.end = item.date;
        last.count += 1;
      } else {
        blocks.push({ start: item.date, end: item.date, dose: item.dose, count: 1 });
      }
    }
    return blocks;
  }, [previewSchedule]);

  const adjustStep = (delta: 1 | -1) => {
    if (titrationSteps.length === 0) return;
    const nextStep = Math.max(0, Math.min(titrationSteps.length - 1, derivedStep + stepShift + delta));
    const nextShift = nextStep - derivedStep;
    if (nextShift === stepShift) return;
    const nextDose = titrationSteps[nextStep].dose;
    AppAlert.alert(
      delta < 0 ? 'Adiar etapa da titulação' : 'Antecipar etapa da titulação',
      `A prévia e os próximos agendamentos passarão a usar a etapa ${nextStep + 1} (${formatDose(nextDose, selectedMed?.doseUnit ?? 'mg')}). Doses já registradas não mudam. Confirmar?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar',
          onPress: () => setStepShift(nextShift),
        },
      ]
    );
  };

  const handleRetroactive = async () => {
    if (!selectedMed) return;
    try {
      const result = await generateSchedule.mutateAsync({
        userMedicationId: selectedMed.id,
        startDate: selectedMed.startDate,
        endDate: Date.now(),
        frequency: selectedMed.frequency,
        injectionDay: selectedMed.frequency === 'weekly' ? selectedMed.injectionDay ?? undefined : undefined,
        injectionTime: selectedMed.injectionTime ?? '09:00',
        dose: selectedMed.currentDose,
        doseUnit: selectedMed.doseUnit,
        titrationSteps: parseJson<any[]>(selectedMed.titrationSchedule, []),
        intervalDays: selectedMed.intervalDays,
        holdDose: !!selectedMed.holdDose,
        skipExisting: true,
      });
      const targetId = result.firstPendingId ?? pendingInjections[0]?.id;
      if (targetId) router.push(`/injection/${targetId}` as never);
      else AppAlert.alert('Sem doses pendentes', 'Não há doses previstas em aberto para registrar.');
    } catch (error) {
      AppAlert.alert('Erro ao gerar agenda', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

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
    const value = parseDoseValue(editingDose);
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

  /** Salva a dose personalizada no tratamento (ao sair do campo). */
  const persistCustomPlan = async () => {
    if (!selectedMed || medPhase !== 'titration') return;
    const empty = !customDoseFilled && !customCountFilled;
    const data = empty
      ? { customDose: null, customDoseCount: null }
      : customPlan
      ? { customDose: customPlan.dose, customDoseCount: customPlan.count }
      : null;
    if (!data) return; // preenchimento parcial ou inválido: não salva
    const savedDose = selectedMed.customDose ?? null;
    const savedCount = selectedMed.customDoseCount ?? null;
    if (data.customDose === savedDose && data.customDoseCount === savedCount) return;
    try {
      await updateMedication.mutateAsync({ id: selectedMed.id, data });
    } catch (error) {
      AppAlert.alert(
        'Não foi possível salvar a dose personalizada',
        error instanceof Error ? error.message : 'Tente novamente.'
      );
    }
  };

  const clearCustomPlan = async () => {
    setCustomDoseText('');
    setCustomCountText('');
    if (!selectedMed) return;
    try {
      await updateMedication.mutateAsync({
        id: selectedMed.id,
        data: { customDose: null, customDoseCount: null },
      });
    } catch (error) {
      AppAlert.alert(
        'Não foi possível limpar a dose personalizada',
        error instanceof Error ? error.message : 'Tente novamente.'
      );
    }
  };

  const handleGenerate = async () => {
    if (!selectedMed) return;
    if (isOffPhase) {
      AppAlert.alert('Tratamento encerrado', 'O agendamento de doses est\u00e1 pausado no p\u00f3s-tratamento. Reabra o tratamento em Ajustes para voltar a agendar.');
      return;
    }
    const endMs = horizonEndMs();
    if (horizon === 'custom') {
      if (formData.endDate && endMs == null) {
        AppAlert.alert('Data inválida', 'Use o formato dd/mm/aaaa, por exemplo 31/12/2026.');
        return;
      }
      if (endMs != null && endMs < formData.startDate) {
        AppAlert.alert('Data inválida', 'A data de fim precisa ser depois do início.');
        return;
      }
    }
    if (endMs != null && endMs < formData.startDate) {
      AppAlert.alert('Data inválida', 'A data de fim precisa ser depois do início.');
      return;
    }

    const withDose = parseDoseValue(formData.dose);
    if (formData.dose.trim() && (!Number.isFinite(withDose) || withDose <= 0)) {
      AppAlert.alert('Dose inválida', 'Digite um número, por exemplo 2,5.');
      return;
    }

    const run = async () => {
      try {
        // Garante que a dose personalizada digitada fica salva no tratamento mesmo
        // se o usuário tocar em Criar sem sair do campo antes.
        await persistCustomPlan();
        const result = await generateSchedule.mutateAsync({
          userMedicationId: selectedMed.id,
          startDate: formData.startDate,
          endDate: endMs ?? undefined,
          frequency: formData.frequency,
          injectionDay: formData.frequency === 'weekly' ? formData.injectionDay : undefined,
          injectionTime: formData.injectionTime,
          dose: Number.isFinite(withDose) && withDose > 0 ? withDose : undefined,
          doseUnit: selectedMed.doseUnit || 'mg',
          // effectiveSteps já está ancorado na data de início desta agenda,
          // igual à prévia (antes ia o plano cru, relativo ao início do tratamento).
          titrationSteps: medPhase === 'titration' ? effectiveSteps : [],
          intervalDays: formData.intervalDays,
          holdDose: medPhase === 'titration' ? holdDose : true,
          customDose: customPlanActive ? customDoseValue : undefined,
          customDoseCount: customPlanActive ? customCountValue : undefined,
          skipExisting: true,
        });
        const summary =
          `${result.created} dose(s) criada(s)` +
          (result.ignored ? `, ${result.ignored} ignorada(s) por já estarem agendadas` : '') +
          (result.updated ? `, ${result.updated} atualizada(s) para a dose planejada` : '') +
          '.';
        if (result.createdIds.length > 0) {
          AppAlert.alert('Agenda atualizada', summary, [
            {
              text: 'Desfazer',
              style: 'destructive',
              onPress: async () => {
                try {
                  for (const id of result.createdIds) {
                    await deleteInjection.mutateAsync(id);
                  }
                  AppAlert.alert('Desfeito', `${result.createdIds.length} dose(s) removida(s) da agenda.`);
                } catch (error) {
                  AppAlert.alert('Erro ao desfazer', error instanceof Error ? error.message : 'Tente novamente.');
                }
              },
            },
            { text: 'OK' },
          ]);
        } else {
          AppAlert.alert('Nada novo', summary);
        }
      } catch (error) {
        AppAlert.alert('Erro ao gerar agenda', error instanceof Error ? error.message : 'Tente novamente.');
      }
    };

    if (intervalTooShort) {
      AppAlert.alert(
        'Intervalo menor que o mínimo',
        `O intervalo escolhido (${effectiveInterval} dia(s)) é menor que o intervalo mínimo cadastrado para ${selectedMed.name} (${minInterval} dia(s)). Deseja continuar mesmo assim?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Continuar', onPress: () => { run(); } },
        ]
      );
      return;
    }
    await run();
  };

  const handleSingleAdd = async () => {
    if (isOffPhase) {
      AppAlert.alert('Tratamento encerrado', 'N\u00e3o \u00e9 poss\u00edvel adicionar doses no p\u00f3s-tratamento.');
      return;
    }
    if (!selectedMed || !formData.dose) {
      AppAlert.alert('Erro', 'Informe a dose');
      return;
    }
    const dose = parseDoseValue(formData.dose);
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
    <Card style={styles.configCard} tone="dose">
      <View style={styles.cardHeader}>
        <ToneIcon name="add-circle" tone="dose" boxSize={34} />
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
        onChangeText={(v) =>
          setFormData({ ...formData, dose: v.replace('.', ',').replace(/[^0-9,]/g, '') })
        }
        placeholder={`${selectedMed ? doseInputValue(selectedMed.currentDose) : ''} ${selectedMed?.doseUnit ?? ''}`.trim()}
        keyboardType="decimal-pad"
        helperText="Aceita 2,5 ou 2.5; exibido sempre com vírgula."
      />

      {medPhase === 'titration' && (
        <>
          <View style={styles.holdRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.holdTitle}>Manter a dose atual</Text>
              <Text style={styles.holdDesc}>Não aumenta com a titulação.</Text>
            </View>
            <Switch value={holdDose} onValueChange={toggleHoldDose} />
          </View>

          {!holdDose && (
            <View style={styles.customDoseBox}>
              <View style={styles.customDoseHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.holdTitle}>Dose personalizada por algumas aplicações</Text>
                  <Text style={styles.holdDesc}>
                    Escolha a dose e quantas aplicações usar nela antes de retomar a titulação.
                  </Text>
                </View>
                {(customDoseFilled || customCountFilled) && (
                  <Button variant="ghost" size="small" onPress={clearCustomPlan}>
                    Limpar
                  </Button>
                )}
              </View>

              <View style={styles.customDoseRow}>
                <Input
                  label={`Dose (${selectedMed?.doseUnit ?? 'mg'})`}
                  value={customDoseText}
                  onChangeText={(v) =>
                    setCustomDoseText(v.replace('.', ',').replace(/[^0-9,]/g, ''))
                  }
                  onBlur={persistCustomPlan}
                  placeholder={selectedMed ? doseInputValue(selectedMed.currentDose) : '0,5'}
                  keyboardType="decimal-pad"
                  style={{ flex: 1 }}
                />
                <Input
                  label="aplicações"
                  value={customCountText}
                  onChangeText={(v) => setCustomCountText(v.replace(/[^0-9]/g, '').slice(0, 3))}
                  onBlur={persistCustomPlan}
                  placeholder="4"
                  keyboardType="number-pad"
                  style={{ flex: 1 }}
                />
              </View>

              {customPlanIncomplete ? (
                <Text style={styles.customDoseWarn}>
                  Preencha a dose (maior que zero) e a quantidade de aplicações (1 ou mais) para usar
                  esta opção.
                </Text>
              ) : customPlanActive && customDoseValue != null && customCountValue != null ? (
                <Text style={styles.customDoseOk}>
                  {customCountValue} {customCountValue === 1 ? 'aplicação' : 'aplicações'} em{' '}
                  {formatDose(customDoseValue, selectedMed?.doseUnit ?? 'mg')}
                  {resumedDose != null
                    ? `; depois a titulação segue em ${formatDose(resumedDose, selectedMed?.doseUnit ?? 'mg')}.`
                    : '; depois volta à dose base.'}{' '}
                  A prévia já mostra o resultado; toque em Criar para aplicar à agenda.
                </Text>
              ) : (
                <Text style={styles.customDoseHint}>
                  Opcional. Ex.: 0,5 mg por 4 aplicações; depois segue a titulação. Deixe em branco
                  para não usar.
                </Text>
              )}
            </View>
          )}
        </>
      )}
      {medPhase === 'titration' && !holdDose && nextDoseChange && (
        <View style={styles.titrationInfo}>
          <Ionicons name="information-circle" size={16} color="#0369a1" />
          <Text style={styles.titrationInfoText}>
            {customPlanActive && customCountValue != null && customDoseValue != null
              ? `Depois de ${customCountValue} ${
                  customCountValue === 1 ? 'aplicação' : 'aplicações'
                } em ${formatDose(
                  customDoseValue,
                  selectedMed?.doseUnit ?? 'mg'
                )}, a dose passa para ${formatDose(
                  nextDoseChange.dose,
                  selectedMed?.doseUnit ?? 'mg'
                )} em ${formatDateOnly(nextDoseChange.date)}.`
              : `A titulação aumentará para ${formatDose(
                  nextDoseChange.dose,
                  selectedMed?.doseUnit ?? 'mg'
                )} em ${formatDateOnly(nextDoseChange.date)}.`}
          </Text>
        </View>
      )}
      {holdDose && (
        <Text style={styles.holdHintOk}>
          Doses fixas em {formatDose(baseDose, selectedMed?.doseUnit ?? 'mg')}.
        </Text>
      )}

      <Text style={styles.fieldLabel}>Horizonte</Text>
      <View style={styles.dayOptions}>
        {([
          ['12w', 'Próximas 12 semanas'],
          ['stage', 'Fim da etapa'],
          ['custom', 'Data final'],
        ] as const).map(([mode, label]) => (
          <TouchableOpacity
            key={mode}
            style={[styles.dayOpt, styles.intervalOpt, horizon === mode && styles.dayOptSelected]}
            onPress={() => setHorizon(mode)}
            accessibilityRole="button"
            accessibilityState={{ selected: horizon === mode }}
          >
            <Text style={[styles.dayOptLabel, horizon === mode && styles.dayOptLabelActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.formRow}>
        <DateField
          label="Início"
          value={formData.startDate}
          onChange={(ms) => setFormData({ ...formData, startDate: ms })}
          style={{ flex: 1 }}
        />
        {horizon === 'custom' && (
          <Input
            label="Fim"
            value={formData.endDate}
            onChangeText={(v) => setFormData({ ...formData, endDate: maskDateInput(v) })}
            placeholder="dd/mm/aaaa"
            keyboardType="numeric"
            style={{ flex: 1 }}
          />
        )}
      </View>
      {horizon === 'stage' && effectiveSteps.length <= 1 && (
        <Text style={styles.holdHint}>Sem próxima etapa de titulação; usando 12 semanas.</Text>
      )}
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
      {intervalTooShort && (
        <View style={styles.warnBox}>
          <Ionicons name="alert-circle" size={16} color="#b45309" />
          <Text style={styles.warnText}>
            Intervalo de {effectiveInterval} dia(s) é menor que o mínimo cadastrado para {selectedMed?.name} ({minInterval} dia(s)). Será pedida confirmação ao criar.
          </Text>
        </View>
      )}
    </Card>
  );

  const previewCard = (
    <Card style={styles.previewCard} tone="goal">
      <View style={styles.cardHeader}>
        <ToneIcon name="eye" tone="goal" boxSize={34} />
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
        {previewNew.length > 0 && (
          <Badge variant="success" size="small">
            {formatDateOnly(previewNew[0].date)}
          </Badge>
        )}
      </View>

      {previewSchedule.length > 0 ? (
        <>
          <View style={styles.timeline}>
            {previewMilestones.map((block, idx) => (
              <View key={`${block.start}-${idx}`} style={styles.timelineRow}>
                <View style={styles.timelineRail}>
                  <View style={styles.timelineDot} />
                  {idx < previewMilestones.length - 1 && <View style={styles.timelineLine} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.timelineDose}>
                    {formatDose(block.dose, selectedMed?.doseUnit ?? 'mg')}
                  </Text>
                  <Text style={styles.timelineDates}>
                    {block.count === 1
                      ? formatDateOnly(block.start)
                      : `${formatDateOnly(block.start)} até ${formatDateOnly(block.end)}`}
                    {` · ${block.count} dose${block.count > 1 ? 's' : ''}`}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          {previewDuplicates > 0 && (
            <Text style={styles.previewMore}>
              {customPlanActive
                ? `${previewDuplicates} dose(s) já agendada(s): as que mudam de dose serão atualizadas ao criar.`
                : `${previewDuplicates} dose(s) já agendada(s) serão ignoradas (não duplicam).`}
            </Text>
          )}

          {previewStock.missing > 0 && (
            <View style={styles.warnBox}>
              <Ionicons name="alert-circle" size={16} color="#b45309" />
              <Text style={styles.warnText}>
                Estoque insuficiente para {previewStock.missing} das {previewStock.pendingCount} dose(s) previstas
                {previewStock.until
                  ? ` (dura até ~${new Date(previewStock.until).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})`
                  : ''}
                .
              </Text>
            </View>
          )}
          {previewDoseAlerts.length > 0 && (
            <View style={styles.warnBox}>
              <Ionicons name="alert-circle" size={16} color="#b45309" />
              <Text style={styles.warnText}>{previewDoseAlerts[0].message}</Text>
            </View>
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
          disabled={isOffPhase}
          style={{ flex: 1 }}
        >
          <Ionicons name="calendar-outline" size={16} color="#fff" />
          <Text> Criar ({previewNew.length})</Text>
        </Button>
        <Button variant="outline" size="small" onPress={handleSingleAdd} disabled={isOffPhase}>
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

      {!isOffPhase && needsRetroactive && selectedMed && (
        <Card style={styles.retroCard} tone="effect">
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.retroTitle}>Tratamento começou em {formatDateOnly(selectedMed.startDate)}</Text>
            <Text style={styles.retroText}>
              Ainda não há dose registrada. Sugestão: gere as doses previstas desde o início e registre a mais antiga antes de agendar as próximas.
            </Text>
          </View>
          <Button variant="outline" size="small" onPress={handleRetroactive} loading={generateSchedule.isPending}>
            Registrar dose retroativa
          </Button>
        </Card>
      )}

      {userMeds.length > 1 && (
        <Card style={styles.medSelector} tone="calendar">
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

      {titrationSteps.length > 0 && medPhase === 'titration' && (
        <Card style={styles.titrationCard} tone="dose">
          <View style={styles.cardHeader}>
            <ToneIcon name="git-branch" tone="dose" boxSize={34} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Titulação</Text>
              <Text style={styles.cardHint}>
                Etapa {effectiveStep + 1} de {titrationSteps.length} derivada das doses aplicadas
                {stepShift !== 0 ? ` · ajustada manualmente (${stepShift > 0 ? '+' : ''}${stepShift})` : ''}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Button variant="outline" size="small" onPress={() => adjustStep(-1)} disabled={effectiveStep <= 0}>
                Adiar
              </Button>
              <Button
                variant="outline"
                size="small"
                onPress={() => adjustStep(1)}
                disabled={effectiveStep >= titrationSteps.length - 1}
              >
                Antecipar
              </Button>
            </View>
          </View>
          <View style={styles.stepsRow}>
            {titrationSteps.map((step: any, idx: number) => {
              const current = idx === effectiveStep;
              const done = idx < effectiveStep;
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

      {isOffPhase && (
        <Card style={styles.retroCard} tone="calendar">
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.retroTitle}>Tratamento encerrado / pós-tratamento</Text>
            <Text style={styles.retroText}>O agendamento de doses está pausado. Peso, medidas, composição, alimentação e diário continuam ativos. Para retomar, altere a fase em Ajustes.</Text>
          </View>
        </Card>
      )}
      {freePlan && (
        <Card style={styles.titrationCard} tone="goal">
          <View style={styles.rowTitle}>
            <ToneIcon name="options" tone="goal" boxSize={34} />
            <Text style={[styles.cardTitle, { flex: 1 }]}>
              Plano livre · {medPhase === 'maintenance' ? 'Manutenção' : 'Redução'}
            </Text>
          </View>
          <Text style={styles.retroText}>A agenda usa a dose e o intervalo escolhidos por você, sem titulação automática. {PHASE_DOSE_NOTICE}</Text>
        </Card>
      )}

      <View style={[styles.columns, wide && styles.columnsWide]}>
        <View style={[styles.column, wide && styles.columnWide]}>{configCard}</View>
        <View style={[styles.column, wide && styles.columnWide]}>{previewCard}</View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.rowTitle}>
            <ToneIcon name="calendar" tone="calendar" />
            <Text style={styles.sectionTitle}>Agendadas</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/injections')} accessibilityRole="button">
            <Text style={styles.linkText}>Ver todas</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.agendaRow, wide && styles.agendaRowWide]}>
          <Card style={[styles.calendarCard, wide && styles.halfCard]} tone="calendar">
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
                    accessibilityLabel={`${key}${hasDoses ? ', com aplicação agendada' : ''}`}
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

        <Card style={[styles.dayCard, wide && styles.halfCard]} tone="dose">
          <View style={styles.cardHeader}>
            <ToneIcon name="time" tone="dose" boxSize={32} size={16} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{dayTitle(selectedDay)}</Text>
              <Text style={styles.cardHint}>
                {dayInjections.length === 0
                  ? 'Nenhuma aplicação neste dia'
                  : `${dayInjections.length} aplicação${dayInjections.length > 1 ? 'ões' : ''}`}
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
                        accessibilityLabel="Excluir aplicação agendada"
                        onPress={() =>
                          AppAlert.alert('Excluir', 'Remover esta aplicação agendada?', [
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
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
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
  customDoseBox: {
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  customDoseHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  customDoseRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  customDoseHint: { fontSize: 11, color: '#71717a', lineHeight: 16 },
  customDoseOk: { fontSize: 11.5, color: '#166534', fontWeight: '600', lineHeight: 16 },
  customDoseWarn: { fontSize: 11.5, color: '#b45309', fontWeight: '600', lineHeight: 16 },
  holdHint: { fontSize: 11.5, color: '#9a3412', lineHeight: 16 },
  titrationInfo: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#e0f2fe', borderRadius: 14, padding: 12 },
  titrationInfoText: { flex: 1, fontSize: 12.5, color: '#075985', fontWeight: '600', lineHeight: 18 },
  warnBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#fff7ed', borderRadius: 14, padding: 12 },
  warnText: { flex: 1, fontSize: 12, color: '#9a3412', lineHeight: 17 },
  timeline: { gap: 0 },
  timelineRow: { flexDirection: 'row', gap: 10 },
  timelineRail: { width: 16, alignItems: 'center' },
  timelineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#0284c7', marginTop: 4 },
  timelineLine: { width: 2, flex: 1, backgroundColor: '#bae6fd', marginTop: 2, marginBottom: -4 },
  timelineDose: { fontSize: 14, fontWeight: '700', color: '#171717' },
  timelineDates: { fontSize: 12, color: '#737373', marginBottom: 10 },
  retroCard: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  retroTitle: { fontSize: 14, fontWeight: '700', color: '#075985' },
  retroText: { fontSize: 12.5, color: '#0c4a6e', lineHeight: 18 },
  holdHintOk: { fontSize: 11.5, color: '#166534', lineHeight: 16, fontWeight: '600' },
  invalidDate: { fontSize: 11.5, color: '#ef4444', fontWeight: '600' },
  formRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  fieldLabelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  fieldLabel: { fontSize: 12.5, fontWeight: '700', color: '#525252', letterSpacing: 0 },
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
