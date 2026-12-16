'use client';

import { useMemo, useState, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, Switch, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import appConfig from '../../app.json';
import { Card, Button, Input, Badge, AppAlert, DateField, TimeField, AppIcon, ToneIcon, medIconName, MED_ICON_CHOICES } from '@/components/ui';
import { formatDate, formatDateOnly, formatDose, frequencyLabel, generateId, parseJson, titrationStepLabel } from '@/utils/format';
import { useUserMedications, useMedications, useCreateUserMedication, useUpdateUserMedication, useDeleteUserMedication, useCreateMedication, useUpdateMedication, useDeleteMedication, useSettings, useUpdateSetting, useResetApp, useWeightEntries, useAllInjections, useAllSideEffects, useCreateWeightEntry, useCreateInjection, useCreateSideEffect, useDailyLogs, useFoodEntries, useCustomFoods, useSavedMeals, useFoodFavorites, useFoodPortions, useBodyMeasurements, useProgressPhotos, useSetTreatmentPhase, useInventory, UserMedicationWithInfo } from '@/hooks';
import { planStockReminder } from '@/utils/stockReminder';
import { PHASE_DOSE_NOTICE, TREATMENT_PHASES, normalizePhase, phaseLabel, type TreatmentPhase } from '@/utils/treatmentPhase';
import { useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { dailyLogs, foodEntries, customFoods, savedMeals, foodFavorites, foodPortions, bodyMeasurements, progressPhotos, treatmentPhaseHistory, vitalMedications } from '@/db/schema';
import { normalizeMedKind, parseMedTimes, vitalMedicationKindInfo } from '@/utils/vitalMedications';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import {
  scheduleInjectionReminder,
  cancelInjectionReminder,
  describeReminderState,
  notificationsSupported,
  syncVitalMedicationReminders,
  syncRoutineReminders,
  describeRoutineReminderState,
} from '@/services/notifications';
import { themed, useTheme } from '@/theme';
import { hashPin, isValidPin } from '@/utils/pin';
import { decryptBackup, encryptBackup, isEncryptedBackup } from '@/utils/encryptedBackup';
import { biometricsAvailable } from '@/services/biometrics';
import { AUTO_BACKUP_INTERVAL_DAYS, persistentStorageStatus, requestPersistentStorage, type PersistResult } from '@/utils/autoBackup';

const FREQUENCY_OPTIONS = [
  { value: 'weekly', label: 'Semanal' },
  { value: 'daily', label: 'Diária' },
];

const WEEK_DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const MED_COLORS = ['#16a34a', '#3b82f6', '#f97316', '#8b5cf6', '#ef4444', '#0d9488', '#db2777', '#65a30d'];

const MED_ICONS = MED_ICON_CHOICES.map((choice) => choice.emoji);

/**
 * Salva um arquivo gerado.
 * Na web `expo-file-system` não funciona: baixar via Blob era a única forma de
 * o backup sair do navegador (antes o botão sempre caía no alerta de erro).
 */
async function saveBackupFile(content: string, fileName: string, mimeType: string) {
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  const uri = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, content);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType, dialogTitle: 'Exportar backup' });
  }
}

interface TreatmentForm {
  medicationId: string;
  currentDose: string;
  doseUnit: string;
  frequency: string;
  injectionDay: number;
  injectionTime: string;
  /** Intervalo em dias entre aplicações (5, 7, 10, 14, 15, 30...). Null = usa a frequência. */
  intervalDays: number | null;
  /** Mantém a dose atual, sem seguir a titulação. */
  holdDose: boolean;
  startDate: number;
  titrationStep: number;
  notes: string;
}

const emptyTreatmentForm = (): TreatmentForm => ({
  medicationId: '',
  currentDose: '',
  doseUnit: 'mg',
  frequency: 'weekly',
  injectionDay: 0,
  injectionTime: '09:00',
  intervalDays: null,
  holdDose: false,
  startDate: Date.now(),
  titrationStep: 0,
  notes: '',
});

interface CatalogForm {
  id: string;
  name: string;
  brandName: string;
  activeIngredient: string;
  concentration: string;
  defaultDose: string;
  doseUnit: string;
  maxDose: string;
  /** Meia-vida em horas (opcional), para a curva estimada. */
  halfLifeHours: string;
  minIntervalDays: string;
  frequency: string;
  color: string;
  icon: string;
}

const emptyCatalogForm = (): CatalogForm => ({
  id: '',
  name: '',
  brandName: '',
  activeIngredient: '',
  concentration: '',
  defaultDose: '',
  doseUnit: 'mg',
  maxDose: '',
  halfLifeHours: '',
  minIntervalDays: '',
  frequency: 'weekly',
  color: MED_COLORS[0],
  icon: MED_ICONS[0],
});

type RoutineReminderBase = 'water' | 'pressure' | 'glucose';
const DEFAULT_ROUTINE_TIMES: Record<RoutineReminderBase, string[]> = {
  water: ['10:00'],
  pressure: ['08:00'],
  glucose: ['08:00'],
};

/** Lê 1–3 horários salvos (aceita também o formato antigo de horário único). */
function routineReminderTimesFrom(
  settings: Record<string, any> | undefined,
  base: RoutineReminderBase
): string[] {
  const stored = settings?.[`${base}ReminderTimes`] ?? settings?.[`${base}ReminderTime`];
  const parsed = parseMedTimes(stored).slice(0, 3);
  return parsed.length ? parsed : DEFAULT_ROUTINE_TIMES[base];
}

export default function SettingsScreen() {
  const { scheme, setScheme } = useTheme();
  const { data: userMeds = [] } = useUserMedications();
  const { data: allMeds = [] } = useMedications();
  const { data: settings } = useSettings();
  const { data: weightEntries = [] } = useWeightEntries();
  const { data: dailyLogsData = [] } = useDailyLogs(5000);
  const { data: bodyMeasurementsData = [] } = useBodyMeasurements();
  const { data: progressPhotosData = [] } = useProgressPhotos();
  const { data: foodEntriesData = [] } = useFoodEntries(5000);
  const { data: customFoodsData = [] } = useCustomFoods();
  const { data: savedMealsData = [] } = useSavedMeals();
  const { data: foodFavoritesData = [] } = useFoodFavorites();
  const { data: foodPortionsData } = useFoodPortions();
  const queryClient = useQueryClient();
  const { data: allInjections = [] } = useAllInjections();
  const { data: allSideEffects = [] } = useAllSideEffects();
  const appVersion = appConfig.expo.version;

  const updateSetting = useUpdateSetting();
  const resetApp = useResetApp();
  const createUserMed = useCreateUserMedication();
  const updateUserMed = useUpdateUserMedication();
  const deleteUserMed = useDeleteUserMedication();
  const createMed = useCreateMedication();
  const updateMed = useUpdateMedication();
  const deleteMed = useDeleteMedication();
  const createWeight = useCreateWeightEntry();
  const createInjection = useCreateInjection();
  const createSideEffect = useCreateSideEffect();

  // ---- modal de tratamento (adicionar/editar) ----
  const [treatmentVisible, setTreatmentVisible] = useState(false);
  const [editingTreatment, setEditingTreatment] = useState<UserMedicationWithInfo | null>(null);
  const [treatmentForm, setTreatmentForm] = useState<TreatmentForm>(emptyTreatmentForm);

  // ---- modal de medicamento personalizado (catálogo) ----
  const [catalogVisible, setCatalogVisible] = useState(false);
  const [editingCatalog, setEditingCatalog] = useState<{ id: string } | null>(null);
  const [catalogForm, setCatalogForm] = useState<CatalogForm>(emptyCatalogForm);

  // ---- exportação / importação ----
  const [exportVisible, setExportVisible] = useState(false);
  const [importVisible, setImportVisible] = useState(false);
  const [exportType, setExportType] = useState<'json' | 'csv'>('json');
  const [importText, setImportText] = useState('');
  const [importFileName, setImportFileName] = useState('');
  // Segurança / backup criptografado
  const [pinVisible, setPinVisible] = useState(false);
  const [resetVisible, setResetVisible] = useState(false);
  const [persistStatus, setPersistStatus] = useState<PersistResult>('unsupported');

  useEffect(() => {
    persistentStorageStatus().then(setPersistStatus).catch(() => {});
  }, []);
  const [resetText, setResetText] = useState('');
  const [phaseVisible, setPhaseVisible] = useState(false);
  const [phaseTarget, setPhaseTarget] = useState<UserMedicationWithInfo | null>(null);
  const [phaseValue, setPhaseValue] = useState<TreatmentPhase>('titration');
  const [phaseDate, setPhaseDate] = useState<number>(Date.now());
  const [phaseReason, setPhaseReason] = useState('');
  const setTreatmentPhase = useSetTreatmentPhase();
  const [pinValue, setPinValue] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);
  const [exportEncrypt, setExportEncrypt] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [importPassword, setImportPassword] = useState('');
  // Catálogo recolhido por padrão: a lista completa ocupava a página inteira.
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (Platform.OS !== 'web') {
      biometricsAvailable().then((available) => {
        if (!cancelled) setBioAvailable(available);
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const activeTreatments = useMemo(() => userMeds.filter((m) => m.isActive), [userMeds]);
  const inactiveTreatments = useMemo(() => userMeds.filter((m) => !m.isActive), [userMeds]);

  // ---- Lembretes do sistema ----
  const [reminderState, setReminderState] = useState('Verificando…');
  const [routineReminderState, setRoutineReminderState] = useState('Verificando…');
  const primaryTreatment = activeTreatments[0];
  const { data: inventory = [] } = useInventory(primaryTreatment?.id);

  // Próxima injeção pendente do tratamento principal: base do aviso único para
  // intervalos personalizados (5, 10, 15, 30 dias), que não são semanais.
  const nextPendingInjection = useMemo(() => {
    if (!primaryTreatment) return null;
    return (
      allInjections
        .filter(
          (i) => i.userMedicationId === primaryTreatment.id && i.status === 'pending'
        )
        .sort((a, b) => a.scheduledAt - b.scheduledAt)[0] ?? null
    );
  }, [allInjections, primaryTreatment]);

  useEffect(() => {
    let cancelled = false;

    const sync = async () => {
      if (!notificationsSupported) {
        setReminderState('No navegador não é possível agendar notificações do sistema');
        return;
      }
      try {
        const enabled = !!settings?.injectionReminderEnabled;
        if (enabled && primaryTreatment) {
          const interval = primaryTreatment.intervalDays;
          const customInterval = interval != null && interval !== 1 && interval !== 7;
          if (customInterval) {
            if (nextPendingInjection) {
              // Aviso 30 min antes da próxima dose agendada.
              const at = new Date(Math.max(Date.now() + 60_000, nextPendingInjection.scheduledAt - 30 * 60_000));
              await scheduleInjectionReminder({
                medicationName: primaryTreatment.name,
                dose: `${primaryTreatment.currentDose} ${primaryTreatment.doseUnit}`,
                at,
              });
            } else {
              await cancelInjectionReminder();
              if (!cancelled) {
                setReminderState('Sem próxima injeção agendada para avisar');
              }
              return;
            }
          } else {
            await scheduleInjectionReminder({
              medicationName: primaryTreatment.name,
              weekday: primaryTreatment.injectionDay ?? 0,
              time: String(settings?.injectionReminderTime ?? '09:00'),
              dose: `${primaryTreatment.currentDose} ${primaryTreatment.doseUnit}`,
              daily: primaryTreatment.frequency === 'daily',
            });
          }
        } else if (!enabled) {
          await cancelInjectionReminder();
        }
        const described = await describeReminderState();
        if (!cancelled) setReminderState(described);
      } catch {
        if (!cancelled) setReminderState('Não foi possível agendar o lembrete');
      }
    };

    sync();
    return () => {
      cancelled = true;
    };
    // Dependências escalares de propósito: usar os objetos faria o efeito
    // reexecutar a cada render e reagendar notificações sem parar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings?.injectionReminderEnabled,
    settings?.injectionReminderTime,
    primaryTreatment?.id,
    primaryTreatment?.injectionDay,
    primaryTreatment?.frequency,
    primaryTreatment?.intervalDays,
    primaryTreatment?.currentDose,
    nextPendingInjection?.id,
    nextPendingInjection?.scheduledAt,
  ]);
  const lowStockDoses = Math.min(
    30,
    Math.max(1, Math.round(Number(settings?.stockReminderDoses) || 2))
  );
  const waterReminderTimes = routineReminderTimesFrom(settings, 'water');
  const pressureReminderTimes = routineReminderTimesFrom(settings, 'pressure');
  const glucoseReminderTimes = routineReminderTimesFrom(settings, 'glucose');
  const waterTimesKey = waterReminderTimes.join(',');
  const pressureTimesKey = pressureReminderTimes.join(',');
  const glucoseTimesKey = glucoseReminderTimes.join(',');

  const stockReminderPlan = useMemo(
    () =>
      planStockReminder({
        items: inventory,
        reminderTime: String(settings?.stockReminderTime ?? '09:00'),
        intervalDays: primaryTreatment?.intervalDays ?? null,
        frequency: primaryTreatment?.frequency ?? null,
        pendingTimes: allInjections
          .filter((i) => i.status === 'pending' && i.userMedicationId === primaryTreatment?.id)
          .map((i) => i.scheduledAt),
        lowStockDoses,
        expiryDays: Number(settings?.expiryAlertDays) || 30,
      }),
    [
      inventory,
      primaryTreatment?.id,
      primaryTreatment?.intervalDays,
      primaryTreatment?.frequency,
      allInjections,
      settings?.stockReminderTime,
      lowStockDoses,
      settings?.expiryAlertDays,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      if (!notificationsSupported) {
        if (!cancelled) setRoutineReminderState('No navegador os lembretes do sistema não disparam');
        return;
      }
      try {
        const result = await syncRoutineReminders({
          water: {
            enabled: !!settings?.waterReminderEnabled,
            times: waterReminderTimes,
          },
          pressure: {
            enabled: !!settings?.pressureReminderEnabled,
            times: pressureReminderTimes,
          },
          glucose: {
            enabled: !!settings?.glucoseReminderEnabled,
            times: glucoseReminderTimes,
          },
          stock:
            settings?.stockReminderEnabled && stockReminderPlan
              ? {
                  enabled: true,
                  at: new Date(stockReminderPlan.at),
                  title: stockReminderPlan.title,
                  body: stockReminderPlan.body,
                }
              : null,
          weeklyWeight: { enabled: !!settings?.weeklyWeightReminderEnabled },
          weeklyMeasures: { enabled: !!settings?.weeklyMeasuresReminderEnabled },
        });
        if (result.permissionDenied) {
          if (!cancelled) setRoutineReminderState('Permissão de notificações não concedida');
          return;
        }
        const described = await describeRoutineReminderState();
        if (!cancelled) setRoutineReminderState(described);
      } catch {
        if (!cancelled) setRoutineReminderState('Não foi possível agendar os lembretes');
      }
    };
    sync();
    return () => {
      cancelled = true;
    };
    // Dependências escalares de propósito (ver comentário do efeito de injeção).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings?.waterReminderEnabled,
    waterTimesKey,
    settings?.pressureReminderEnabled,
    pressureTimesKey,
    settings?.glucoseReminderEnabled,
    glucoseTimesKey,
    settings?.stockReminderEnabled,
    settings?.stockReminderTime,
    settings?.weeklyWeightReminderEnabled,
    settings?.weeklyMeasuresReminderEnabled,
    stockReminderPlan?.at,
    stockReminderPlan?.title,
    stockReminderPlan?.body,
    lowStockDoses,
  ]);

  const customMeds = useMemo(() => allMeds.filter((m) => m.isCustom), [allMeds]);

  // Recolhido mostra só os personalizados (os que o usuário pode editar).
  // Aberto mostra tudo, com busca por nome/princípio ativo.
  const catalogList = useMemo(() => {
    const source = catalogOpen ? allMeds : customMeds;
    const query = catalogQuery.trim().toLowerCase();
    if (!query) return source;
    return source.filter((m) =>
      `${m.name} ${m.brandName ?? ''} ${m.activeIngredient}`.toLowerCase().includes(query)
    );
  }, [allMeds, customMeds, catalogOpen, catalogQuery]);

  // -------------------------------------------------------------------------
  // Tratamentos (medicamento + dose do usuário)
  // -------------------------------------------------------------------------
  const openNewTreatment = () => {
    setEditingTreatment(null);
    setTreatmentForm(emptyTreatmentForm());
    setTreatmentVisible(true);
  };

  const openEditTreatment = (med: UserMedicationWithInfo) => {
    setEditingTreatment(med);
    setTreatmentForm({
      medicationId: med.medicationId,
      currentDose: String(med.currentDose),
      doseUnit: med.doseUnit,
      frequency: med.frequency,
      injectionDay: med.injectionDay ?? 0,
      injectionTime: med.injectionTime ?? '09:00',
      intervalDays: med.intervalDays ?? null,
      holdDose: !!med.holdDose,
      startDate: med.startDate,
      titrationStep: med.titrationStep ?? 0,
      notes: med.notes ?? '',
    });
    setTreatmentVisible(true);
  };

  const closeTreatment = () => {
    setTreatmentVisible(false);
    setEditingTreatment(null);
    setTreatmentForm(emptyTreatmentForm());
  };

  const handleTreatmentSave = async () => {
    const dose = parseFloat(String(treatmentForm.currentDose).replace(',', '.'));
    if (!treatmentForm.medicationId) {
      AppAlert.alert('Campo obrigatório', 'Escolha um medicamento.');
      return;
    }
    if (!Number.isFinite(dose) || dose <= 0) {
      AppAlert.alert('Campo obrigatório', 'Informe uma dose válida maior que zero.');
      return;
    }

    const payload = {
      medicationId: treatmentForm.medicationId,
      currentDose: dose,
      doseUnit: treatmentForm.doseUnit || 'mg',
      frequency: treatmentForm.frequency,
      injectionDay: treatmentForm.frequency === 'weekly' ? treatmentForm.injectionDay : null,
      intervalDays: treatmentForm.intervalDays ?? null,
      holdDose: treatmentForm.holdDose,
      injectionTime: treatmentForm.injectionTime || '09:00',
      startDate: treatmentForm.startDate,
      titrationStep: treatmentForm.titrationStep || 0,
      notes: treatmentForm.notes || null,
    };

    try {
      if (editingTreatment) {
        await updateUserMed.mutateAsync({ id: editingTreatment.id, data: payload });
        AppAlert.alert('Tudo certo', 'Tratamento atualizado.');
      } else {
        await createUserMed.mutateAsync({
          id: generateId(),
          isActive: true,
          ...payload,
        });
        AppAlert.alert('Tudo certo', 'Medicamento adicionado ao seu tratamento.');
      }
      closeTreatment();
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const confirmDeleteTreatment = (med: UserMedicationWithInfo) => {
    AppAlert.alert(
      'Excluir tratamento',
      `Remover "${med.name}" e todo o histórico dele (injeções, efeitos e lembretes)?\n\nEssa ação não pode ser desfeita.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir definitivamente',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteUserMed.mutateAsync(med.id);
            } catch (error) {
              AppAlert.alert('Erro', error instanceof Error ? error.message : 'Não foi possível excluir.');
            }
          },
        },
      ]
    );
  };

  const openPhaseModal = (med: UserMedicationWithInfo) => {
    setPhaseTarget(med);
    setPhaseValue(normalizePhase(med.phase));
    setPhaseDate(med.phaseStartedAt ?? Date.now());
    setPhaseReason('');
    setPhaseVisible(true);
  };

  const applyPhase = async (
    med: UserMedicationWithInfo,
    phase: TreatmentPhase,
    startedAt: number,
    reason: string,
    cancelFuturePending = false,
    archiveLots = false
  ) => {
    try {
      await setTreatmentPhase.mutateAsync({
        userMedicationId: med.id,
        phase,
        startedAt,
        reason: reason.trim() || null,
        cancelFuturePending,
        archiveLots,
      });
      setPhaseVisible(false);
      setPhaseTarget(null);
      AppAlert.alert('Fase atualizada', `Fase atual: ${phaseLabel(phase)}. O histórico foi registrado.`);
    } catch (error) {
      AppAlert.alert('Erro ao salvar fase', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const requestPhaseSave = () => {
    if (!phaseTarget) return;
    const med = phaseTarget;
    const phase = phaseValue;
    const startedAt = phaseDate;
    const reason = phaseReason;
    const continueWithLots = (cancelFuture: boolean) => {
      AppAlert.alert(
        'Arquivar lotes do estoque?',
        'Lotes arquivados saem dos alertas e das doses restantes, mas continuam somando no gasto total e podem ser reativados em Estoque.',
        [
          { text: 'Não arquivar', style: 'cancel', onPress: () => { applyPhase(med, 'off', startedAt, reason, cancelFuture, false); } },
          { text: 'Arquivar lotes', onPress: () => { applyPhase(med, 'off', startedAt, reason, cancelFuture, true); } },
        ]
      );
    };
    if (phase === 'off') {
      AppAlert.alert(
        'Doses futuras agendadas',
        'O que fazer com as doses pendentes agendadas após o encerramento? Doses já registradas nunca são apagadas.',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Manter agendadas', onPress: () => { continueWithLots(false); } },
          { text: 'Cancelar doses futuras', style: 'destructive', onPress: () => { continueWithLots(true); } },
        ]
      );
      return;
    }
    applyPhase(med, phase, startedAt, reason);
  };

  const toggleTreatmentActive = (med: UserMedicationWithInfo) => {
    if (med.isActive) {
      openPhaseModal(med);
      setPhaseValue('off');
      setPhaseDate(Date.now());
    } else {
      applyPhase(med, 'titration', Date.now(), 'Retomada do tratamento');
    }
  };

  // -------------------------------------------------------------------------
  // Catálogo de medicamentos
  // -------------------------------------------------------------------------
  const openNewCatalog = () => {
    setEditingCatalog(null);
    setCatalogForm(emptyCatalogForm());
    setCatalogVisible(true);
  };

  const openEditCatalog = (med: (typeof allMeds)[number]) => {
    if (!med.isCustom) {
      AppAlert.alert(
        'Medicamento padrão',
        `"${med.name}" vem do catálogo com a dose conferida na bula e é atualizado junto com o app. Para ajustar algo, crie um medicamento personalizado.`
      );
      return;
    }
    setEditingCatalog({ id: med.id });
    setCatalogForm({
      id: med.id,
      name: med.name,
      brandName: med.brandName ?? '',
      activeIngredient: med.activeIngredient,
      concentration: med.concentration,
      defaultDose: String(med.defaultDose ?? ''),
      doseUnit: med.doseUnit ?? 'mg',
      maxDose: String(med.maxDose ?? ''),
      halfLifeHours: med.halfLifeHours != null ? String(med.halfLifeHours) : '',
      minIntervalDays: med.minIntervalDays != null ? String(med.minIntervalDays) : '',
      frequency: med.frequency,
      color: med.color ?? MED_COLORS[0],
      icon: med.icon ?? MED_ICONS[0],
    });
    setCatalogVisible(true);
  };

  const closeCatalog = () => {
    setCatalogVisible(false);
    setEditingCatalog(null);
    setCatalogForm(emptyCatalogForm());
  };

  const handleCatalogSave = async () => {
    const name = catalogForm.name.trim();
    if (!name) {
      AppAlert.alert('Campo obrigatório', 'Informe o nome do medicamento.');
      return;
    }
    if (!catalogForm.activeIngredient.trim()) {
      AppAlert.alert('Campo obrigatório', 'Informe o princípio ativo.');
      return;
    }

    const defaultDose = parseFloat(String(catalogForm.defaultDose).replace(',', '.')) || 0;
    const maxDose = parseFloat(String(catalogForm.maxDose).replace(',', '.')) || null;

    const halfLifeRaw = catalogForm.halfLifeHours.trim();
    const halfLifeParsed = halfLifeRaw ? parseFloat(halfLifeRaw.replace(',', '.')) : null;
    if (
      halfLifeRaw &&
      (halfLifeParsed == null || !Number.isFinite(halfLifeParsed) || halfLifeParsed <= 0 || halfLifeParsed > 2000)
    ) {
      AppAlert.alert('Meia-vida inválida', 'Informe um número de horas entre 1 e 2000, ou deixe em branco.');
      return;
    }
    const halfLifeHours = halfLifeParsed != null && Number.isFinite(halfLifeParsed) ? halfLifeParsed : null;
    const minIntervalRaw = catalogForm.minIntervalDays.trim();
    const minIntervalParsed = minIntervalRaw ? Number(minIntervalRaw.replace(',', '.')) : null;
    if (minIntervalRaw && (minIntervalParsed == null || !Number.isFinite(minIntervalParsed) || minIntervalParsed <= 0 || minIntervalParsed > 365)) {
      AppAlert.alert('Intervalo inv\u00e1lido', 'Informe o intervalo m\u00ednimo em dias (1 a 365) ou deixe em branco.');
      return;
    }
    const minIntervalDays = minIntervalParsed != null && Number.isFinite(minIntervalParsed) ? Math.round(minIntervalParsed) : null;

    const payload = {
      name,
      brandName: catalogForm.brandName.trim() || null,
      activeIngredient: catalogForm.activeIngredient.trim(),
      concentration: catalogForm.concentration.trim() || '—',
      form: 'injection',
      frequency: catalogForm.frequency,
      defaultDose: defaultDose || null,
      doseUnit: catalogForm.doseUnit || 'mg',
      maxDose,
      halfLifeHours,
      minIntervalDays,
      color: catalogForm.color,
      icon: catalogForm.icon,
    };

    try {
      if (editingCatalog) {
        await updateMed.mutateAsync({ id: editingCatalog.id, data: payload });
        AppAlert.alert('Tudo certo', 'Medicamento atualizado.');
      } else {
        await createMed.mutateAsync({
          id: `med_${generateId()}`,
          isCustom: true,
          ...payload,
        });
        AppAlert.alert('Tudo certo', `"${name}" foi adicionado à sua lista de medicamentos.`);
      }
      closeCatalog();
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const confirmDeleteCatalog = (med: (typeof allMeds)[number]) => {
    if (!med.isCustom) {
      AppAlert.alert(
        'Medicamento padrão',
        'Os medicamentos do catálogo não podem ser excluídos — eles são a referência de dose. Crie um personalizado se precisar de outro.'
      );
      return;
    }
    const inUse = userMeds.some((u) => u.medicationId === med.id);
    if (inUse) {
      AppAlert.alert(
        'Medicamento em uso',
        `"${med.name}" está vinculado a um tratamento. Remova o tratamento antes de excluí-lo.`
      );
      return;
    }

    AppAlert.alert('Excluir medicamento', `Remover "${med.name}" da sua lista de medicamentos?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteMed.mutateAsync(med.id);
          } catch (error) {
            AppAlert.alert('Erro', error instanceof Error ? error.message : 'Não foi possível excluir.');
          }
        },
      },
    ]);
  };

  // -------------------------------------------------------------------------
  // Backup
  // -------------------------------------------------------------------------
  const runExport = async (includePhotos: boolean) => {
    try {
      const base = {
        exportedAt: new Date().toISOString(),
        version: '1.1',
        app: 'Shotsy',
      };

      let content: string;
      let fileName: string;
      let mimeType: string;

      if (exportType === 'csv') {
        const rows = [['Medicamento', 'Dose', 'Unidade', 'Frequência', 'Início', 'Status']];
        userMeds.forEach((m) => {
          rows.push([
            m.name,
            String(m.currentDose),
            m.doseUnit,
            m.frequency,
            new Date(m.startDate).toISOString(),
            m.isActive ? 'Ativo' : 'Encerrado',
          ]);
        });
        content =
          '\uFEFF' +
          rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
        fileName = `shotsy-medicamentos-${Date.now()}.csv`;
        mimeType = 'text/csv';
      } else {
        // Backup completo: sem pesos/injeções/efeitos o "restaurar" perderia
        // justamente o histórico que o usuário quer preservar.
        const photoRows = includePhotos ? db.select().from(progressPhotos).all() : [];
        const phaseRows = db.select().from(treatmentPhaseHistory).all();
        const vitalMedRows = db.select().from(vitalMedications).all();
        content = JSON.stringify(
          {
            ...base,
            photos: photoRows,
            phaseHistory: phaseRows,
            vitalMedications: vitalMedRows,
            medications: allMeds,
            treatments: userMeds,
            weights: weightEntries,
            injections: allInjections,
            sideEffects: allSideEffects,
            dailyLogs: dailyLogsData,
            foodEntries: foodEntriesData,
            customFoods: customFoodsData,
            savedMeals: savedMealsData,
            foodFavorites: foodFavoritesData,
            foodPortions: foodPortionsData ?? [],
            bodyMeasurements: bodyMeasurementsData,
          },
          null,
          2
        );
        fileName = `shotsy-backup-${Date.now()}.json`;
        mimeType = 'application/json';
      }

      if (exportType === 'json' && exportEncrypt) {
        if (exportPassword.length < 8) {
          AppAlert.alert('Senha curta', 'Use pelo menos 8 caracteres para proteger o backup.');
          return;
        }
        content = encryptBackup(content, exportPassword);
        fileName = `shotsy-backup-${Date.now()}.shotsy.json`;
      }

      await saveBackupFile(content, fileName, mimeType);
      setExportVisible(false);
      setExportPassword('');
      AppAlert.alert(
        'Sucesso',
        exportType === 'json' && exportEncrypt
          ? 'Backup criptografado exportado. Guarde a senha: sem ela não é possível restaurar.'
          : 'Backup exportado.'
      );
    } catch (error) {
      AppAlert.alert(
        'Falha ao exportar',
        error instanceof Error ? error.message : 'Tente novamente.'
      );
    }
  };

  const handleExport = () => {
    if (exportType === 'json' && progressPhotosData.length > 0) {
      AppAlert.alert(
        'Incluir fotos no backup?',
        'As fotos de progresso aumentam o tamanho do arquivo. Por padrão elas ficam de fora; medidas, peso e demais dados continuam no backup.',
        [
          { text: 'Não incluir (padrão)', onPress: () => { runExport(false); } },
          { text: 'Incluir fotos', onPress: () => { runExport(true); } },
        ]
      );
      return;
    }
    runExport(false);
  };

  const handlePickBackupFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      let content = '';
      if (Platform.OS === 'web' && asset.file) {
        content = await asset.file.text();
      } else if (Platform.OS === 'web') {
        const response = await fetch(asset.uri);
        content = await response.text();
      } else {
        content = await FileSystem.readAsStringAsync(asset.uri);
      }
      const trimmed = content.trim();
      if (!trimmed) {
        AppAlert.alert('Arquivo vazio', 'O arquivo escolhido não tem conteúdo.');
        return;
      }
      setImportText(trimmed);
      setImportFileName(asset.name || 'arquivo de backup');
    } catch (error) {
      AppAlert.alert(
        'Não foi possível ler o arquivo',
        error instanceof Error ? error.message : 'Escolha um arquivo .json ou .shotsy.json exportado pelo Shotsy.'
      );
    }
  };

  const handleImport = async () => {
    const text = importText.trim();
    if (!text) {
      AppAlert.alert('Vazio', 'Cole o conteúdo do backup JSON para importar.');
      return;
    }

    let raw = text;
    if (isEncryptedBackup(raw)) {
      if (!importPassword) {
        AppAlert.alert('Senha necessária', 'Este backup é criptografado. Informe a senha para abrir.');
        return;
      }
      try {
        raw = decryptBackup(raw, importPassword);
      } catch (error) {
        AppAlert.alert(
          'Não foi possível abrir',
          error instanceof Error ? error.message : 'Senha incorreta ou arquivo corrompido.'
        );
        return;
      }
    }

    let data: any;
    try {
      data = JSON.parse(raw);
    } catch {
      AppAlert.alert('JSON inválido', 'Verifique o conteúdo e tente novamente.');
      return;
    }

    const meds: any[] = Array.isArray(data?.medications) ? data.medications : [];
    const treatments: any[] = Array.isArray(data?.treatments) ? data.treatments : [];
    const weights: any[] = Array.isArray(data?.weights) ? data.weights : [];
    const injections: any[] = Array.isArray(data?.injections) ? data.injections : [];
    const effects: any[] = Array.isArray(data?.sideEffects) ? data.sideEffects : [];
    const importedDaily = Array.isArray(data?.dailyLogs) ? data.dailyLogs : [];
    const importedFoodEntries = Array.isArray(data?.foodEntries) ? data.foodEntries : [];
    const importedCustomFoods = Array.isArray(data?.customFoods) ? data.customFoods : [];
    const importedSavedMeals = Array.isArray(data?.savedMeals) ? data.savedMeals : [];
    const importedFavorites = Array.isArray(data?.foodFavorites) ? data.foodFavorites : [];
    const importedPortions = Array.isArray(data?.foodPortions) ? data.foodPortions : [];
    const importedBodyMeasurements = Array.isArray(data?.bodyMeasurements) ? data.bodyMeasurements : [];
    const importedPhotos = Array.isArray(data?.photos) ? data.photos : [];
    const importedPhases = Array.isArray(data?.phaseHistory) ? data.phaseHistory : [];
    const importedVitalMeds = Array.isArray(data?.vitalMedications) ? data.vitalMedications : [];

    if (!meds.length && !treatments.length && !weights.length && !importedVitalMeds.length) {
      AppAlert.alert('Backup vazio', 'O arquivo não contém medicamentos, tratamentos ou pesos.');
      return;
    }

    let created = 0;
    let skipped = 0;
    try {
      for (const med of meds) {
        if (!med?.id || !med?.name) continue;
        if (allMeds.some((m) => m.id === med.id)) { skipped++; continue; }
        await createMed.mutateAsync({
          id: String(med.id),
          name: String(med.name),
          brandName: med.brandName ?? null,
          activeIngredient: String(med.activeIngredient ?? '—'),
          concentration: String(med.concentration ?? '—'),
          form: String(med.form ?? 'injection'),
          frequency: String(med.frequency ?? 'weekly'),
          defaultDose: med.defaultDose ?? null,
          doseUnit: med.doseUnit ?? 'mg',
          maxDose: med.maxDose ?? null,
          halfLifeHours: med.halfLifeHours ?? null,
          titrationSchedule: med.titrationSchedule ?? null,
          injectionSites: med.injectionSites ?? null,
          color: med.color ?? MED_COLORS[0],
          icon: med.icon ?? MED_ICONS[0],
          description: med.description ?? null,
          labelSource: med.labelSource ?? null,
          isCustom: true,
        });
        created++;
      }

      for (const t of treatments) {
        if (!t?.medicationId || t.currentDose == null) continue;
        if (userMeds.some((u) => u.id === t.id)) { skipped++; continue; }
        await createUserMed.mutateAsync({
          id: t.id ? String(t.id) : generateId(),
          medicationId: String(t.medicationId),
          currentDose: Number(t.currentDose),
          doseUnit: String(t.doseUnit ?? 'mg'),
          frequency: String(t.frequency ?? 'weekly'),
          injectionDay: t.injectionDay ?? null,
          injectionTime: t.injectionTime ?? '09:00',
          intervalDays: t.intervalDays ?? null,
          holdDose: !!t.holdDose,
          phase: t.phase ?? 'titration',
          phaseStartedAt: t.phaseStartedAt != null ? Number(t.phaseStartedAt) : Number(t.startDate ?? Date.now()),
          titrationStep: t.titrationStep ?? 0,
          startDate: Number(t.startDate ?? Date.now()),
          endDate: t.endDate ?? null,
          isActive: t.isActive !== false,
          notes: t.notes ?? null,
        });
        created++;
      }

      for (const w of weights) {
        if (!w?.id || !(Number(w.weight) > 0)) continue;
        if (weightEntries.some((e) => e.id === w.id)) { skipped++; continue; }
        await createWeight.mutateAsync({
          id: String(w.id),
          weight: Number(w.weight),
          height: w.height != null ? Number(w.height) : null,
          bmi: w.bmi != null ? Number(w.bmi) : null,
          bodyFat: w.bodyFat != null ? Number(w.bodyFat) : null,
          muscleMass: w.muscleMass != null ? Number(w.muscleMass) : null,
          measuredAt: Number(w.measuredAt ?? Date.now()),
          source: 'manual',
          notes: w.notes ?? null,
        });
        created++;
      }

      const knownTreatments = new Set([
        ...userMeds.map((u) => u.id),
        ...treatments.map((t) => (t?.id ? String(t.id) : '')),
      ]);

      for (const inj of injections) {
        if (!inj?.id || !inj?.userMedicationId) continue;
        if (!knownTreatments.has(String(inj.userMedicationId))) { skipped++; continue; }
        if (allInjections.some((i) => i.id === inj.id)) { skipped++; continue; }
        await createInjection.mutateAsync({
          id: String(inj.id),
          userMedicationId: String(inj.userMedicationId),
          scheduledAt: Number(inj.scheduledAt ?? Date.now()),
          administeredAt: inj.administeredAt != null ? Number(inj.administeredAt) : null,
          dose: Number(inj.dose ?? 0),
          doseUnit: String(inj.doseUnit ?? 'mg'),
          site: inj.site ?? null,
          status: inj.status ?? 'pending',
          notes: inj.notes ?? null,
          sideEffects: inj.sideEffects ?? null,
        });
        created++;
      }

      for (const se of effects) {
        if (!se?.id || !se?.name || !se?.userMedicationId) continue;
        if (!knownTreatments.has(String(se.userMedicationId))) { skipped++; continue; }
        if (allSideEffects.some((s) => s.id === se.id)) { skipped++; continue; }
        await createSideEffect.mutateAsync({
          id: String(se.id),
          injectionId: se.injectionId ?? null,
          userMedicationId: String(se.userMedicationId),
          name: String(se.name),
          severity: se.severity ?? 'mild',
          startedAt: Number(se.startedAt ?? Date.now()),
          endedAt: se.endedAt != null ? Number(se.endedAt) : null,
          durationHours: se.durationHours != null ? Number(se.durationHours) : null,
          notes: se.notes ?? null,
        });
        created++;
      }

      for (const c of importedCustomFoods) {
        if (!c?.id || !c?.name) continue;
        db.insert(customFoods).values({
          id: String(c.id), name: String(c.name),
          kcal: Number(c.kcal) || 0, protein: Number(c.protein) || 0, carbs: Number(c.carbs) || 0,
          fat: Number(c.fat) || 0, fiber: Number(c.fiber) || 0,
          servingLabel: c.servingLabel ?? null, servingGrams: c.servingGrams != null ? Number(c.servingGrams) : null,
          createdAt: Number(c.createdAt ?? Date.now()),
        }).onConflictDoNothing().run();
        created++;
      }
      for (const s of importedSavedMeals) {
        if (!s?.id || !s?.name || typeof s.itemsJson !== 'string') continue;
        db.insert(savedMeals).values({ id: String(s.id), name: String(s.name), itemsJson: s.itemsJson, createdAt: Number(s.createdAt ?? Date.now()) }).onConflictDoNothing().run();
        created++;
      }
      for (const f of importedFavorites) {
        const id = typeof f === 'string' ? f : f?.foodId;
        if (!id) continue;
        db.insert(foodFavorites).values({ foodId: String(id), createdAt: Date.now() }).onConflictDoNothing().run();
      }
      for (const pr of importedPortions) {
        if (!pr?.id || !pr?.foodId || !pr?.label || !(Number(pr.grams) > 0)) continue;
        db.insert(foodPortions).values({ id: String(pr.id), foodId: String(pr.foodId), label: String(pr.label), grams: Number(pr.grams), createdAt: Number(pr.createdAt ?? Date.now()) }).onConflictDoNothing().run();
        created++;
      }
      const foodEntryIds = new Set(foodEntriesData.map((e) => e.id));
      for (const fe of importedFoodEntries) {
        if (!fe?.id || !fe?.logDate || !fe?.meal || !fe?.foodName) continue;
        if (foodEntryIds.has(String(fe.id))) { skipped++; continue; }
        db.insert(foodEntries).values({
          id: String(fe.id), logDate: String(fe.logDate), meal: String(fe.meal), foodId: fe.foodId ?? null,
          foodName: String(fe.foodName), portionLabel: fe.portionLabel ?? null,
          grams: fe.grams != null ? Number(fe.grams) : null,
          kcal: Number(fe.kcal) || 0, protein: Number(fe.protein) || 0, carbs: Number(fe.carbs) || 0,
          fat: Number(fe.fat) || 0, fiber: Number(fe.fiber) || 0, source: fe.source ?? 'taco',
          createdAt: Number(fe.createdAt ?? Date.now()), updatedAt: Number(fe.updatedAt ?? Date.now()),
        }).onConflictDoNothing().run();
        created++;
      }
      const logDates = new Set(dailyLogsData.map((l) => l.logDate));
      for (const dl of importedDaily) {
        if (!dl?.logDate || logDates.has(String(dl.logDate))) { if (dl?.logDate) skipped++; continue; }
        db.insert(dailyLogs).values({
          id: dl.id ? String(dl.id) : `daily_${dl.logDate}`, logDate: String(dl.logDate),
          appetite: dl.appetite ?? null, foodNoise: dl.foodNoise ?? null, energy: dl.energy ?? null, mood: dl.mood ?? null,
          waterMl: dl.waterMl ?? null, proteinG: dl.proteinG ?? null, calories: dl.calories ?? null,
          proteinOverride: !!dl.proteinOverride, notes: dl.notes ?? null,
          createdAt: Number(dl.createdAt ?? Date.now()), updatedAt: Number(dl.updatedAt ?? Date.now()),
        }).onConflictDoNothing().run();
        created++;
      }
      queryClient.invalidateQueries();
      const knownMeasureIds = new Set(bodyMeasurementsData.map((m) => m.id));
      for (const bm of importedBodyMeasurements) {
        if (!bm?.id || !bm?.measuredAt || knownMeasureIds.has(String(bm.id))) continue;
        db.insert(bodyMeasurements).values({
          id: String(bm.id), measuredAt: Number(bm.measuredAt),
          waist: bm.waist ?? null, hip: bm.hip ?? null, chest: bm.chest ?? null, arm: bm.arm ?? null,
          thigh: bm.thigh ?? null, abdomen: bm.abdomen ?? null, neck: bm.neck ?? null,
          notes: bm.notes ?? null, createdAt: Number(bm.createdAt ?? Date.now()),
        }).onConflictDoNothing().run();
        created++;
      }
      for (const ph of importedPhotos) {
        if (!ph?.id || !ph?.takenAt) continue;
        if (progressPhotosData.some((p) => p.id === ph.id)) { skipped++; continue; }
        db.insert(progressPhotos).values({
          id: String(ph.id), takenAt: Number(ph.takenAt), label: ph.label ?? null,
          thumbnail: ph.thumbnail ?? null, dataUri: ph.dataUri ?? null, fileUri: ph.fileUri ?? null,
          createdAt: Number(ph.createdAt ?? Date.now()),
        }).onConflictDoNothing().run();
        created++;
      }
      const existingPhases = db.select().from(treatmentPhaseHistory).all();
      const existingPhaseIds = new Set(existingPhases.map((ph) => ph.id));
      for (const ph of importedPhases) {
        if (!ph?.id || !ph?.userMedicationId || !ph?.phase || !Number.isFinite(Number(ph.startedAt))) continue;
        if (existingPhaseIds.has(String(ph.id))) { skipped++; continue; }
        if (!knownTreatments.has(String(ph.userMedicationId))) continue;
        db.insert(treatmentPhaseHistory).values({
          id: String(ph.id), userMedicationId: String(ph.userMedicationId), phase: String(ph.phase),
          startedAt: Number(ph.startedAt), endedAt: ph.endedAt != null ? Number(ph.endedAt) : null,
          reason: ph.reason ?? null, createdAt: Number(ph.createdAt ?? Date.now()),
        }).onConflictDoNothing().run();
        created++;
      }
      const existingVitalMedIds = new Set(db.select().from(vitalMedications).all().map((row) => row.id));
      for (const vm of importedVitalMeds) {
        if (!vm?.id || !vm?.name) continue;
        if (existingVitalMedIds.has(String(vm.id))) { skipped++; continue; }
        const times = parseMedTimes(vm.times);
        if (times.length === 0) continue;
        db.insert(vitalMedications).values({
          id: String(vm.id),
          name: String(vm.name),
          dose: vm.dose ?? null,
          kind: normalizeMedKind(vm.kind),
          times: JSON.stringify(times),
          enabled: vm.enabled !== false,
          notes: vm.notes ?? null,
          createdAt: Number(vm.createdAt ?? Date.now()),
          updatedAt: Number(vm.updatedAt ?? Date.now()),
        }).onConflictDoNothing().run();
        created++;
      }
      if (importedVitalMeds.length > 0) {
        queryClient.invalidateQueries({ queryKey: ['vitalMedications'] });
        await syncVitalMedicationReminders(
          db.select().from(vitalMedications).all().map((row) => ({
            id: row.id,
            name: row.name,
            dose: row.dose,
            kindLabel: vitalMedicationKindInfo(row.kind).label,
            times: parseMedTimes(row.times),
            enabled: row.enabled !== false,
          }))
        );
      }
      setImportVisible(false);
      setImportText('');
      setImportFileName('');
      setImportPassword('');
      AppAlert.alert(
        'Backup restaurado',
        `${created} registro(s) importado(s).${skipped ? ` ${skipped} já existiam e foram mantidos.` : ''}`
      );
    } catch (error) {
      AppAlert.alert(
        'Erro na importação',
        error instanceof Error ? error.message : 'Alguns registros não puderam ser importados.'
      );
    }
  };

  const saveNumberSetting = (key: string, text: string, options: { allowZero?: boolean; max?: number } = {}) => {
    const parsed = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0 || (!options.allowZero && parsed === 0)) return;
    const value = options.max != null ? Math.min(options.max, parsed) : parsed;
    updateSetting.mutate({ key, value });
  };

  const handleReset = () => {
    setResetText('');
    setResetVisible(true);
  };

  const confirmReset = async () => {
    if (resetText.trim().toUpperCase() !== 'RESETAR') return;
    try {
      // Backup automático antes de apagar (download na web / compartilhar no Android).
      const backup = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          version: '1.1',
          app: 'Shotsy',
          medications: allMeds,
          treatments: userMeds,
          weights: weightEntries,
          injections: allInjections,
          sideEffects: allSideEffects,
          vitalMedications: db.select().from(vitalMedications).all(),
        },
        null,
        2
      );
      await saveBackupFile(backup, `shotsy-backup-antes-do-reset-${Date.now()}.json`, 'application/json');
    } catch (error) {
      AppAlert.alert(
        'Backup não foi salvo',
        'Não foi possível baixar o backup automático; os dados não foram apagados. ' +
          (error instanceof Error ? error.message : '')
      );
      return;
    }
    try {
      await resetApp.mutateAsync();
      await syncVitalMedicationReminders([]);
      await syncRoutineReminders({});
      await cancelInjectionReminder();
      setResetVisible(false);
      AppAlert.alert('Concluído', 'Backup baixado e dados apagados.');
    } catch {
      AppAlert.alert('Erro', 'Não foi possível resetar o app.');
    }
  };

  const toggleSetting = (key: string, value: boolean) => updateSetting.mutate({ key, value });
  const changeLowStockDoses = (value: number) => {
    const next = Math.min(30, Math.max(1, Math.round(value)));
    updateSetting.mutate({ key: 'stockReminderDoses', value: next });
  };

  const saveReminderTimes = (base: RoutineReminderBase, times: string[]) => {
    updateSetting.mutate({ key: `${base}ReminderTimes`, value: parseMedTimes(times).slice(0, 3) });
  };
  const addReminderTime = (base: RoutineReminderBase, times: string[]) => {
    if (times.length >= 3) return;
    const candidate =
      ['12:00', '08:00', '16:00', '20:00'].find((time) => !times.includes(time)) ?? '12:00';
    saveReminderTimes(base, [...times, candidate]);
  };
  const removeReminderTime = (base: RoutineReminderBase, times: string[], time: string) => {
    if (times.length <= 1) return;
    saveReminderTimes(
      base,
      times.filter((item) => item !== time)
    );
  };
  const changeReminderTime = (base: RoutineReminderBase, times: string[], index: number, time: string) => {
    const next = [...times];
    next[index] = time;
    saveReminderTimes(base, next);
  };

  const renderMultiTimeReminder = (
    base: RoutineReminderBase,
    label: string,
    description: string,
    enabled: boolean,
    times: string[]
  ) => (
    <View key={base} style={styles.reminderBlock}>
      <View style={styles.reminderInlineRow}>
        <View style={styles.reminderInlineInfo}>
          <Text style={styles.settingLabel}>{label}</Text>
          <Text style={styles.settingDesc}>{description}</Text>
        </View>
        <Switch value={enabled} onValueChange={(value) => toggleSetting(`${base}ReminderEnabled`, value)} />
      </View>
      <View style={styles.reminderTimesRow}>
        {times.map((time, index) => (
          <View key={`${base}-${index}`} style={styles.reminderTimeItem}>
            <TimeField
              value={time}
              onChange={(value) => changeReminderTime(base, times, index, value)}
              step={30}
              style={{ width: 106 }}
            />
            {times.length > 1 ? (
              <TouchableOpacity
                onPress={() => removeReminderTime(base, times, time)}
                style={styles.reminderTimeRemove}
                accessibilityRole="button"
                accessibilityLabel={`Remover horário ${time}`}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={20} color="#dc2626" />
              </TouchableOpacity>
            ) : null}
          </View>
        ))}
        {times.length < 3 ? (
          <Button variant="outline" size="small" onPress={() => addReminderTime(base, times)}>
            + Horário
          </Button>
        ) : null}
      </View>
      <Text style={styles.reminderTimesHint}>
        {times.length === 3
          ? 'Máximo de 3 horários por dia.'
          : `${times.length} de 3 horários. Escolha até 3 horários por dia.`}
      </Text>
    </View>
  );

  // -------------------------------------------------------------------------
  // Segurança local (PIN / biometria)
  // -------------------------------------------------------------------------
  const openPinSetup = () => {
    setPinValue('');
    setPinConfirm('');
    setPinError('');
    setPinVisible(true);
  };

  const handleSavePin = async () => {
    if (!isValidPin(pinValue)) {
      setPinError('Use de 4 a 8 dígitos.');
      return;
    }
    if (pinValue !== pinConfirm) {
      setPinError('Os PINs não conferem.');
      return;
    }
    try {
      await updateSetting.mutateAsync({ key: 'securityPinHash', value: hashPin(pinValue) });
      await updateSetting.mutateAsync({ key: 'securityLockEnabled', value: true });
      setPinVisible(false);
      AppAlert.alert(
        'PIN definido',
        'Ao abrir o app ou voltar do segundo plano, ele pedirá o PIN. Guarde bem: não há recuperação sem reinstalar.'
      );
    } catch (error) {
      setPinError(error instanceof Error ? error.message : 'Não foi possível salvar o PIN.');
    }
  };

  const handleLockToggle = async (value: boolean) => {
    if (value) {
      openPinSetup();
      return;
    }
    await updateSetting.mutateAsync({ key: 'securityLockEnabled', value: false });
    await updateSetting.mutateAsync({ key: 'securityPinHash', value: '' });
    await updateSetting.mutateAsync({ key: 'securityBiometricEnabled', value: false });
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Meus tratamentos */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Meus Medicamentos</Text>
          <Button variant="primary" size="small" onPress={openNewTreatment}>
            <Ionicons name="add" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '600' }}> Adicionar</Text>
          </Button>
        </View>

        {activeTreatments.length === 0 && inactiveTreatments.length === 0 ? (
          <Card style={styles.addMedCard} onPress={openNewTreatment}>
            <AppIcon name="medkit" size={26} color="#0284c7" />
            <Text style={styles.addMedTitle}>Nenhum medicamento ainda</Text>
            <Text style={styles.addMedText}>Toque aqui para adicionar seu primeiro medicamento</Text>
          </Card>
        ) : (
          <>
            {activeTreatments.map((med) => (
              <TreatmentCard
                key={med.id}
                med={med}
                onEdit={() => openEditTreatment(med)}
                onDelete={() => confirmDeleteTreatment(med)}
                onToggle={() => toggleTreatmentActive(med)}
                onPhase={() => openPhaseModal(med)}
              />
            ))}
            {inactiveTreatments.map((med) => (
              <TreatmentCard
                key={med.id}
                med={med}
                onEdit={() => openEditTreatment(med)}
                onDelete={() => confirmDeleteTreatment(med)}
                onToggle={() => toggleTreatmentActive(med)}
                onPhase={() => openPhaseModal(med)}
              />
            ))}
          </>
        )}
      </View>

      {/* Catálogo de medicamentos */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Catálogo</Text>
          <View style={styles.catalogActions}>
            <Button variant="outline" size="small" onPress={openNewCatalog}>
              <Ionicons name="add-outline" size={16} color="#0284c7" />
              <Text style={{ color: '#16a34a', fontWeight: '600' }}> Criar</Text>
            </Button>
            <Button
              variant="ghost"
              size="small"
              onPress={() => {
                setCatalogOpen((open) => !open);
                setCatalogQuery('');
              }}
            >
              {catalogOpen ? 'Recolher' : `Ver catálogo (${allMeds.length})`}
            </Button>
          </View>
        </View>
        <Text style={styles.sectionHint}>
          {catalogOpen
            ? 'Doses e titulações conferidas na bula (FDA). Os padrões têm cadeado; os personalizados podem ser editados.'
            : 'Mostrando só os seus medicamentos personalizados. Use "Ver catálogo" para consultar os padrões.'}
        </Text>

        {catalogOpen && (
          <Input
            value={catalogQuery}
            onChangeText={setCatalogQuery}
            placeholder="Buscar por nome ou princípio ativo"
            leftIcon={<Ionicons name="search-outline" size={18} color="#71717a" />}
          />
        )}

        <Card style={styles.catalogCard} tone="calendar">
          {catalogList.length === 0 ? (
            <Text style={styles.emptyCatalog}>
              {catalogOpen ? 'Nenhum medicamento encontrado.' : 'Nenhum medicamento personalizado ainda.'}
            </Text>
          ) : (
            catalogList.map((med, idx) => (
            <View
              key={med.id}
              style={[styles.catalogRow, idx === catalogList.length - 1 && styles.catalogRowLast]}
            >
              <View style={[styles.medIcon, { backgroundColor: `${med.color ?? '#16a34a'}20` }]}>
                <AppIcon name={medIconName(med.icon)} size={22} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={styles.catalogName}>{med.name}</Text>
                  <Badge variant={med.form === 'oral' ? 'info' : 'success'} size="small">
                    {med.form === 'oral' ? 'Oral' : 'Injetável'}
                  </Badge>
                  <Badge variant="default" size="small">{frequencyLabel(med.frequency)}</Badge>
                  {med.isCustom ? (
                    <Badge variant="warning" size="small">Personalizado</Badge>
                  ) : (
                    <Badge variant="default" size="small">Padrão</Badge>
                  )}
                </View>
                <Text style={styles.catalogDetail}>
                  {med.activeIngredient} • {med.concentration}
                </Text>
                <Text style={styles.catalogDetail}>
                  {med.defaultDose ? `Início ${formatDose(med.defaultDose, med.doseUnit)}` : ''}
                  {med.maxDose ? ` • Máximo ${formatDose(med.maxDose, med.doseUnit)}` : ''}
                </Text>
                {med.labelSource ? (
                  <Text style={styles.catalogSource}>
                    <Ionicons name="book-outline" size={11} color="#71717a" /> {med.labelSource}
                  </Text>
                ) : null}
              </View>
              <View style={styles.medActions}>
                {med.isCustom ? (
                  <>
                    <IconButton icon="create-outline" color="#3b82f6" onPress={() => openEditCatalog(med)} label={`Editar ${med.name}`} />
                    <IconButton icon="trash-outline" color="#ef4444" onPress={() => confirmDeleteCatalog(med)} label={`Excluir ${med.name}`} />
                  </>
                ) : (
                  // Os padrões são reescritos pelo seed a cada abertura: editar
                  // não adiantaria (a alteração sumiria). Melhor bloquear.
                  <Ionicons name="lock-closed-outline" size={16} color="#a1a1aa" />
                )}
              </View>
            </View>
            ))
          )}
        </Card>
        <Text style={styles.catalogSource}>
          Referência de dose, não prescrição. Siga sempre a receita do seu médico — as bulas citadas
          são da FDA e as apresentações podem variar no Brasil.
        </Text>
      </View>

      {/* Adesão, faixas e meia-vida */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Adesão e referências</Text>
        <Card style={styles.settingsCard} tone="dose">
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Tolerância de adesão (dias)</Text>
              <Text style={styles.settingDesc}>
                Quantos dias após a data agendada a dose ainda conta como no prazo (0 a 14).
              </Text>
            </View>
            <Input
              value={String(settings?.adherenceToleranceDays ?? 2)}
              onChangeText={(text) => {
                const cleaned = text.replace(/\D/g, '').slice(0, 2);
                const value = Number(cleaned || '0');
                if (cleaned !== '') updateSetting.mutate({ key: 'adherenceToleranceDays', value: Math.min(14, value) });
              }}
              keyboardType="number-pad"
              style={{ width: 72 }}
              accessibilityLabel="Tolerância de adesão em dias"
            />
          </View>
        </Card>

        <Card style={styles.settingsCard} tone="pressure">
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Meia-vida do tratamento (horas)</Text>
              <Text style={styles.settingDesc}>
                {primaryTreatment
                  ? `Usada para estimar o nível no corpo de ${primaryTreatment.name}. Em branco = automática do catálogo.`
                  : 'Cadastre um tratamento ativo para ajustar a meia-vida.'}
              </Text>
            </View>
          </View>
          {primaryTreatment && (
            <View style={styles.cardFieldPadded}>
              <Input
                value={String(
                  Number(settings?.[`halfLifeOverride:${primaryTreatment.id}`]) > 0
                    ? settings?.[`halfLifeOverride:${primaryTreatment.id}`]
                    : ''
                )}
                onChangeText={(text) => {
                  const parsed = parseFloat(text.replace(',', '.'));
                  updateSetting.mutate({
                    key: `halfLifeOverride:${primaryTreatment.id}`,
                    value: Number.isFinite(parsed) && parsed > 0 && parsed <= 2000 ? parsed : 0,
                  });
                }}
                placeholder="Ex.: 168"
                keyboardType="decimal-pad"
                helperText="Estimativa matemática; não é medição nem orientação médica."
              />
            </View>
          )}
        </Card>

        <Card style={styles.settingsCard} tone="effect">
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Alertas de estoque</Text>
              <Text style={styles.settingDesc}>Aviso de validade e de cobertura das próximas doses agendadas.</Text>
            </View>
          </View>
          <View style={styles.rangesGrid}>
            <View style={styles.rangeField}>
              <Text style={styles.rangeLabel}>Avisar validade (dias antes)</Text>
              <Input
                value={Number(settings?.expiryAlertDays) > 0 ? String(settings?.expiryAlertDays) : '30'}
                onChangeText={(text) => saveNumberSetting('expiryAlertDays', text, { max: 365 })}
                keyboardType="number-pad"
                accessibilityLabel="Dias de antecedência do aviso de validade"
              />
            </View>
            <View style={styles.rangeField}>
              <Text style={styles.rangeLabel}>Cobrir próximas N doses</Text>
              <Input
                value={Number(settings?.lowStockUpcomingDoses) > 0 ? String(settings?.lowStockUpcomingDoses) : '3'}
                onChangeText={(text) => saveNumberSetting('lowStockUpcomingDoses', text, { max: 60 })}
                keyboardType="number-pad"
                accessibilityLabel="Quantas próximas doses o estoque deve cobrir"
              />
            </View>
          </View>
        </Card>

        <Card style={styles.settingsCard} tone="weight">
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Medidas e composição</Text>
              <Text style={styles.settingDesc}>Unidade de exibição e quais medidas acompanhar na tela Medidas (valores são salvos em cm).</Text>
            </View>
          </View>
          <View style={[styles.settingRow, { paddingTop: 0 }]}>
            <Text style={styles.settingLabel}>Unidade</Text>
            <View style={styles.themeOptions}>
              {(['cm', 'in'] as const).map((u) => {
                const active = ((settings?.measurementUnit as string) ?? 'cm') === u;
                return (
                  <TouchableOpacity
                    key={u}
                    style={[styles.themeOption, active && styles.themeOptionSelected]}
                    onPress={() => updateSetting.mutate({ key: 'measurementUnit', value: u })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.themeLabel, active && styles.themeLabelSelected]}>{u === 'cm' ? 'cm' : 'polegadas (in)'}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={styles.rangesGrid}>
            {([
              ['waist', 'Cintura'],
              ['hip', 'Quadril'],
              ['abdomen', 'Abdômen'],
              ['chest', 'Tórax'],
              ['arm', 'Braço'],
              ['thigh', 'Coxa'],
              ['neck', 'Pescoço'],
            ] as const).map(([key, label]) => {
              const current = Array.isArray(settings?.trackedMeasurements)
                ? (settings.trackedMeasurements as string[])
                : ['waist', 'hip', 'abdomen', 'chest', 'arm', 'thigh', 'neck'];
              const active = current.includes(key);
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.themeOption, { flexBasis: '30%', flexGrow: 1, alignItems: 'center' }, active && styles.themeOptionSelected]}
                  onPress={() => {
                    const next = active ? current.filter((item) => item !== key) : [...current, key];
                    if (next.length === 0) return;
                    updateSetting.mutate({ key: 'trackedMeasurements', value: next });
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.themeLabel, active && styles.themeLabelSelected]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>

        <Card style={styles.settingsCard} tone="stock">
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Metas diárias</Text>
              <Text style={styles.settingDesc}>Opcionais: aparecem no Início com registro rápido. Deixe em branco para não definir meta.</Text>
            </View>
          </View>
          <View style={styles.rangesGrid}>
            <View style={styles.rangeField}>
              <Text style={styles.rangeLabel}>Água (ml/dia)</Text>
              <Input
                value={Number(settings?.dailyWaterGoalMl) > 0 ? String(settings?.dailyWaterGoalMl) : '2000'}
                onChangeText={(text) => saveNumberSetting('dailyWaterGoalMl', text, { max: 20000 })}
                keyboardType="number-pad"
                accessibilityLabel="Meta diária de água em ml"
              />
            </View>
            <View style={styles.rangeField}>
              <Text style={styles.rangeLabel}>Proteína (g/dia)</Text>
              <Input
                value={Number(settings?.dailyProteinGoalG) > 0 ? String(settings?.dailyProteinGoalG) : ''}
                onChangeText={(text) => saveNumberSetting('dailyProteinGoalG', text, { allowZero: true, max: 1000 })}
                placeholder="Ex.: 100"
                keyboardType="number-pad"
                accessibilityLabel="Meta diária de proteína em gramas"
              />
            </View>
            <View style={styles.rangeField}>
              <Text style={styles.rangeLabel}>Calorias (kcal/dia)</Text>
              <Input
                value={Number(settings?.dailyCalorieGoalKcal) > 0 ? String(settings?.dailyCalorieGoalKcal) : ''}
                onChangeText={(text) => saveNumberSetting('dailyCalorieGoalKcal', text, { allowZero: true, max: 20000 })}
                placeholder="Ex.: 1800"
                keyboardType="number-pad"
                accessibilityLabel="Meta diária de calorias"
              />
            </View>
          </View>
        </Card>

        <Card style={styles.settingsCard} tone="glucose">
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Faixas de referência dos vitais</Text>
              <Text style={styles.settingDesc}>
                Já vem ativado com valores informativos do Ministério da Saúde. Destaca pressão e glicemia acima ou abaixo da sua faixa no Início e nos registros. É editável e não é diagnóstico.
              </Text>
            </View>
            <Switch
              value={settings?.vitalRangesEnabled === true}
              onValueChange={(value) => toggleSetting('vitalRangesEnabled', value)}
            />
          </View>
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Unidade preferida da glicemia</Text>
              <Text style={styles.settingDesc}>Usada ao registrar e nos gráficos. A pressão é sempre em mmHg.</Text>
            </View>
            <View style={styles.themeOptions}>
              {(['mg/dL', 'mmol/L'] as const).map((unit) => {
                const active = ((settings?.glucosePreferredUnit as string) ?? 'mg/dL') === unit;
                return (
                  <TouchableOpacity
                    key={unit}
                    style={[styles.themeOption, active && styles.themeOptionSelected]}
                    onPress={() => updateSetting.mutate({ key: 'glucosePreferredUnit', value: unit })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Usar ${unit}`}
                  >
                    <Text style={[styles.themeLabel, active && styles.themeLabelSelected]}>{unit}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={styles.rangeGroup}>
            <View style={styles.rangeGroupHeader}>
              <ToneIcon name="pulse" tone="pressure" size={15} boxSize={28} />
              <Text style={styles.rangeGroupTitle}>Pressão arterial (mmHg)</Text>
            </View>
            <View style={styles.rangeGroupGrid}>
              {([
                ['pressureSystolicMin', 'Sistólica mín.'],
                ['pressureSystolicMax', 'Sistólica máx.'],
                ['pressureDiastolicMin', 'Diastólica mín.'],
                ['pressureDiastolicMax', 'Diastólica máx.'],
              ] as const).map(([key, label]) => (
                <View key={key} style={styles.rangeField}>
                  <Text style={styles.rangeLabel}>{label}</Text>
                  <Input
                    value={String(settings?.[key] ?? '')}
                    onChangeText={(text) => saveNumberSetting(key, text)}
                    keyboardType="decimal-pad"
                  />
                </View>
              ))}
            </View>
            <Text style={styles.rangeReference}>
              Referência Ministério da Saúde: normal até 120/80 mmHg; pré-hipertensão 121–139/81–89; hipertensão a partir de 140/90. O alerta de “acima da faixa” segue o limite máximo que você definir aqui.
            </Text>
          </View>
          <View style={styles.rangeGroup}>
            <View style={styles.rangeGroupHeader}>
              <ToneIcon name="water" tone="glucose" size={15} boxSize={28} />
              <Text style={styles.rangeGroupTitle}>Glicemia (mg/dL)</Text>
            </View>
            <View style={styles.rangeGroupGrid}>
              {([
                ['glucoseMin', 'Glicemia mínima'],
                ['glucoseMax', 'Glicemia máxima'],
              ] as const).map(([key, label]) => (
                <View key={key} style={styles.rangeField}>
                  <Text style={styles.rangeLabel}>{label}</Text>
                  <Input
                    value={String(settings?.[key] ?? '')}
                    onChangeText={(text) => saveNumberSetting(key, text)}
                    keyboardType="decimal-pad"
                  />
                </View>
              ))}
            </View>
            <Text style={styles.rangeReference}>
              Referência Ministério da Saúde (PCDT Diabete Melito Tipo 2): hipoglicemia abaixo de 70 mg/dL; jejum normal abaixo de 100 mg/dL; alvo pós-prandial/aleatória abaixo de 180 mg/dL. Ajuste a faixa conforme sua orientação profissional.
            </Text>
          </View>
        </Card>
      </View>

      {/* Lembretes */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Lembretes</Text>
        <Text style={styles.sectionHint}>
          Escolha o que quer lembrar e o horário ao lado de cada opção. No celular o alerta toca no aparelho; no navegador as preferências ficam salvas, mas o alerta do sistema não dispara.
        </Text>
        <Card style={styles.settingsCard} tone="diary">
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Injeções</Text>
              <Text style={styles.settingDesc}>
                {notificationsSupported
                  ? reminderState
                  : 'No navegador o alerta não dispara; no celular usa o horário escolhido.'}
              </Text>
            </View>
            <Switch
              value={!!settings?.injectionReminderEnabled}
              onValueChange={(v) => toggleSetting('injectionReminderEnabled', v)}
            />
          </View>
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Horário</Text>
              <Text style={styles.settingDesc}>Quando receber o lembrete</Text>
            </View>
            <TimeField
              value={String(settings?.injectionReminderTime ?? '09:00')}
              onChange={(time) => updateSetting.mutate({ key: 'injectionReminderTime', value: time })}
              step={30}
              style={{ width: 130 }}
            />
          </View>
          <Text style={styles.reminderNote}>
            Lembretes agendados localmente no aparelho. No navegador os alertas do sistema não disparam,
            mas as preferências e horários ficam salvos para quando usar o app no celular.
          </Text>
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Lembrete semanal de pesagem</Text>
              <Text style={styles.settingDesc}>Todo domingo às 09:00 no app do celular. Não substitui orientação profissional.</Text>
            </View>
            <Switch
              value={!!settings?.weeklyWeightReminderEnabled}
              onValueChange={(v) => toggleSetting('weeklyWeightReminderEnabled', v)}
            />
          </View>
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Lembrete semanal de medidas</Text>
              <Text style={styles.settingDesc}>Todo domingo às 09:10 no app do celular.</Text>
            </View>
            <Switch
              value={!!settings?.weeklyMeasuresReminderEnabled}
              onValueChange={(v) => toggleSetting('weeklyMeasuresReminderEnabled', v)}
            />
          </View>
        </Card>

        <Card style={styles.settingsCard} tone="goal">
          {renderMultiTimeReminder(
            'water',
            'Tomar água',
            'Até 3 horários por dia para se hidratar.',
            !!settings?.waterReminderEnabled,
            waterReminderTimes
          )}
          {renderMultiTimeReminder(
            'pressure',
            'Medir a pressão',
            'Até 3 horários por dia para lembrar de medir.',
            !!settings?.pressureReminderEnabled,
            pressureReminderTimes
          )}
          {renderMultiTimeReminder(
            'glucose',
            'Medir a glicemia',
            'Até 3 horários por dia para lembrar de medir.',
            !!settings?.glucoseReminderEnabled,
            glucoseReminderTimes
          )}

          <View style={[styles.reminderBlock, styles.reminderBlockLast]}>
            <View style={styles.reminderInlineRow}>
              <View style={styles.reminderInlineInfo}>
                <Text style={styles.settingLabel}>Estoque acabando</Text>
                <Text style={styles.settingDesc}>
                  {stockReminderPlan
                    ? `Próximo aviso: ${formatDateOnly(stockReminderPlan.at)} às ${new Date(stockReminderPlan.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                    : 'Avisa quando o estoque chega a 2 doses ou perto da validade.'}
                </Text>
              </View>
              <View style={styles.reminderInlineControls}>
                <TimeField
                  value={String(settings?.stockReminderTime ?? '09:00')}
                  onChange={(time) => updateSetting.mutate({ key: 'stockReminderTime', value: time })}
                  step={30}
                  style={{ width: 108 }}
                />
                <Switch
                  value={!!settings?.stockReminderEnabled}
                  onValueChange={(v) => toggleSetting('stockReminderEnabled', v)}
                />
              </View>
            </View>
            <View style={styles.stockThresholdRow}>
              <View style={{ flex: 1, minWidth: 150 }}>
                <Text style={styles.settingLabel}>Avisar quando restarem</Text>
                <Text style={styles.settingDesc}>
                  Quantidade de doses restantes que dispara o aviso (1 a 30).
                </Text>
              </View>
              <View style={styles.stepperRow}>
                <TouchableOpacity
                  style={[styles.stepperBtn, lowStockDoses <= 1 && styles.stepperBtnDisabled]}
                  onPress={() => changeLowStockDoses(lowStockDoses - 1)}
                  disabled={lowStockDoses <= 1}
                  accessibilityRole="button"
                  accessibilityLabel="Diminuir quantidade de doses do aviso"
                >
                  <Ionicons name="remove" size={18} color="#0369a1" />
                </TouchableOpacity>
                <Text style={styles.stepperValue}>{lowStockDoses}</Text>
                <TouchableOpacity
                  style={[styles.stepperBtn, lowStockDoses >= 30 && styles.stepperBtnDisabled]}
                  onPress={() => changeLowStockDoses(lowStockDoses + 1)}
                  disabled={lowStockDoses >= 30}
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar quantidade de doses do aviso"
                >
                  <Ionicons name="add" size={18} color="#0369a1" />
                </TouchableOpacity>
              </View>
            </View>
          </View>
          <Text style={styles.reminderNote}>
            {notificationsSupported
              ? routineReminderState
              : 'No navegador os lembretes do sistema não disparam; no app do celular eles são agendados automaticamente.'}
          </Text>
        </Card>
      </View>

      {/* Backup & Dados */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Backup & Dados</Text>
        <Card style={styles.settingsCard} tone="stock">
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <Button variant="outline" fullWidth onPress={() => setExportVisible(true)}>
              <Ionicons name="download-outline" size={18} color="#0284c7" />
              <Text style={{ color: '#16a34a', fontWeight: '600' }}> Exportar Backup</Text>
            </Button>
          </View>
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <Button variant="outline" fullWidth onPress={() => { setImportFileName(''); setImportVisible(true); }}>
              <Ionicons name="cloud-upload-outline" size={18} color="#3b82f6" />
              <Text style={{ color: '#3b82f6', fontWeight: '600' }}> Restaurar Backup</Text>
            </Button>
          </View>
        </Card>
      </View>

      {/* Backup automático e armazenamento */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Backup automático</Text>
        <Card style={styles.settingsCard} tone="goal">
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Backup periódico</Text>
              <Text style={styles.settingDesc}>
                Baixa um JSON completo no aparelho a cada intervalo. Nada é enviado para servidores.
              </Text>
            </View>
            <Switch
              value={!!settings?.autoBackupEnabled}
              onValueChange={(value) => toggleSetting('autoBackupEnabled', value)}
            />
          </View>
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Intervalo</Text>
              <Text style={styles.settingDesc}>
                {Number(settings?.lastAutoBackupAt) > 0
                  ? `Último backup automático: ${formatDate(Number(settings?.lastAutoBackupAt))}`
                  : 'Ainda não executado'}
              </Text>
            </View>
            <View style={styles.themeOptions}>
              {AUTO_BACKUP_INTERVAL_DAYS.map((days) => {
                const active = Number(settings?.autoBackupIntervalDays ?? 7) === days;
                return (
                  <TouchableOpacity
                    key={days}
                    style={[styles.themeOption, active && styles.themeOptionSelected]}
                    onPress={() => updateSetting.mutate({ key: 'autoBackupIntervalDays', value: days })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Backup a cada ${days} dias`}
                  >
                    <Text style={[styles.themeLabel, active && styles.themeLabelSelected]}>{days}d</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Armazenamento persistente</Text>
              <Text style={styles.settingDesc}>
                {persistStatus === 'granted'
                  ? 'Concedido: o navegador não deve limpar os dados automaticamente.'
                  : persistStatus === 'denied'
                  ? 'Não concedido: o navegador pode remover os dados se faltar espaço. Use backup.'
                  : 'Disponível apenas na versão web (navegador).'}
              </Text>
            </View>
            {persistStatus !== 'unsupported' && (
              <Button
                variant="outline"
                size="small"
                onPress={async () => {
                  const result = await requestPersistentStorage();
                  setPersistStatus(result);
                  AppAlert.alert(
                    'Armazenamento',
                    result === 'granted'
                      ? 'Armazenamento persistente concedido.'
                      : 'O navegador não concedeu armazenamento persistente. Continue exportando backups.'
                  );
                }}
              >
                Solicitar
              </Button>
            )}
          </View>
        </Card>
      </View>

      {/* Aparência */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Aparência</Text>
        <Card style={styles.settingsCard} tone="calendar">
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Tema</Text>
            <View style={styles.themeOptions}>
              {(['system', 'light', 'dark'] as const).map((theme) => (
                <TouchableOpacity
                  key={theme}
                  style={[styles.themeOption, scheme === theme && styles.themeOptionSelected]}
                  onPress={() => setScheme(theme)}
                >
                  <Text style={[styles.themeLabel, scheme === theme && styles.themeLabelSelected]}>
                    {theme === 'system' ? 'Sistema' : theme === 'light' ? 'Claro' : 'Escuro'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Idioma</Text>
            <Text style={styles.settingDesc}>Português (Brasil)</Text>
          </View>
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <Text style={styles.settingLabel}>Unidades</Text>
            <Text style={styles.settingDesc}>Sistema métrico (kg/cm)</Text>
          </View>
        </Card>
      </View>

      {/* Segurança */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Segurança</Text>
        <Card style={styles.settingsCard} tone="alert">
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Bloqueio por PIN</Text>
              <Text style={styles.settingDesc}>
                Pede o PIN ao abrir e ao voltar do segundo plano
              </Text>
            </View>
            <Switch value={!!settings?.securityLockEnabled} onValueChange={handleLockToggle} />
          </View>
          {settings?.securityLockEnabled && (
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>PIN cadastrado</Text>
              <Button variant="outline" size="small" onPress={openPinSetup}>
                Alterar PIN
              </Button>
            </View>
          )}
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Biometria</Text>
              <Text style={styles.settingDesc}>
                {Platform.OS === 'web'
                  ? 'Disponível apenas no app Android'
                  : bioAvailable
                  ? 'Digital ou reconhecimento facial'
                  : 'Nenhuma biometria cadastrada no aparelho'}
              </Text>
            </View>
            <Switch
              value={!!settings?.securityBiometricEnabled}
              disabled={!settings?.securityLockEnabled || !bioAvailable}
              onValueChange={(value) =>
                updateSetting.mutate({ key: 'securityBiometricEnabled', value })
              }
            />
          </View>
        </Card>
      </View>

      {/* Privacidade */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Privacidade</Text>
        <Card style={styles.settingsCard} tone="stock">
          <View style={[styles.settingRow, styles.settingRowLast]}>
            <Ionicons name="lock-closed-outline" size={18} color="#0284c7" />
            <Text style={[styles.settingDesc, { flex: 1 }]}>
              Os dados de saúde ficam somente neste dispositivo (SQLite local no navegador ou no aparelho). O servidor hospeda apenas os arquivos do app e a área administrativa; nenhum registro de saúde é enviado.
            </Text>
          </View>
        </Card>
      </View>

      {/* Sobre */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Sobre</Text>
        <Card style={styles.settingsCard} tone="calendar">
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Versão</Text>
            <Text style={styles.infoValue}>{appVersion}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Banco de dados</Text>
            <Text style={styles.infoValue}>SQLite local</Text>
          </View>
          <View style={[styles.infoRow, styles.settingRowLast]}>
            <Text style={styles.infoLabel}>Dados salvos</Text>
            <Text style={styles.infoValue}>
              {userMeds.length} tratamento(s) • {weightEntries.length} peso(s)
            </Text>
          </View>
          <View style={[styles.infoRow, { flexDirection: 'column', gap: 4 }]}>
            <Text style={styles.infoLabel}>Dados nutricionais</Text>
            <Text style={styles.settingDesc}>
              Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição revisada e ampliada — NEPA/UNICAMP, 2011.
              {'\n'}Citação: NEPA/UNICAMP. Tabela Brasileira de Composição de Alimentos (TACO). 4. ed. rev. e ampl. Campinas: NEPA-UNICAMP, 2011.
              {'\n'}Licença: é permitida a reprodução parcial ou total desta obra, desde que citada a fonte. © 2011 NEPA/UNICAMP.
              {'\n'}Os valores são médias por 100 g; o app não interpreta valores nem prescreve dieta.
            </Text>
          </View>
          <View style={{ padding: 16 }}>
            <Button variant="destructive" fullWidth onPress={handleReset}>
              <Ionicons name="trash-outline" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '600' }}> Resetar App</Text>
            </Button>
          </View>
        </Card>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Shotsy v{appVersion}</Text>
        <Text style={styles.footerText}>Dados salvos localmente • Privacidade total</Text>
      </View>

      {/* ------------------------------- Modais ------------------------------- */}
      <TreatmentModal
        visible={treatmentVisible}
        onClose={closeTreatment}
        onSave={handleTreatmentSave}
        form={treatmentForm}
        setForm={setTreatmentForm}
        allMeds={allMeds}
        isEditing={!!editingTreatment}
        saving={createUserMed.isPending || updateUserMed.isPending}
      />

      <CatalogModal
        visible={catalogVisible}
        onClose={closeCatalog}
        onSave={handleCatalogSave}
        form={catalogForm}
        setForm={setCatalogForm}
        isEditing={!!editingCatalog}
        saving={createMed.isPending || updateMed.isPending}
      />

      <Modal visible={exportVisible} animationType="slide" transparent onRequestClose={() => setExportVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setExportVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Exportar Backup</Text>
              <TouchableOpacity onPress={() => setExportVisible(false)} hitSlop={12}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <Text style={styles.modalSectionTitle}>Formato</Text>
              <View style={styles.exportOptions}>
                {(['json', 'csv'] as const).map((fmt) => (
                  <TouchableOpacity
                    key={fmt}
                    style={[styles.exportOption, exportType === fmt && styles.exportOptionSelected]}
                    onPress={() => setExportType(fmt)}
                  >
                    <Text style={[styles.exportLabel, exportType === fmt && styles.exportLabelSelected]}>
                      {fmt.toUpperCase()}
                    </Text>
                    <Text style={styles.exportDesc}>
                      {fmt === 'json' ? 'Estrutura completa' : 'Para planilhas'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {exportType === 'json' && (
                <>
                  <View style={styles.settingRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.settingLabel}>Proteger com senha</Text>
                      <Text style={styles.settingDesc}>
                        Criptografa o arquivo (AES-256). Sem a senha não há como restaurar.
                      </Text>
                    </View>
                    <Switch value={exportEncrypt} onValueChange={setExportEncrypt} />
                  </View>
                  {exportEncrypt && (
                    <Input
                      label="Senha do backup"
                      value={exportPassword}
                      onChangeText={setExportPassword}
                      secureTextEntry
                      placeholder="mínimo 8 caracteres"
                      helperText="Guarde esta senha. Ela não fica salva no app."
                    />
                  )}
                </>
              )}
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setExportVisible(false)}>Cancelar</Button>
              <Button variant="primary" onPress={handleExport}>Exportar</Button>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={importVisible} animationType="slide" transparent onRequestClose={() => setImportVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setImportVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Restaurar Backup</Text>
              <TouchableOpacity onPress={() => setImportVisible(false)} hitSlop={12}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <Text style={styles.settingDesc}>
                Escolha o arquivo de backup exportado pelo Shotsy (.json ou .shotsy.json, inclusive com senha) ou cole o
                conteúdo abaixo. Nada é enviado para servidores.
              </Text>
              <Button variant="outline" fullWidth onPress={handlePickBackupFile}>
                <Ionicons name="document-attach-outline" size={18} color="#3b82f6" />
                <Text style={{ color: '#3b82f6', fontWeight: '700' }}> Escolher arquivo de backup</Text>
              </Button>
              {importFileName ? (
                <Text style={styles.importFileHint}>Arquivo selecionado: {importFileName}</Text>
              ) : null}
              <Text style={styles.modalSectionTitle}>Ou cole o conteúdo do arquivo .json exportado</Text>
              <Input
                value={importText}
                onChangeText={setImportText}
                placeholder='{"medications": [...], "treatments": [...]}'
                multiline
                numberOfLines={6}
                inputStyle={{ minHeight: 140 }}
              />
              <Input
                label="Senha (se criptografado)"
                value={importPassword}
                onChangeText={setImportPassword}
                secureTextEntry
                placeholder="Somente para backups protegidos"
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setImportVisible(false)}>Cancelar</Button>
              <Button variant="primary" onPress={handleImport}>Restaurar</Button>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={phaseVisible} animationType="slide" transparent onRequestClose={() => setPhaseVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPhaseVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Fase do tratamento</Text>
              <TouchableOpacity onPress={() => setPhaseVisible(false)} hitSlop={12} accessibilityLabel="Fechar">
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.settingDesc}>
                A fase é definida por você. O app não decide nem sugere quando mudar.
              </Text>
              <View style={styles.rangesGrid}>
                {TREATMENT_PHASES.map((phase) => {
                  const active = phaseValue === phase.id;
                  return (
                    <TouchableOpacity
                      key={phase.id}
                      style={[styles.themeOption, { flexBasis: '46%', flexGrow: 1, paddingVertical: 12 }, active && styles.themeOptionSelected]}
                      onPress={() => setPhaseValue(phase.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.themeLabel, active && styles.themeLabelSelected]}>{phase.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.settingDesc}>
                {TREATMENT_PHASES.find((item) => item.id === phaseValue)?.description}
              </Text>
              <DateField label="Início da fase" value={phaseDate} onChange={setPhaseDate} />
              <Input
                label="Motivo / observação (opcional)"
                value={phaseReason}
                onChangeText={setPhaseReason}
                placeholder="Ex.: conforme orientação médica"
                multiline
                numberOfLines={2}
              />
              {(phaseValue === 'maintenance' || phaseValue === 'reduction') && (
                <Text style={styles.settingDesc}>
                  Plano livre: dose e intervalo podem ser ajustados em “Editar tratamento”. {PHASE_DOSE_NOTICE}
                </Text>
              )}
              {phaseValue === 'off' && (
                <Text style={styles.settingDesc}>
                  Pós-tratamento: o agendamento de doses fica pausado; peso, medidas, composição, alimentação e diário continuam. É possível retomar depois.
                </Text>
              )}
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setPhaseVisible(false)}>Cancelar</Button>
              <Button variant="primary" onPress={requestPhaseSave} loading={setTreatmentPhase.isPending}>Salvar fase</Button>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={pinVisible} transparent animationType="fade" onRequestClose={() => setPinVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPinVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Definir PIN</Text>
              <TouchableOpacity onPress={() => setPinVisible(false)} hitSlop={12}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <Text style={styles.settingDesc}>
                Use de 4 a 8 dígitos. O PIN fica apenas neste dispositivo e não pode ser recuperado.
              </Text>
              <Input
                label="PIN"
                value={pinValue}
                onChangeText={(value) => {
                  setPinValue(value.replace(/\D/g, '').slice(0, 8));
                  setPinError('');
                }}
                secureTextEntry
                keyboardType="numeric"
                placeholder="••••"
                autoFocus
              />
              <Input
                label="Confirmar PIN"
                value={pinConfirm}
                onChangeText={(value) => {
                  setPinConfirm(value.replace(/\D/g, '').slice(0, 8));
                  setPinError('');
                }}
                secureTextEntry
                keyboardType="numeric"
                placeholder="••••"
              />
              {pinError ? <Text style={styles.pinError}>{pinError}</Text> : null}
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setPinVisible(false)}>Cancelar</Button>
              <Button variant="primary" onPress={handleSavePin} loading={updateSetting.isPending}>
                Salvar PIN
              </Button>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={resetVisible} transparent animationType="fade" onRequestClose={() => setResetVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setResetVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Resetar app</Text>
              <TouchableOpacity onPress={() => setResetVisible(false)} hitSlop={12} accessibilityLabel="Fechar">
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.settingDesc}>
                Isso apaga TODOS os dados (medicamentos, injeções, efeitos, pesos, diário, estoque e vitais).
                Um backup JSON será baixado automaticamente antes de apagar.
              </Text>
              <Input
                label="Digite RESETAR para confirmar"
                value={resetText}
                onChangeText={setResetText}
                autoCapitalize="characters"
                placeholder="RESETAR"
                accessibilityLabel="Digite RESETAR para confirmar"
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setResetVisible(false)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                onPress={confirmReset}
                loading={resetApp.isPending}
                disabled={resetText.trim().toUpperCase() !== 'RESETAR'}
              >
                Baixar backup e apagar
              </Button>
            </View>
          </View>
        </View>
      </Modal>

    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Componentes auxiliares
// ---------------------------------------------------------------------------

function IconButton({ icon, color, onPress, label }: { icon: any; color: string; onPress: () => void; label?: string }) {
  return (
    <TouchableOpacity
      style={styles.iconButton}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={label ?? icon}
    >
      <Ionicons name={icon} size={18} color={color} />
    </TouchableOpacity>
  );
}

function TreatmentCard({
  med,
  onEdit,
  onDelete,
  onToggle,
  onPhase,
}: {
  med: UserMedicationWithInfo;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
  onPhase?: () => void;
}) {
  const steps = parseJson<{ week?: number; day?: number; dose: number }[]>(med.titrationSchedule, []);
  const currentStep = med.titrationStep ?? 0;

  return (
    <Card style={styles.medCard}>
      <View style={styles.medCardHeader}>
        <View style={[styles.medIcon, { backgroundColor: `${med.color ?? '#16a34a'}20` }]}>
          <AppIcon name={medIconName(med.icon)} size={22} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.medName}>{med.name}</Text>
            {med.isActive ? (
              <Badge variant="success" size="small">Ativo</Badge>
            ) : (
              <Badge variant="default" size="small">Encerrado</Badge>
            )}
          </View>
          <Text style={styles.medDetail}>
            {formatDose(med.currentDose, med.doseUnit)} •{' '}
            {med.intervalDays ? `a cada ${med.intervalDays} dias` : frequencyLabel(med.frequency)}
            {med.holdDose ? ' • dose mantida' : ''}
            {med.form === 'oral' ? ' • comprimido' : ''}
          </Text>
          <Text style={styles.medDetail}>Iniciado em {formatDateOnly(med.startDate)}</Text>
        </View>
        <View style={styles.medActions}>
          <IconButton icon="create-outline" color="#3b82f6" onPress={onEdit} label="Editar tratamento" />
          <IconButton icon="trash-outline" color="#ef4444" onPress={onDelete} label="Excluir tratamento" />
        </View>
      </View>

      {steps.length > 0 && (
        <View style={styles.titrationSection}>
          <Text style={styles.titrationTitle}>Plano de Titulação</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.titrationSteps}>
              {steps.map((step, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.titrationStep,
                    idx === currentStep && styles.titrationStepActive,
                    idx < currentStep && styles.titrationStepDone,
                  ]}
                >
                  <View
                    style={[
                      styles.titrationStepNum,
                      idx <= currentStep && styles.titrationStepNumActive,
                    ]}
                  >
                    <Text style={styles.titrationStepNumText}>{idx + 1}</Text>
                  </View>
                  <View>
                    <Text style={styles.titrationWeek}>{titrationStepLabel(step)}</Text>
                    <Text style={styles.titrationDose}>{formatDose(step.dose, med.doseUnit)}</Text>
                  </View>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}

      <View style={styles.treatmentFooter}>
        {onPhase && (
          <Button variant="ghost" size="small" onPress={onPhase}>
            Fase do tratamento
          </Button>
        )}
        <Button variant="ghost" size="small" onPress={onToggle}>
          {med.isActive ? 'Encerrar tratamento' : 'Reativar tratamento'}
        </Button>
      </View>
    </Card>
  );
}

function TreatmentModal({ visible, onClose, onSave, form, setForm, allMeds, isEditing, saving }: any) {
  const [query, setQuery] = useState('');

  const filteredMeds = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return allMeds;
    return allMeds.filter((med: any) =>
      `${med.name} ${med.brandName ?? ''} ${med.activeIngredient}`.toLowerCase().includes(term)
    );
  }, [allMeds, query]);

  if (!visible) return null;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{isEditing ? 'Editar Medicamento' : 'Adicionar Medicamento'}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={12}>
              <Ionicons name="close-outline" size={22} color="#71717a" />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={styles.modalBody}>
            <Text style={styles.modalSectionTitle}>Medicamento</Text>
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar por nome ou princípio ativo"
              leftIcon={<Ionicons name="search-outline" size={18} color="#71717a" />}
            />
            <View style={styles.medOptions}>
              {filteredMeds.length === 0 && (
                <Text style={styles.emptyCatalog}>Nenhum medicamento encontrado.</Text>
              )}
              {filteredMeds.map((med: any) => (
                <TouchableOpacity
                  key={med.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Selecionar ${med.name}`}
                  style={[styles.medOption, form.medicationId === med.id && styles.medOptionSelected]}
                  onPress={() =>
                    setForm({
                      ...form,
                      medicationId: med.id,
                      currentDose: String(med.defaultDose ?? form.currentDose ?? ''),
                      doseUnit: med.doseUnit ?? form.doseUnit,
                      frequency: med.frequency ?? form.frequency,
                    })
                  }
                >
                  <View style={[styles.medOptionIcon, { backgroundColor: `${med.color ?? '#16a34a'}20` }]}>
                    <AppIcon name={medIconName(med.icon)} size={18} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.medOptionName}>{med.name}</Text>
                    <Text style={styles.medOptionDetail}>
                      {med.activeIngredient} • {frequencyLabel(med.frequency)}
                    </Text>
                    <Text style={styles.medOptionDetail}>
                      {med.defaultDose != null ? `Início ${formatDose(med.defaultDose, med.doseUnit)}` : ''}
                      {med.maxDose != null ? ` • máx. ${formatDose(med.maxDose, med.doseUnit)}` : ''}
                    </Text>
                    {med.concentration ? (
                      <Text style={styles.medOptionHint}>{med.concentration}</Text>
                    ) : null}
                  </View>
                  {form.medicationId === med.id && <Ionicons name="checkmark-circle" size={18} color="#0284c7" />}
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.formRow}>
              <Input
                label="Dose Atual *"
                value={String(form.currentDose ?? '')}
                onChangeText={(v) => setForm({ ...form, currentDose: v })}
                placeholder="Ex: 0.5"
                keyboardType="decimal-pad"
                style={{ flex: 1 }}
              />
              <Input
                label="Unidade"
                value={form.doseUnit}
                onChangeText={(v) => setForm({ ...form, doseUnit: v })}
                placeholder="mg"
                style={{ width: 100 }}
              />
            </View>

            <Text style={styles.modalSectionTitle}>A cada quantos dias é a toma?</Text>
            <View style={[styles.dayOptions, { flexWrap: 'wrap' }]}>
              <TouchableOpacity
                style={[styles.dayOpt, { minWidth: 74 }, form.intervalDays == null && styles.dayOptSelected]}
                onPress={() => setForm({ ...form, intervalDays: null })}
              >
                <Text style={[styles.dayOptLabel, form.intervalDays == null && styles.dayOptLabelSelected]}>
                  Semanal
                </Text>
              </TouchableOpacity>
              {[5, 7, 10, 14, 15, 30].map((dias) => (
                <TouchableOpacity
                  key={dias}
                  style={[styles.dayOpt, { minWidth: 46 }, form.intervalDays === dias && styles.dayOptSelected]}
                  onPress={() => setForm({ ...form, intervalDays: dias })}
                >
                  <Text style={[styles.dayOptLabel, form.intervalDays === dias && styles.dayOptLabelSelected]}>
                    {dias}d
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.modalHint}>
              {form.intervalDays && form.intervalDays !== 7
                ? `Uma aplicação a cada ${form.intervalDays} dias, contando da data de início.`
                : 'Semanal usa o dia da semana abaixo. Para diário, escolha "Diária" na frequência.'}
            </Text>

            <Text style={styles.modalSectionTitle}>Frequência</Text>
            <View style={styles.freqOptions}>
              {FREQUENCY_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.value}
                  style={[styles.freqOpt, form.frequency === opt.value && styles.freqOptSelected]}
                  onPress={() => setForm({ ...form, frequency: opt.value })}
                >
                  <Text style={[styles.freqOptLabel, form.frequency === opt.value && styles.freqOptLabelSelected]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {form.frequency === 'weekly' && (form.intervalDays == null || form.intervalDays === 7) && (
              <>
                <Text style={styles.modalSectionTitle}>Dia da toma</Text>
                <View style={styles.dayOptions}>
                  {WEEK_DAYS.map((day, idx) => (
                    <TouchableOpacity
                      key={day}
                      style={[styles.dayOpt, form.injectionDay === idx && styles.dayOptSelected]}
                      onPress={() => setForm({ ...form, injectionDay: idx })}
                    >
                      <Text style={[styles.dayOptLabel, form.injectionDay === idx && styles.dayOptLabelSelected]}>
                        {day}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <View style={styles.settingRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.settingLabel}>Manter a dose</Text>
                <Text style={styles.settingDesc}>
                  Não aumenta a dose com o tempo (ignora a titulação)
                </Text>
              </View>
              <Switch
                value={!!form.holdDose}
                onValueChange={(v) => setForm({ ...form, holdDose: v })}
              />
            </View>

            <TimeField
              label="Horário"
              value={form.injectionTime}
              onChange={(time) => setForm({ ...form, injectionTime: time })}
              step={30}
              helperText="Horário em que a aplicação deve aparecer na agenda"
            />

            <DateField
              label="Data de Início"
              value={form.startDate}
              onChange={(ms) => setForm({ ...form, startDate: ms })}
            />

            <Input
              label="Observações"
              value={form.notes}
              onChangeText={(v) => setForm({ ...form, notes: v })}
              placeholder="Notas sobre o tratamento..."
              multiline
              numberOfLines={3}
            />
            <Text style={styles.modalHint}>
              Este app não substitui orientação médica. Siga sempre a prescrição.
            </Text>
          </ScrollView>

          <View style={styles.modalFooter}>
            <Button variant="outline" onPress={onClose}>Cancelar</Button>
            <Button variant="primary" onPress={onSave} loading={saving}>
              {isEditing ? 'Salvar alterações' : 'Adicionar'}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function CatalogModal({ visible, onClose, onSave, form, setForm, isEditing, saving }: any) {
  if (!visible) return null;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {isEditing ? 'Editar Medicamento' : 'Novo Medicamento'}
            </Text>
            <TouchableOpacity onPress={onClose} hitSlop={12}>
              <Ionicons name="close-outline" size={22} color="#71717a" />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={styles.modalBody}>
            <Input
              label="Nome *"
              value={form.name}
              onChangeText={(v) => setForm({ ...form, name: v })}
              placeholder="Ex: Saxenda"
              autoCapitalize="words"
            />
            <Input
              label="Nome comercial"
              value={form.brandName}
              onChangeText={(v) => setForm({ ...form, brandName: v })}
              placeholder="Ex: Saxenda"
              autoCapitalize="words"
            />
            <Input
              label="Princípio ativo *"
              value={form.activeIngredient}
              onChangeText={(v) => setForm({ ...form, activeIngredient: v })}
              placeholder="Ex: Liraglutida"
              autoCapitalize="words"
            />
            <Input
              label="Concentração"
              value={form.concentration}
              onChangeText={(v) => setForm({ ...form, concentration: v })}
              placeholder="Ex: 6mg/mL"
            />
            <View style={styles.formRow}>
              <Input
                label="Dose padrão"
                value={String(form.defaultDose ?? '')}
                onChangeText={(v) => setForm({ ...form, defaultDose: v })}
                placeholder="Ex: 0.6"
                keyboardType="decimal-pad"
                style={{ flex: 1 }}
              />
              <Input
                label="Unidade"
                value={form.doseUnit}
                onChangeText={(v) => setForm({ ...form, doseUnit: v })}
                placeholder="mg"
                style={{ width: 100 }}
              />
            </View>
            <Input
              label="Dose máxima"
              value={String(form.maxDose ?? '')}
              onChangeText={(v) => setForm({ ...form, maxDose: v })}
              placeholder="Ex: 3.0"
              keyboardType="decimal-pad"
            />
            <Input
              label="Meia-vida (horas)"
              value={String(form.halfLifeHours ?? '')}
              onChangeText={(v) => setForm({ ...form, halfLifeHours: v })}
              placeholder="Opcional — ex.: 168"
              keyboardType="decimal-pad"
              helperText="Usada apenas para estimar o nível no corpo. Em branco = curva indisponível."
            />

            <Input
              label="Intervalo mínimo entre aplicações (dias)"
              value={String(form.minIntervalDays ?? '')}
              onChangeText={(v) => setForm({ ...form, minIntervalDays: v })}
              placeholder="Opcional — ex.: 7"
              keyboardType="number-pad"
              helperText="Usado no Planejador para avisar quando o intervalo escolhido for menor que o mínimo cadastrado."
            />

            <Text style={styles.modalSectionTitle}>Frequência</Text>
            <View style={styles.freqOptions}>
              {FREQUENCY_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.value}
                  style={[styles.freqOpt, form.frequency === opt.value && styles.freqOptSelected]}
                  onPress={() => setForm({ ...form, frequency: opt.value })}
                >
                  <Text style={[styles.freqOptLabel, form.frequency === opt.value && styles.freqOptLabelSelected]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.modalSectionTitle}>Cor</Text>
            <View style={styles.colorRow}>
              {MED_COLORS.map((color) => (
                <TouchableOpacity
                  key={color}
                  style={[styles.colorSwatch, { backgroundColor: color }, form.color === color && styles.colorSwatchSelected]}
                  onPress={() => setForm({ ...form, color })}
                />
              ))}
            </View>

            <Text style={styles.modalSectionTitle}>Ícone</Text>
            <View style={styles.colorRow}>
              {MED_ICONS.map((icon) => (
                <TouchableOpacity
                  key={icon}
                  style={[styles.iconSwatch, form.icon === icon && styles.iconSwatchSelected]}
                  onPress={() => setForm({ ...form, icon })}
                >
                  <AppIcon name={medIconName(icon)} size={18} />
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          <View style={styles.modalFooter}>
            <Button variant="outline" onPress={onClose}>Cancelar</Button>
            <Button variant="primary" onPress={onSave} loading={saving}>
              {isEditing ? 'Salvar alterações' : 'Criar medicamento'}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 96, gap: 20 },

  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  sectionHint: { fontSize: 12, color: '#71717a' },

  // Tratamentos
  medCard: { padding: 0, overflow: 'hidden' },
  medCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  medIcon: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  medIconText: { fontSize: 24 },
  medName: { fontSize: 17, fontWeight: '700', color: '#18181b' },
  medDetail: { fontSize: 13, color: '#71717a', marginTop: 2 },
  medActions: { flexDirection: 'row', gap: 6 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  titrationSection: { padding: 16, borderTopWidth: 1, borderTopColor: '#e4e9f0', backgroundColor: '#f2f5f9' },
  titrationTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 12 },
  titrationSteps: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  titrationStep: {
    width: 92,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e4e9f0',
  },
  titrationStepDone: { backgroundColor: '#f0fdf4', borderColor: '#16a34a' },
  titrationStepActive: { backgroundColor: '#fff', borderColor: '#16a34a', borderWidth: 2 },
  titrationStepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#e4e9f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  titrationStepNumActive: { backgroundColor: '#16a34a' },
  titrationStepNumText: { color: '#3f3f46', fontWeight: '700', fontSize: 12 },
  titrationWeek: { fontSize: 11, color: '#71717a' },
  titrationDose: { fontSize: 13, fontWeight: '600', color: '#18181b' },
  treatmentFooter: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#e4e9f0',
    alignItems: 'flex-end',
  },

  addMedCard: { padding: 30, alignItems: 'center', backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', borderWidth: 2, borderStyle: 'dashed' },
  addMedIcon: { fontSize: 32, marginBottom: 8 },
  addMedTitle: { fontSize: 16, fontWeight: '700', color: '#166534', marginBottom: 4 },
  addMedText: { fontSize: 13, color: '#16a34a', textAlign: 'center' },

  // Catálogo
  catalogCard: { padding: 0 },
  catalogActions: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  emptyCatalog: { padding: 18, fontSize: 13, color: '#71717a', textAlign: 'center' },
  catalogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#eef2f7',
  },
  catalogRowLast: { borderBottomWidth: 0 },
  catalogName: { fontSize: 15, fontWeight: '600', color: '#18181b' },
  catalogDetail: { fontSize: 12, color: '#71717a', marginTop: 2 },
  catalogSource: { fontSize: 10.5, color: '#8b8b93', marginTop: 4, fontStyle: 'italic' },

  // Configurações genéricas
  settingsCard: { padding: 0 },
  cardFieldPadded: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  reminderBlock: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e4e9f0',
  },
  reminderBlockLast: { borderBottomWidth: 0, paddingBottom: 8 },
  reminderInlineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reminderInlineInfo: { flex: 1, minWidth: 150 },
  reminderInlineControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reminderTimesRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  reminderTimeItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  reminderTimeRemove: { width: 26, height: 44, alignItems: 'center', justifyContent: 'center' },
  reminderTimesHint: { fontSize: 11.5, color: '#6b6b6b', lineHeight: 15 },
  stockThresholdRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#e0f2fe', alignItems: 'center', justifyContent: 'center' },
  stepperBtnDisabled: { opacity: 0.4 },
  stepperValue: { minWidth: 28, textAlign: 'center', fontSize: 18, fontWeight: '800', color: '#18181b' },
  reminderNote: { fontSize: 11.5, color: '#71717a', paddingHorizontal: 16, paddingBottom: 14, lineHeight: 16 },
  importFileHint: { fontSize: 12.5, fontWeight: '600', color: '#166534', lineHeight: 18 },
  pinError: { fontSize: 12.5, color: '#ef4444', fontWeight: '600' },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e4e9f0',
  },
  settingRowLast: { borderBottomWidth: 0 },
  settingLabel: { fontSize: 15, fontWeight: '600', color: '#18181b' },
  settingDesc: { fontSize: 12, color: '#525252', marginTop: 2, lineHeight: 17 },
  rangesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16, paddingBottom: 16 },
  rangeGroup: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e4e9f0' },
  rangeGroupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  rangeGroupTitle: { fontSize: 13.5, fontWeight: '700', color: '#18181b' },
  rangeGroupGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16, paddingBottom: 10 },
  rangeReference: { fontSize: 11.5, lineHeight: 16, color: '#525252', paddingHorizontal: 16, paddingBottom: 14 },
  rangeField: { flexBasis: '46%', flexGrow: 1, minWidth: 130, gap: 4 },
  rangeLabel: { fontSize: 12, fontWeight: '600', color: '#525252' },

  themeOptions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' },
  themeOption: { paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 8 },
  themeOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  themeLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  themeLabelSelected: { color: '#0284c7' },

  infoRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  infoLabel: { fontSize: 14, color: '#71717a' },
  infoValue: { fontSize: 14, fontWeight: '600', color: '#18181b' },

  footer: { paddingTop: 20, borderTopWidth: 1, borderTopColor: '#e4e9f0', alignItems: 'center', gap: 4 },
  footerText: { fontSize: 12, color: '#a1a1aa' },

  // Modais
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20, alignSelf: 'stretch', },
  modalContent: { backgroundColor: '#fff', borderRadius: 20, width: '100%', maxHeight: '90%', overflow: 'hidden', maxWidth: 520, },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e4e9f0',
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 14 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
  modalHint: { fontSize: 12, color: '#71717a', marginTop: 6 },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#e4e9f0',
  },

  medOptions: { gap: 8 },
  medOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    borderRadius: 10,
  },
  medOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  medOptionIcon: { width: 40, height: 40, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  medOptionIconText: { fontSize: 18 },
  medOptionName: { fontSize: 15, fontWeight: '600', color: '#18181b' },
  medOptionDetail: { fontSize: 12, color: '#71717a' },
  medOptionHint: { fontSize: 11, color: '#8b8b93', marginTop: 2 },

  formRow: { flexDirection: 'row', gap: 12 },
  freqOptions: { flexDirection: 'row', gap: 8 },
  freqOpt: { flex: 1, padding: 12, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 8, alignItems: 'center' },
  freqOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  freqOptLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  freqOptLabelSelected: { color: '#0284c7' },

  dayOptions: { flexDirection: 'row', gap: 6 },
  dayOpt: { flex: 1, paddingVertical: 10, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 8, alignItems: 'center' },
  dayOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  dayOptLabel: { fontSize: 12, fontWeight: '600', color: '#3f3f46' },
  dayOptLabelSelected: { color: '#0284c7' },

  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorSwatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 3, borderColor: 'transparent' },
  colorSwatchSelected: { borderColor: '#18181b' },
  iconSwatch: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  iconSwatchSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },

  exportOptions: { flexDirection: 'row', gap: 12 },
  exportOption: { flex: 1, padding: 16, borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 10, alignItems: 'flex-start' },
  exportOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  exportLabel: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  exportLabelSelected: { color: '#0284c7' },
  exportDesc: { fontSize: 12, color: '#71717a', marginTop: 4 },
});
