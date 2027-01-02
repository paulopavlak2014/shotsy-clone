'use client';

import { useMemo, useState, useEffect, type ComponentProps, type ReactNode } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, Switch, TouchableOpacity, Platform, Image, ImageSourcePropType, useWindowDimensions, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import appConfig from '../../app.json';
import { Button, Input, Badge, AppAlert, DateField, TimeField, AppIcon, medIconName, MED_ICON_CHOICES } from '@/components/ui';
import { formatDate, formatDateOnly, formatDose, frequencyLabel, generateId, parseJson, titrationStepLabel } from '@/utils/format';
import { useUserMedications, useMedications, useCreateUserMedication, useUpdateUserMedication, useDeleteUserMedication, useCreateMedication, useUpdateMedication, useDeleteMedication, useSettings, useUpdateSetting, useResetApp, useWeightEntries, useAllInjections, useAllSideEffects, useCreateWeightEntry, useCreateInjection, useCreateSideEffect, useDailyLogs, useFoodEntries, useCustomFoods, useSavedMeals, useFoodFavorites, useFoodPortions, useBodyMeasurements, useProgressPhotos, useSetTreatmentPhase, useInventory, UserMedicationWithInfo } from '@/hooks';
import { planStockReminder } from '@/utils/stockReminder';
import { PHASE_DOSE_NOTICE, TREATMENT_PHASES, normalizePhase, phaseLabel, type TreatmentPhase } from '@/utils/treatmentPhase';
import { useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { dailyLogs, foodEntries, customFoods, savedMeals, foodFavorites, foodPortions, bodyMeasurements, progressPhotos, treatmentPhaseHistory, vitalMedications, achievements } from '@/db/schema';
import { achievementDefinition } from '@/utils/achievements';
import { refreshAchievements, setAchievementNotificationsSuppressed } from '@/services/achievements';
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
import { themed, useTheme, type ThemeColors, type ThemeScheme } from '@/theme';
import { categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';
import { hashPin, isValidPin } from '@/utils/pin';
import { decryptBackup, encryptBackup, isEncryptedBackup } from '@/utils/encryptedBackup';
import { biometricsAvailable } from '@/services/biometrics';
import { AUTO_BACKUP_INTERVAL_DAYS, persistentStorageStatus, requestPersistentStorage, type PersistResult } from '@/utils/autoBackup';
import { parseNumberSetting } from '@/utils/settingsInput';
import { SNOOZE_MINUTE_OPTIONS, formatSnoozeDuration, normalizeSnoozeMinutes } from '@/utils/notificationActions';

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
  const { colors, isDark, scheme, setScheme } = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 1200;
  const isNarrow = width < 600;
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

  // ---- perfil local (nome opcional salvo nas configurações deste dispositivo) ----
  const savedLocalName = typeof settings?.localName === 'string' ? settings.localName.trim() : '';
  const [localNameDraft, setLocalNameDraft] = useState<string | null>(null);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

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
                injectionId: nextPendingInjection.id,
              });
            } else {
              await cancelInjectionReminder();
              if (!cancelled) {
                setReminderState('Sem próxima aplicação agendada para avisar');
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
              // "Já apliquei" abre direto o registro da próxima dose pendente, se houver.
              injectionId: nextPendingInjection?.id ?? null,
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
          weeklyWeight: {
            enabled: !!settings?.weeklyWeightReminderEnabled,
            time: String(settings?.weeklyWeightReminderTime ?? '09:00'),
          },
          weeklyMeasures: {
            enabled: !!settings?.weeklyMeasuresReminderEnabled,
            time: String(settings?.weeklyMeasuresReminderTime ?? '09:30'),
          },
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
    settings?.weeklyWeightReminderTime,
    settings?.weeklyMeasuresReminderEnabled,
    settings?.weeklyMeasuresReminderTime,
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
      `Remover "${med.name}" e todo o histórico dele (aplicações, efeitos e lembretes)?\n\nEssa ação não pode ser desfeita.`,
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
        const achievementRows = db.select().from(achievements).all();
        content = JSON.stringify(
          {
            ...base,
            photos: photoRows,
            phaseHistory: phaseRows,
            vitalMedications: vitalMedRows,
            achievements: achievementRows,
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
        error instanceof Error ? error.message : 'Escolha um arquivo .json ou .shotsy.json exportado pelo VITRACK.'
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
    const importedAchievements = Array.isArray(data?.achievements) ? data.achievements : [];

    if (!meds.length && !treatments.length && !weights.length && !importedVitalMeds.length) {
      AppAlert.alert('Backup vazio', 'O arquivo não contém medicamentos, tratamentos ou pesos.');
      return;
    }

    let created = 0;
    let skipped = 0;
    setAchievementNotificationsSuppressed(true);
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
          customDose:
            t.customDose != null && Number.isFinite(Number(t.customDose)) && Number(t.customDose) > 0
              ? Number(t.customDose)
              : null,
          customDoseCount:
            t.customDoseCount != null && Number.isFinite(Number(t.customDoseCount)) && Number(t.customDoseCount) >= 1
              ? Math.floor(Number(t.customDoseCount))
              : null,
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
      const existingAchievementKeys = new Set(db.select().from(achievements).all().map((row) => row.key));
      for (const ach of importedAchievements) {
        const key = typeof ach?.key === 'string' ? ach.key : '';
        const definition = achievementDefinition(key);
        const unlockedAt = Number(ach?.unlockedAt ?? ach?.unlocked_at);
        if (!definition || !Number.isFinite(unlockedAt) || existingAchievementKeys.has(definition.key)) continue;
        db.insert(achievements)
          .values({ id: definition.key, key: definition.key, unlockedAt })
          .onConflictDoNothing()
          .run();
        existingAchievementKeys.add(definition.key);
        created++;
      }
      await refreshAchievements(queryClient, { notify: false });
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
    } finally {
      setAchievementNotificationsSuppressed(false);
    }
  };

  const saveNumberSetting = (key: string, text: string, options: { allowZero?: boolean; max?: number } = {}) => {
    const value = parseNumberSetting(text, options);
    if (value == null) return;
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
          achievements: db.select().from(achievements).all(),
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
    times: string[],
    icon: ImageSourcePropType,
    tone: CategoryTone
  ) => (
    <View
      key={base}
      style={[
        styles.switchRow,
        styles.switchRowColumn,
        { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.switchRowTop}>
        <IconTile source={icon} tone={tone} size={30} />
        <View style={styles.flex1}>
          <Text style={[styles.switchTitle, { color: colors.text }]}>{label}</Text>
          <Text style={[styles.switchDesc, { color: colors.textMuted }]}>{description}</Text>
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
              style={{ width: 110 }}
            />
            {times.length > 1 ? (
              <TouchableOpacity
                onPress={() => removeReminderTime(base, times, time)}
                style={styles.reminderTimeRemove}
                accessibilityRole="button"
                accessibilityLabel={`Remover horário ${time}`}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={22} color={toneInk('alert', colors, isDark)} />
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
      <Text style={[styles.reminderTimesHint, { color: colors.textMuted }]}>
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

  const handleSaveLocalName = async () => {
    const name = (localNameDraft ?? savedLocalName).trim().slice(0, 40);
    try {
      await updateSetting.mutateAsync({ key: 'localName', value: name });
      setLocalNameDraft(null);
      setProfileFeedback(name ? `Nome salvo neste dispositivo: ${name}.` : 'Nome removido. O perfil fica sem nome.');
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const avatarLetter = (savedLocalName || 'V').charAt(0).toLocaleUpperCase('pt-BR');

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollContent}
    >
      <View
        style={[
          styles.page,
          { maxWidth: isWide ? 1120 : 760, paddingHorizontal: isNarrow ? 16 : 24, paddingTop: isNarrow ? 20 : 28 },
        ]}
      >
        {/* Cabeçalho */}
        <View style={[styles.pageHead, isNarrow && styles.pageHeadNarrow]}>
          <View style={styles.pageHeadCopy}>
            <Text style={[styles.pageTitle, { color: colors.text }]} accessibilityRole="header">
              Ajustes
            </Text>
            <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
              Preferências e dados do app neste dispositivo.
            </Text>
          </View>
          <View style={[styles.headChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="shield-checkmark-outline" size={15} color={toneInk('stock', colors, isDark)} />
            <Text style={[styles.headChipText, { color: colors.textBody }]}>Sem conta · sem nuvem</Text>
          </View>
        </View>

        <View style={[styles.grid, !isWide && styles.gridStack]}>
          {/* Coluna lateral: perfil, privacidade e ajuda */}
          <View style={[styles.colSide, isWide && styles.colSideWide]}>
            {/* Perfil local */}
            <SurfaceCard>
              <View style={styles.profileTop}>
                <View
                  style={[
                    styles.avatar,
                    { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
                  ]}
                >
                  <Text
                    style={[styles.avatarLetter, { color: toneInk('dose', colors, isDark) }]}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  >
                    {avatarLetter}
                  </Text>
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
                    Perfil local
                  </Text>
                  <Text style={[styles.profileText, { color: colors.textMuted }]}>
                    O nome fica só neste dispositivo. Não há conta nem sincronização.
                  </Text>
                </View>
              </View>

              <View style={styles.profileForm}>
                <Text style={[styles.fieldLabel, { color: colors.text }]}>
                  Nome local <Text style={[styles.optional, { color: colors.textMuted }]}>(opcional)</Text>
                </Text>
                <View style={styles.nameRow}>
                  <Input
                    value={localNameDraft ?? savedLocalName}
                    onChangeText={(text) => {
                      setLocalNameDraft(text.slice(0, 40));
                      if (profileFeedback) setProfileFeedback(null);
                    }}
                    placeholder="Como quer ser chamado(a)?"
                    maxLength={40}
                    autoCapitalize="words"
                    style={styles.nameInput}
                    accessibilityLabel="Nome local (opcional)"
                  />
                  <Button
                    variant="primary"
                    onPress={handleSaveLocalName}
                    loading={updateSetting.isPending}
                    accessibilityLabel="Salvar nome local"
                  >
                    Salvar
                  </Button>
                </View>
                <Text style={[styles.fieldHint, { color: colors.textMuted }]}>
                  Usado apenas para exibir seu nome no app.
                </Text>
                {profileFeedback ? (
                  <View style={styles.fieldFeedback} accessibilityLiveRegion="polite" role="status">
                    <Ionicons name="checkmark-circle" size={15} color={toneInk('stock', colors, isDark)} />
                    <Text style={[styles.fieldFeedbackText, { color: toneInk('stock', colors, isDark) }]}>
                      {profileFeedback}
                    </Text>
                  </View>
                ) : null}
              </View>
            </SurfaceCard>

            {/* Resumo de privacidade */}
            <SurfaceCard>
              <View style={styles.panelTitleRow}>
                <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
                  Resumo de privacidade
                </Text>
                <IconTile source={ICONS.lock} tone="stock" size={34} />
              </View>
              <View style={styles.privacyList}>
                {PRIVACY_SUMMARY.map((item) => (
                  <View key={item.title} style={styles.privacyItem}>
                    <View
                      style={[styles.privacyCheck, { backgroundColor: categoryTintFor('stock', isDark) }]}
                    >
                      <Ionicons name="checkmark" size={14} color={toneInk('stock', colors, isDark)} />
                    </View>
                    <View style={styles.flex1}>
                      <Text style={[styles.privacyTitle, { color: colors.text }]}>{item.title}</Text>
                      <Text style={[styles.privacyText, { color: colors.textMuted }]}>{item.text}</Text>
                    </View>
                  </View>
                ))}
              </View>
              <Text style={[styles.rowNote, { color: colors.textMuted, borderTopColor: colors.border }]}>
                Os dados de saúde ficam somente neste dispositivo (SQLite local no navegador ou no aparelho). O servidor
                hospeda apenas os arquivos do app e a área administrativa; nenhum registro de saúde é enviado.
              </Text>
            </SurfaceCard>

            {/* Ajuda e suporte */}
            <SurfaceCard>
              <View style={styles.panelTitleRow}>
                <View style={styles.titleWithIcon}>
                  <IconTile source={ICONS.help} tone="mood" size={34} />
                  <View style={styles.flex1}>
                    <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
                      Ajuda e suporte
                    </Text>
                    <Text style={[styles.sectionSubtitle, { color: colors.textMuted }]}>
                      Dúvidas frequentes sobre o app
                    </Text>
                  </View>
                </View>
              </View>
              <View style={styles.faqList}>
                {HELP_ITEMS.map((item) => (
                  <Disclosure key={item.id} title={item.title} dense>
                    <Text style={[styles.faqText, { color: colors.textBody }]}>{item.body}</Text>
                  </Disclosure>
                ))}
              </View>
            </SurfaceCard>
          </View>

          {/* Coluna principal */}
          <View style={[styles.colMain, isWide && styles.colMainWide]}>
            {/* Grupo: Medicamentos e tratamento */}
            <View style={styles.group}>
              <GroupHeader
                icon={ICONS.pills}
                tone="mood"
                title="Medicamentos e tratamento"
                subtitle="Seus medicamentos, catálogo e fases"
                right={
                  <Button
                    variant="primary"
                    size="small"
                    onPress={openNewTreatment}
                    leftIcon={<Ionicons name="add" size={16} color="#ffffff" />}
                    accessibilityLabel="Adicionar medicamento"
                  >
                    Adicionar
                  </Button>
                }
              />

              {activeTreatments.length === 0 && inactiveTreatments.length === 0 ? (
                <Pressable
                  onPress={openNewTreatment}
                  style={({ pressed }) => [
                    styles.addMedCard,
                    {
                      backgroundColor: isDark ? colors.cardAlt : colors.surface,
                      borderColor: colors.border,
                    },
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Adicionar primeiro medicamento"
                >
                  <IconTile source={ICONS.pills} tone="mood" size={46} />
                  <Text style={[styles.addMedTitle, { color: colors.text }]}>Nenhum medicamento ainda</Text>
                  <Text style={[styles.addMedText, { color: colors.textMuted }]}>
                    Toque aqui para adicionar seu primeiro medicamento
                  </Text>
                </Pressable>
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

              {/* Catálogo */}
              <SurfaceCard style={styles.subPanel}>
                <View style={styles.panelTitleRow}>
                  <View style={styles.flex1}>
                    <Text style={[styles.rowTitleStrong, { color: colors.text }]} accessibilityRole="header">
                      Catálogo de medicamentos
                    </Text>
                    <Text style={[styles.rowSummary, { color: colors.textMuted }]}>
                      Padrões conferidos na bula e medicamentos personalizados
                    </Text>
                  </View>
                  <View style={styles.catalogActions}>
                    <Button
                      variant="outline"
                      size="small"
                      onPress={openNewCatalog}
                      leftIcon={<Ionicons name="add-outline" size={16} color={colors.primary} />}
                      accessibilityLabel="Criar medicamento personalizado"
                    >
                      Criar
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
                <Text style={[styles.sectionHint, { color: colors.textMuted }]}>
                  {catalogOpen
                    ? 'Doses e titulações conferidas na bula (FDA). Os padrões têm cadeado; os personalizados podem ser editados.'
                    : 'Mostrando só os seus medicamentos personalizados. Use "Ver catálogo" para consultar os padrões.'}
                </Text>

                {catalogOpen && (
                  <Input
                    value={catalogQuery}
                    onChangeText={setCatalogQuery}
                    placeholder="Buscar por nome ou princípio ativo"
                    leftIcon={<Ionicons name="search-outline" size={18} color={colors.textMuted} />}
                    accessibilityLabel="Buscar medicamento no catálogo"
                  />
                )}

                <View
                  style={[
                    styles.catalogList,
                    { borderColor: colors.border, backgroundColor: isDark ? colors.card : colors.surface },
                  ]}
                >
                  {catalogList.length === 0 ? (
                    <Text style={[styles.emptyCatalog, { color: colors.textMuted }]}>
                      {catalogOpen ? 'Nenhum medicamento encontrado.' : 'Nenhum medicamento personalizado ainda.'}
                    </Text>
                  ) : (
                    catalogList.map((med, idx) => (
                      <View
                        key={med.id}
                        style={[
                          styles.catalogRow,
                          { borderBottomColor: colors.border },
                          idx === catalogList.length - 1 && styles.catalogRowLast,
                        ]}
                      >
                        <View style={[styles.medIcon, { backgroundColor: `${med.color ?? '#16a34a'}20` }]}>
                          <AppIcon name={medIconName(med.icon)} size={22} />
                        </View>
                        <View style={styles.flex1}>
                          <View style={styles.badgeRow}>
                            <Text style={[styles.catalogName, { color: colors.text }]}>{med.name}</Text>
                            <Badge variant={med.form === 'oral' ? 'info' : 'success'} size="small">
                              {med.form === 'oral' ? 'Oral' : 'Injetável'}
                            </Badge>
                            <Badge variant="default" size="small">
                              {frequencyLabel(med.frequency)}
                            </Badge>
                            {med.isCustom ? (
                              <Badge variant="warning" size="small">
                                Personalizado
                              </Badge>
                            ) : (
                              <Badge variant="default" size="small">
                                Padrão
                              </Badge>
                            )}
                          </View>
                          <Text style={[styles.catalogDetail, { color: colors.textMuted }]}>
                            {med.activeIngredient} • {med.concentration}
                          </Text>
                          <Text style={[styles.catalogDetail, { color: colors.textMuted }]}>
                            {med.defaultDose ? `Início ${formatDose(med.defaultDose, med.doseUnit)}` : ''}
                            {med.maxDose ? ` • Máximo ${formatDose(med.maxDose, med.doseUnit)}` : ''}
                          </Text>
                          {med.labelSource ? (
                            <Text style={[styles.catalogSource, { color: colors.textMuted }]}>
                              <Ionicons name="book-outline" size={11} color={colors.textMuted} /> {med.labelSource}
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.medActions}>
                          {med.isCustom ? (
                            <>
                              <IconButton
                                icon="create-outline"
                                color={toneInk('dose', colors, isDark)}
                                onPress={() => openEditCatalog(med)}
                                label={`Editar ${med.name}`}
                              />
                              <IconButton
                                icon="trash-outline"
                                color={toneInk('alert', colors, isDark)}
                                onPress={() => confirmDeleteCatalog(med)}
                                label={`Excluir ${med.name}`}
                              />
                            </>
                          ) : (
                            // Os padrões são reescritos pelo seed a cada abertura: editar
                            // não adiantaria (a alteração sumiria). Melhor bloquear.
                            <Ionicons name="lock-closed-outline" size={16} color={colors.textMuted} />
                          )}
                        </View>
                      </View>
                    ))
                  )}
                </View>
                <Text style={[styles.catalogSource, { color: colors.textMuted }]}>
                  Referência de dose, não prescrição. Siga sempre a receita do seu médico — as bulas citadas são da FDA
                  e as apresentações podem variar no Brasil.
                </Text>
              </SurfaceCard>
            </View>

            {/* Grupo: Metas e faixas pessoais */}
            <View style={styles.group}>
              <GroupHeader
                icon={ICONS.goals}
                tone="dose"
                title="Metas e faixas pessoais"
                subtitle="Valores definidos por você para comparar os seus próprios registros"
              />
              <Text style={[styles.groupNote, { color: colors.textMuted }]}>
                Esses valores não são diagnóstico, meta clínica nem recomendação de tratamento. O app apenas compara os
                registros que você adicionou.
              </Text>

              <Disclosure
                title="Faixas de referência dos vitais"
                summary="Pressão e glicemia — valores definidos por você"
                icon={ICONS.vitals}
                tone="glucose"
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex1}>
                    <Text style={[styles.settingLabel, { color: colors.text }]}>
                      Faixas de referência dos vitais
                    </Text>
                    <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                      Já vem ativado com valores informativos do Ministério da Saúde. Destaca pressão e glicemia acima
                      ou abaixo da sua faixa no Início e nos registros. É editável e não é diagnóstico.
                    </Text>
                  </View>
                  <Switch
                    value={settings?.vitalRangesEnabled === true}
                    onValueChange={(value) => toggleSetting('vitalRangesEnabled', value)}
                  />
                </View>
                <View style={[styles.rowBetween, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }]}>
                  <View style={styles.flex1}>
                    <Text style={[styles.settingLabel, { color: colors.text }]}>
                      Unidade preferida da glicemia
                    </Text>
                    <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                      Usada ao registrar e nos gráficos. A pressão é sempre em mmHg.
                    </Text>
                  </View>
                  <View style={styles.chipsRow}>
                    {(['mg/dL', 'mmol/L'] as const).map((unit) => {
                      const active = ((settings?.glucosePreferredUnit as string) ?? 'mg/dL') === unit;
                      return (
                        <OptionChip
                          key={unit}
                          label={unit}
                          active={active}
                          onPress={() => updateSetting.mutate({ key: 'glucosePreferredUnit', value: unit })}
                          accessibilityLabel={`Usar ${unit}`}
                        />
                      );
                    })}
                  </View>
                </View>

                <View style={styles.rangeGroup}>
                  <View style={styles.rangeGroupHeader}>
                    <IconTile source={ICONS.pressure} tone="pressure" size={30} />
                    <Text style={[styles.rangeGroupTitle, { color: colors.text }]}>Pressão arterial (mmHg)</Text>
                  </View>
                  <View style={styles.rangesGrid}>
                    {([
                      ['pressureSystolicMin', 'Sistólica mín.'],
                      ['pressureSystolicMax', 'Sistólica máx.'],
                      ['pressureDiastolicMin', 'Diastólica mín.'],
                      ['pressureDiastolicMax', 'Diastólica máx.'],
                    ] as const).map(([key, label]) => (
                      <View key={key} style={styles.rangeField}>
                        <Text style={[styles.rangeLabel, { color: colors.textBody }]}>{label}</Text>
                        <NumberSettingInput
                          value={String(settings?.[key] ?? '')}
                          onCommit={(text) => saveNumberSetting(key, text)}
                          keyboardType="decimal-pad"
                          accessibilityLabel={label}
                        />
                      </View>
                    ))}
                  </View>
                  <Text style={[styles.rangeReference, { color: colors.textMuted }]}>
                    Referência Ministério da Saúde: normal até 120/80 mmHg; pré-hipertensão 121–139/81–89; hipertensão
                    a partir de 140/90. O alerta de “acima da faixa” segue o limite máximo que você definir aqui.
                  </Text>
                </View>

                <View style={[styles.rangeGroup, { borderTopWidth: 1, borderTopColor: colors.border }]}>
                  <View style={styles.rangeGroupHeader}>
                    <IconTile source={ICONS.bloodDrop} tone="glucose" size={30} />
                    <Text style={[styles.rangeGroupTitle, { color: colors.text }]}>Glicemia (mg/dL)</Text>
                  </View>
                  <View style={styles.rangesGrid}>
                    {([
                      ['glucoseMin', 'Glicemia mínima'],
                      ['glucoseMax', 'Glicemia máxima'],
                    ] as const).map(([key, label]) => (
                      <View key={key} style={styles.rangeField}>
                        <Text style={[styles.rangeLabel, { color: colors.textBody }]}>{label}</Text>
                        <NumberSettingInput
                          value={String(settings?.[key] ?? '')}
                          onCommit={(text) => saveNumberSetting(key, text)}
                          keyboardType="decimal-pad"
                          accessibilityLabel={label}
                        />
                      </View>
                    ))}
                  </View>
                  <Text style={[styles.rangeReference, { color: colors.textMuted }]}>
                    Referência Ministério da Saúde (PCDT Diabete Melito Tipo 2): hipoglicemia abaixo de 70 mg/dL; jejum
                    normal abaixo de 100 mg/dL; alvo pós-prandial/aleatória abaixo de 180 mg/dL. Ajuste a faixa conforme
                    sua orientação profissional.
                  </Text>
                </View>
              </Disclosure>

              <Disclosure
                title="Metas diárias"
                summary="Água, proteína e calorias — opcionais"
                icon={ICONS.water}
                tone="stock"
              >
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  Opcionais: aparecem no Início com registro rápido. Deixe em branco para não definir meta.
                </Text>
                <View style={styles.rangesGrid}>
                  <View style={styles.rangeField}>
                    <Text style={[styles.rangeLabel, { color: colors.textBody }]}>Água (ml/dia)</Text>
                    <NumberSettingInput
                      value={Number(settings?.dailyWaterGoalMl) > 0 ? String(settings?.dailyWaterGoalMl) : '2000'}
                      onCommit={(text) => saveNumberSetting('dailyWaterGoalMl', text, { max: 20000 })}
                      keyboardType="number-pad"
                      accessibilityLabel="Meta diária de água em ml"
                    />
                  </View>
                  <View style={styles.rangeField}>
                    <Text style={[styles.rangeLabel, { color: colors.textBody }]}>Proteína (g/dia)</Text>
                    <NumberSettingInput
                      value={Number(settings?.dailyProteinGoalG) > 0 ? String(settings?.dailyProteinGoalG) : ''}
                      onCommit={(text) =>
                        saveNumberSetting('dailyProteinGoalG', text, { allowZero: true, max: 1000 })
                      }
                      placeholder="Ex.: 100"
                      keyboardType="number-pad"
                      accessibilityLabel="Meta diária de proteína em gramas"
                    />
                  </View>
                  <View style={styles.rangeField}>
                    <Text style={[styles.rangeLabel, { color: colors.textBody }]}>Calorias (kcal/dia)</Text>
                    <NumberSettingInput
                      value={Number(settings?.dailyCalorieGoalKcal) > 0 ? String(settings?.dailyCalorieGoalKcal) : ''}
                      onCommit={(text) =>
                        saveNumberSetting('dailyCalorieGoalKcal', text, { allowZero: true, max: 20000 })
                      }
                      placeholder="Ex.: 1800"
                      keyboardType="number-pad"
                      accessibilityLabel="Meta diária de calorias"
                    />
                  </View>
                </View>
              </Disclosure>

              <Disclosure
                title="Medidas e composição"
                summary="Unidade de exibição e medidas acompanhadas"
                icon={ICONS.measures}
                tone="pressure"
              >
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  Unidade de exibição e quais medidas acompanhar na tela Medidas (valores são salvos em cm).
                </Text>
                <View style={styles.rowBetween}>
                  <Text style={[styles.settingLabel, { color: colors.text }]}>Unidade</Text>
                  <View style={styles.chipsRow}>
                    {(['cm', 'in'] as const).map((u) => {
                      const active = ((settings?.measurementUnit as string) ?? 'cm') === u;
                      return (
                        <OptionChip
                          key={u}
                          label={u === 'cm' ? 'cm' : 'polegadas (in)'}
                          active={active}
                          onPress={() => updateSetting.mutate({ key: 'measurementUnit', value: u })}
                        />
                      );
                    })}
                  </View>
                </View>
                <View style={styles.chipsGrid}>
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
                      <OptionChip
                        key={key}
                        label={label}
                        active={active}
                        onPress={() => {
                          const next = active ? current.filter((item) => item !== key) : [...current, key];
                          if (next.length === 0) return;
                          updateSetting.mutate({ key: 'trackedMeasurements', value: next });
                        }}
                        accessibilityLabel={`Acompanhar ${label}`}
                        style={styles.chipThird}
                      />
                    );
                  })}
                </View>
              </Disclosure>

              <Disclosure
                title="Adesão e meia-vida"
                summary="Tolerância de adesão e meia-vida estimada"
                icon={ICONS.progress}
                tone="dose"
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex1}>
                    <Text style={[styles.settingLabel, { color: colors.text }]}>Tolerância de adesão (dias)</Text>
                    <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                      Quantos dias após a data agendada a dose ainda conta como no prazo (0 a 14).
                    </Text>
                  </View>
                  <NumberSettingInput
                    value={String(settings?.adherenceToleranceDays ?? 2)}
                    onCommit={(text) => {
                      const cleaned = text.replace(/\D/g, '').slice(0, 2);
                      const value = Number(cleaned || '0');
                      if (cleaned !== '')
                        updateSetting.mutate({
                          key: 'adherenceToleranceDays',
                          value: Math.min(14, value),
                        });
                    }}
                    keyboardType="number-pad"
                    style={{ width: 76 }}
                    accessibilityLabel="Tolerância de adesão em dias"
                  />
                </View>
                <View style={[styles.fieldBlock, { borderTopWidth: 1, borderTopColor: colors.border }]}>
                  <Text style={[styles.settingLabel, { color: colors.text }]}>Meia-vida do tratamento (horas)</Text>
                  <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                    {primaryTreatment
                      ? `Usada para estimar o nível no corpo de ${primaryTreatment.name}. Em branco = automática do catálogo.`
                      : 'Cadastre um tratamento ativo para ajustar a meia-vida.'}
                  </Text>
                  {primaryTreatment && (
                    <NumberSettingInput
                      value={String(
                        Number(settings?.[`halfLifeOverride:${primaryTreatment.id}`]) > 0
                          ? settings?.[`halfLifeOverride:${primaryTreatment.id}`]
                          : ''
                      )}
                      onCommit={(text) => {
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
                  )}
                </View>
              </Disclosure>

              <Disclosure
                title="Alertas de estoque"
                summary="Validade e cobertura das próximas doses"
                icon={ICONS.stock}
                tone="effect"
              >
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  Aviso de validade e de cobertura das próximas doses agendadas.
                </Text>
                <View style={styles.rangesGrid}>
                  <View style={styles.rangeField}>
                    <Text style={[styles.rangeLabel, { color: colors.textBody }]}>
                      Avisar validade (dias antes)
                    </Text>
                    <NumberSettingInput
                      value={Number(settings?.expiryAlertDays) > 0 ? String(settings?.expiryAlertDays) : '30'}
                      onCommit={(text) => saveNumberSetting('expiryAlertDays', text, { max: 365 })}
                      keyboardType="number-pad"
                      accessibilityLabel="Dias de antecedência do aviso de validade"
                    />
                  </View>
                  <View style={styles.rangeField}>
                    <Text style={[styles.rangeLabel, { color: colors.textBody }]}>Cobrir próximas N doses</Text>
                    <NumberSettingInput
                      value={
                        Number(settings?.lowStockUpcomingDoses) > 0
                          ? String(settings?.lowStockUpcomingDoses)
                          : '3'
                      }
                      onCommit={(text) => saveNumberSetting('lowStockUpcomingDoses', text, { max: 60 })}
                      keyboardType="number-pad"
                      accessibilityLabel="Quantas próximas doses o estoque deve cobrir"
                    />
                  </View>
                </View>
              </Disclosure>
            </View>

            {/* Grupo: Rotina e aparência */}
            <View style={styles.group}>
              <GroupHeader
                icon={ICONS.moon}
                tone="dose"
                title="Rotina e aparência"
                subtitle="Tema do app, idioma, unidades e lembretes"
              />

              <SurfaceCard style={styles.subPanel}>
                <View style={styles.themeCopy}>
                  <View style={styles.titleWithIcon}>
                    <IconTile source={ICONS.moon} tone="dose" size={30} />
                    <View style={styles.flex1}>
                      <Text style={[styles.rowTitleStrong, { color: colors.text }]}>Tema do app</Text>
                      <Text style={[styles.rowSummary, { color: colors.textMuted }]}>
                        Claro, escuro ou igual ao sistema
                      </Text>
                    </View>
                  </View>
                </View>
                <Segmented
                  options={THEME_OPTIONS}
                  value={scheme}
                  onChange={setScheme}
                  label="Tema do app"
                  fullWidth
                />
                <View style={[styles.infoRow, { borderTopColor: colors.border }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Idioma</Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>Português (Brasil)</Text>
                </View>
                <View style={[styles.infoRow, styles.rowLast, { borderTopColor: colors.border }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Unidades</Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>Sistema métrico (kg/cm)</Text>
                </View>
              </SurfaceCard>

              <SurfaceCard style={styles.subPanel}>
                <View style={styles.switchRowTop}>
                  <IconTile source={ICONS.trophy} tone="goal" size={30} />
                  <View style={styles.flex1}>
                    <Text style={[styles.switchTitle, { color: colors.text }]}>Aviso de conquistas</Text>
                    <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                      Mostra um aviso discreto ao desbloquear uma conquista, sem som nem vibração. As conquistas
                      ficam em Progresso.
                    </Text>
                  </View>
                  <Switch
                    value={settings?.achievementsNotificationsEnabled !== false}
                    onValueChange={(v) => toggleSetting('achievementsNotificationsEnabled', v)}
                  />
                </View>
              </SurfaceCard>

              <Disclosure
                title="Widget na tela inicial"
                summary="Próxima dose e nível estimado no Android"
                icon={ICONS.dose}
                tone="dose"
              >
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  Disponível no app Android instalado (build/prebuild), não no Expo Go. Na tela inicial do celular,
                  toque e segure um espaço vazio → Widgets → VITRACK e escolha “Próxima dose” ou “Nível estimado”.
                </Text>
                <View
                  style={[
                    styles.switchRow,
                    { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                  ]}
                >
                  <IconTile source={ICONS.dose} tone="dose" size={30} />
                  <View style={styles.flex1}>
                    <Text style={[styles.switchTitle, { color: colors.text }]}>
                      Ocultar nome do medicamento no widget
                    </Text>
                    <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                      Mostra só “Próxima aplicação” no widget de próxima dose. Ligado por padrão.
                    </Text>
                  </View>
                  <Switch
                    value={settings?.widgetHideMedicationName !== false}
                    onValueChange={(v) => toggleSetting('widgetHideMedicationName', v)}
                  />
                </View>
                <Text style={[styles.reminderNote, { color: colors.textMuted }]}>
                  O nível estimado no widget é calculado pela meia-vida — é uma estimativa, não uma medição. Os
                  widgets atualizam ao abrir o app, ao registrar, editar ou excluir doses e a cada 30 minutos pelo
                  Android.
                </Text>
              </Disclosure>

              <Disclosure
                title="Lembretes e notificações"
                summary="Água, pressão, glicemia, estoque, resumos semanais e remédios diários"
                icon={ICONS.bell}
                tone="effect"
                defaultOpen
              >
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  Escolha o que quer lembrar e o horário ao lado de cada opção. No celular o alerta toca no aparelho; no
                  navegador as preferências ficam salvas, mas o alerta do sistema não dispara.
                </Text>

                <View style={styles.switchList}>
                  <View
                    style={[
                      styles.switchRow,
                      styles.switchRowColumn,
                      { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.switchRowTop}>
                      <IconTile source={ICONS.dose} tone="dose" size={30} />
                      <View style={styles.flex1}>
                        <Text style={[styles.switchTitle, { color: colors.text }]}>Injeções</Text>
                        <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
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
                    <View style={[styles.reminderInlineRow, { borderTopWidth: 1, borderTopColor: colors.border }]}>
                      <View style={styles.reminderInlineInfo}>
                        <Text style={[styles.switchTitle, { color: colors.text }]}>Horário</Text>
                        <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                          Quando receber o lembrete
                        </Text>
                      </View>
                      <TimeField
                        value={String(settings?.injectionReminderTime ?? '09:00')}
                        onChange={(time) => updateSetting.mutate({ key: 'injectionReminderTime', value: time })}
                        step={30}
                        style={{ width: 130 }}
                      />
                    </View>
                  </View>

                  <View
                    style={[
                      styles.switchRow,
                      styles.switchRowColumn,
                      { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.switchRowTop}>
                      <IconTile source={ICONS.bell} tone="effect" size={30} />
                      <View style={styles.flex1}>
                        <Text style={[styles.switchTitle, { color: colors.text }]}>Adiar lembrete</Text>
                        <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                          Tempo do botão “Adiar” nas notificações de aplicação, remédio, água e pressão. O botão
                          aparece até 2 vezes por lembrete.
                        </Text>
                      </View>
                    </View>
                    <Segmented
                      options={SNOOZE_MINUTE_OPTIONS.map((minutes) => ({
                        value: String(minutes),
                        label: formatSnoozeDuration(minutes),
                        accessibilityLabel: `Adiar por ${formatSnoozeDuration(minutes)}`,
                      }))}
                      value={String(normalizeSnoozeMinutes(settings?.snoozeMinutes))}
                      onChange={(value) => updateSetting.mutate({ key: 'snoozeMinutes', value: Number(value) })}
                      label="Tempo do adiamento do lembrete"
                      fullWidth
                    />
                  </View>

                  <Text style={[styles.reminderNote, { color: colors.textMuted }]}>
                    Lembretes agendados localmente no aparelho. No navegador os alertas do sistema não disparam, mas as
                    preferências e horários ficam salvos para quando usar o app no celular.
                  </Text>

                  <View
                    style={[
                      styles.switchRow,
                      { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <IconTile source={ICONS.calendar} tone="calendar" size={30} />
                    <View style={styles.flex1}>
                      <Text style={[styles.switchTitle, { color: colors.text }]}>Lembrete semanal de pesagem</Text>
                      <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                        Todo domingo às {String(settings?.weeklyWeightReminderTime ?? '09:00')} no app do celular.
                        Não substitui orientação profissional.
                      </Text>
                    </View>
                    <View style={styles.reminderInlineControls}>
                      <TimeField
                        value={String(settings?.weeklyWeightReminderTime ?? '09:00')}
                        onChange={(time) => updateSetting.mutate({ key: 'weeklyWeightReminderTime', value: time })}
                        step={30}
                        style={{ width: 108 }}
                      />
                      <Switch
                        value={!!settings?.weeklyWeightReminderEnabled}
                        onValueChange={(v) => toggleSetting('weeklyWeightReminderEnabled', v)}
                      />
                    </View>
                  </View>

                  <View
                    style={[
                      styles.switchRow,
                      { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <IconTile source={ICONS.measures} tone="pressure" size={30} />
                    <View style={styles.flex1}>
                      <Text style={[styles.switchTitle, { color: colors.text }]}>Lembrete semanal de medidas</Text>
                      <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                        Todo domingo às {String(settings?.weeklyMeasuresReminderTime ?? '09:30')} no app do celular.
                      </Text>
                    </View>
                    <View style={styles.reminderInlineControls}>
                      <TimeField
                        value={String(settings?.weeklyMeasuresReminderTime ?? '09:30')}
                        onChange={(time) => updateSetting.mutate({ key: 'weeklyMeasuresReminderTime', value: time })}
                        step={30}
                        style={{ width: 108 }}
                      />
                      <Switch
                        value={!!settings?.weeklyMeasuresReminderEnabled}
                        onValueChange={(v) => toggleSetting('weeklyMeasuresReminderEnabled', v)}
                      />
                    </View>
                  </View>

                  {renderMultiTimeReminder(
                    'water',
                    'Tomar água',
                    'Até 3 horários por dia para se hidratar.',
                    !!settings?.waterReminderEnabled,
                    waterReminderTimes,
                    ICONS.water,
                    'dose'
                  )}
                  {renderMultiTimeReminder(
                    'pressure',
                    'Medir a pressão',
                    'Até 3 horários por dia para lembrar de medir.',
                    !!settings?.pressureReminderEnabled,
                    pressureReminderTimes,
                    ICONS.pressure,
                    'pressure'
                  )}
                  {renderMultiTimeReminder(
                    'glucose',
                    'Medir a glicemia',
                    'Até 3 horários por dia para lembrar de medir.',
                    !!settings?.glucoseReminderEnabled,
                    glucoseReminderTimes,
                    ICONS.bloodDrop,
                    'glucose'
                  )}

                  <View
                    style={[
                      styles.switchRow,
                      styles.switchRowColumn,
                      { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.switchRowTop}>
                      <IconTile source={ICONS.stock} tone="stock" size={30} />
                      <View style={styles.flex1}>
                        <Text style={[styles.switchTitle, { color: colors.text }]}>Estoque acabando</Text>
                        <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                          {stockReminderPlan
                            ? `Próximo aviso: ${formatDateOnly(stockReminderPlan.at)} às ${new Date(
                                stockReminderPlan.at
                              ).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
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
                    <View style={[styles.stockThresholdRow, { borderTopWidth: 1, borderTopColor: colors.border }]}>
                      <View style={{ flex: 1, minWidth: 150 }}>
                        <Text style={[styles.switchTitle, { color: colors.text }]}>Avisar quando restarem</Text>
                        <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                          Quantidade de doses restantes que dispara o aviso (1 a 30).
                        </Text>
                      </View>
                      <View style={styles.stepperRow}>
                        <TouchableOpacity
                          style={[
                            styles.stepperBtn,
                            { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
                            lowStockDoses <= 1 && styles.stepperBtnDisabled,
                          ]}
                          onPress={() => changeLowStockDoses(lowStockDoses - 1)}
                          disabled={lowStockDoses <= 1}
                          accessibilityRole="button"
                          accessibilityLabel="Diminuir quantidade de doses do aviso"
                        >
                          <Ionicons name="remove" size={18} color={toneInk('dose', colors, isDark)} />
                        </TouchableOpacity>
                        <Text style={[styles.stepperValue, { color: colors.text }]} accessibilityLabel={`${lowStockDoses} doses`}>
                          {lowStockDoses}
                        </Text>
                        <TouchableOpacity
                          style={[
                            styles.stepperBtn,
                            { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
                            lowStockDoses >= 30 && styles.stepperBtnDisabled,
                          ]}
                          onPress={() => changeLowStockDoses(lowStockDoses + 1)}
                          disabled={lowStockDoses >= 30}
                          accessibilityRole="button"
                          accessibilityLabel="Aumentar quantidade de doses do aviso"
                        >
                          <Ionicons name="add" size={18} color={toneInk('dose', colors, isDark)} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                </View>

                <Text style={[styles.reminderNote, { color: colors.textMuted }]}>
                  {notificationsSupported
                    ? routineReminderState
                    : 'No navegador os lembretes do sistema não disparam; no app do celular eles são agendados automaticamente.'}
                </Text>
                <Text style={[styles.rowNote, { color: colors.textMuted, borderTopColor: colors.border }]}>
                  Os lembretes usam apenas as notificações locais do aparelho e dependem da permissão do sistema. O
                  VITRACK não envia mensagens nem precisa de internet.
                </Text>
              </Disclosure>
            </View>

            {/* Grupo: Privacidade e dados */}
            <View style={styles.group}>
              <GroupHeader
                icon={ICONS.lock}
                tone="stock"
                title="Privacidade e dados"
                subtitle="Bloqueio, backup e armazenamento local"
              />

              <Disclosure
                title="Privacidade e bloqueio"
                summary="PIN e biometria para abrir o app"
                icon={ICONS.lock}
                tone="stock"
              >
                <View style={styles.switchList}>
                  <View
                    style={[
                      styles.switchRow,
                      { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <SoftIcon name="lock-closed-outline" tone="stock" />
                    <View style={styles.flex1}>
                      <Text style={[styles.switchTitle, { color: colors.text }]}>Bloqueio por PIN</Text>
                      <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                        Pede o PIN ao abrir e ao voltar do segundo plano
                      </Text>
                    </View>
                    <Switch value={!!settings?.securityLockEnabled} onValueChange={handleLockToggle} />
                  </View>
                  {settings?.securityLockEnabled && (
                    <View
                      style={[
                        styles.switchRow,
                        { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <SoftIcon name="keypad-outline" tone="stock" />
                      <View style={styles.flex1}>
                        <Text style={[styles.switchTitle, { color: colors.text }]}>PIN cadastrado</Text>
                        <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
                          Você pode alterar o PIN quando quiser
                        </Text>
                      </View>
                      <Button variant="outline" size="small" onPress={openPinSetup}>
                        Alterar PIN
                      </Button>
                    </View>
                  )}
                  <View
                    style={[
                      styles.switchRow,
                      { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <SoftIcon name="finger-print-outline" tone="stock" />
                    <View style={styles.flex1}>
                      <Text style={[styles.switchTitle, { color: colors.text }]}>Biometria</Text>
                      <Text style={[styles.switchDesc, { color: colors.textMuted }]}>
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
                </View>
                <Text style={[styles.rowNote, { color: colors.textMuted, borderTopColor: colors.border }]}>
                  Os dados ficam salvos só neste dispositivo. O PIN e a biometria protegem o acesso local e não são
                  enviados para lugar nenhum.
                </Text>
              </Disclosure>

              <Disclosure
                title="Backup e restauração"
                summary="Arquivo .json ou .shotsy.json"
                icon={ICONS.backup}
                tone="dose"
              >
                <View style={styles.backupGrid}>
                  <Button
                    variant="outline"
                    onPress={() => setExportVisible(true)}
                    leftIcon={<Ionicons name="download-outline" size={18} color={colors.primary} />}
                    style={styles.backupBtn}
                    accessibilityLabel="Exportar backup em JSON"
                  >
                    Exportar backup (.json)
                  </Button>
                  <Button
                    variant="outline"
                    onPress={() => {
                      setImportFileName('');
                      setImportVisible(true);
                    }}
                    leftIcon={<Ionicons name="cloud-upload-outline" size={18} color={colors.primary} />}
                    style={styles.backupBtn}
                    accessibilityLabel="Importar backup"
                  >
                    Importar backup
                  </Button>
                </View>
                <Text style={[styles.rowNote, { color: colors.textMuted, borderTopColor: colors.border }]}>
                  A exportação gera um arquivo .json com todos os seus dados para você guardar onde preferir. A
                  importação aceita arquivos .json e .shotsy.json exportados pelo VITRACK. Nada é enviado para a nuvem.
                </Text>
              </Disclosure>

              <Disclosure
                title="Backup automático"
                summary="Backup periódico e armazenamento persistente"
                icon={ICONS.planner}
                tone="mood"
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex1}>
                    <Text style={[styles.settingLabel, { color: colors.text }]}>Backup periódico</Text>
                    <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                      Baixa um JSON completo no aparelho a cada intervalo. Nada é enviado para servidores.
                    </Text>
                  </View>
                  <Switch
                    value={!!settings?.autoBackupEnabled}
                    onValueChange={(value) => toggleSetting('autoBackupEnabled', value)}
                  />
                </View>
                <View style={[styles.rowBetween, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }]}>
                  <View style={styles.flex1}>
                    <Text style={[styles.settingLabel, { color: colors.text }]}>Intervalo</Text>
                    <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                      {Number(settings?.lastAutoBackupAt) > 0
                        ? `Último backup automático: ${formatDate(Number(settings?.lastAutoBackupAt))}`
                        : 'Ainda não executado'}
                    </Text>
                  </View>
                  <View style={styles.chipsRow}>
                    {AUTO_BACKUP_INTERVAL_DAYS.map((days) => {
                      const active = Number(settings?.autoBackupIntervalDays ?? 7) === days;
                      return (
                        <OptionChip
                          key={days}
                          label={`${days}d`}
                          active={active}
                          onPress={() => updateSetting.mutate({ key: 'autoBackupIntervalDays', value: days })}
                          accessibilityLabel={`Backup a cada ${days} dias`}
                        />
                      );
                    })}
                  </View>
                </View>
                <View style={[styles.rowBetween, { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }]}>
                  <View style={styles.flex1}>
                    <Text style={[styles.settingLabel, { color: colors.text }]}>Armazenamento persistente</Text>
                    <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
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
              </Disclosure>
            </View>

            {/* Grupo: Sobre e créditos */}
            <View style={styles.group}>
              <GroupHeader
                icon={ICONS.info}
                tone="calendar"
                title="Sobre e créditos"
                subtitle={`VITRACK v${appVersion} · registro pessoal`}
              />
              <SurfaceCard style={styles.subPanel}>
                <View style={[styles.infoRow, styles.infoRowFirst, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Versão</Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>{appVersion}</Text>
                </View>
                <View style={[styles.infoRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Banco de dados</Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>SQLite local</Text>
                </View>
                <View style={[styles.infoRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Dados salvos</Text>
                  <Text style={[styles.infoValue, { color: colors.text }]}>
                    {userMeds.length} tratamento(s) • {weightEntries.length} peso(s)
                  </Text>
                </View>
                <View style={styles.creditsBlock}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Dados nutricionais</Text>
                  <Text style={[styles.creditsText, { color: colors.textBody }]}>
                    Tabela Brasileira de Composição de Alimentos (TACO), 4ª edição revisada e ampliada — NEPA/UNICAMP,
                    2011.{'\n'}
                    Citação: NEPA/UNICAMP. Tabela Brasileira de Composição de Alimentos (TACO). 4. ed. rev. e ampl.
                    Campinas: NEPA-UNICAMP, 2011.{'\n'}
                    Licença: é permitida a reprodução parcial ou total desta obra, desde que citada a fonte. © 2011
                    NEPA/UNICAMP.{'\n'}
                    Os valores são médias por 100 g; o app não interpreta valores nem prescreve dieta.
                  </Text>
                </View>
                <View style={styles.creditsBlock}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Ícones</Text>
                  <Text style={[styles.creditsText, { color: colors.textBody }]}>
                    Designed by Flat Icons, Magnific, Flat-icons-com, bqlqn and Royyan Wijaya from Flaticon
                    (www.flaticon.com).{'\n'}
                    Licença Flaticon: uso pessoal e comercial com atribuição aos autores.
                  </Text>
                </View>
              </SurfaceCard>
            </View>

            {/* Apagar dados */}
            <View
              style={[
                styles.dangerCard,
                { backgroundColor: colors.dangerSoft, borderColor: isDark ? colors.danger : '#f0c4c9' },
              ]}
            >
              <View style={styles.dangerCopy}>
                <View
                  style={[
                    styles.dangerIcon,
                    {
                      backgroundColor: isDark ? colors.cardAlt : colors.surface,
                      borderColor: isDark ? colors.danger : '#f0c4c9',
                    },
                  ]}
                >
                  <Image source={ICONS.trash} style={styles.dangerIconImg} resizeMode="contain" alt="" />
                </View>
                <View style={styles.flex1}>
                  <Text style={[styles.dangerTitle, { color: colors.text }]} accessibilityRole="header">
                    Apagar dados deste dispositivo
                  </Text>
                  <Text style={[styles.dangerText, { color: colors.textBody }]}>
                    Remove todos os registros, preferências, PIN e lembretes salvos aqui. Não existe conta para excluir
                    — e não há como recuperar depois. Exporte um backup antes.
                  </Text>
                </View>
              </View>
              <DangerOutlineButton label="Apagar dados deste dispositivo" onPress={handleReset} />
            </View>
          </View>
        </View>

        {/* Rodapé local */}
        <View style={styles.localFoot}>
          <Ionicons name="shield-checkmark-outline" size={15} color={toneInk('stock', colors, isDark)} />
          <Text style={[styles.localFootText, { color: colors.textMuted }]}>
            Sem conta e sem nuvem: seus dados ficam só aqui.
          </Text>
          <Text style={[styles.localFootMeta, { color: colors.textMuted }]}>
            VITRACK v{appVersion} · Dados salvos localmente • Privacidade total
          </Text>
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

        <Modal
          visible={exportVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setExportVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setExportVisible(false)}
              accessibilityLabel="Fechar"
            />
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                  Exportar Backup
                </Text>
                <ModalCloseButton onPress={() => setExportVisible(false)} />
              </View>
              <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
                <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>Formato</Text>
                <View style={styles.exportOptions} accessibilityRole="radiogroup" accessibilityLabel="Formato do backup">
                  {(['json', 'csv'] as const).map((fmt) => {
                    const active = exportType === fmt;
                    return (
                      <Pressable
                        key={fmt}
                        style={[
                          styles.exportOption,
                          {
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active
                              ? colors.primarySoft
                              : isDark
                              ? colors.card
                              : colors.surface,
                          },
                        ]}
                        onPress={() => setExportType(fmt)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active, selected: active }}
                        accessibilityLabel={`${fmt.toUpperCase()} — ${
                          fmt === 'json' ? 'Estrutura completa' : 'Para planilhas'
                        }`}
                      >
                        <Text
                          style={[
                            styles.exportLabel,
                            { color: active ? toneInk('dose', colors, isDark) : colors.text },
                          ]}
                        >
                          {fmt.toUpperCase()}
                        </Text>
                        <Text style={[styles.exportDesc, { color: colors.textMuted }]}>
                          {fmt === 'json' ? 'Estrutura completa' : 'Para planilhas'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {exportType === 'json' && (
                  <>
                    <View style={styles.rowBetween}>
                      <View style={styles.flex1}>
                        <Text style={[styles.settingLabel, { color: colors.text }]}>Proteger com senha</Text>
                        <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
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
              <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
                <Button variant="outline" onPress={() => setExportVisible(false)}>
                  Cancelar
                </Button>
                <Button variant="primary" onPress={handleExport}>
                  Exportar
                </Button>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={importVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setImportVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setImportVisible(false)}
              accessibilityLabel="Fechar"
            />
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                  Restaurar Backup
                </Text>
                <ModalCloseButton onPress={() => setImportVisible(false)} />
              </View>
              <ScrollView
                style={styles.modalScroll}
                contentContainerStyle={styles.modalBody}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  Escolha o arquivo de backup exportado pelo VITRACK (.json ou .shotsy.json, inclusive com senha) ou
                  cole o conteúdo abaixo. Nada é enviado para servidores.
                </Text>
                <Button
                  variant="outline"
                  fullWidth
                  onPress={handlePickBackupFile}
                  leftIcon={<Ionicons name="document-attach-outline" size={18} color={colors.primary} />}
                >
                  Escolher arquivo de backup
                </Button>
                {importFileName ? (
                  <Text style={[styles.importFileHint, { color: toneInk('stock', colors, isDark) }]}>
                    Arquivo selecionado: {importFileName}
                  </Text>
                ) : null}
                <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>
                  Ou cole o conteúdo do arquivo .json exportado
                </Text>
                <Input
                  value={importText}
                  onChangeText={setImportText}
                  placeholder='{"medications": [...], "treatments": [...]}'
                  multiline
                  numberOfLines={6}
                  inputStyle={{ minHeight: 140 }}
                  accessibilityLabel="Conteúdo do backup JSON"
                />
                <Input
                  label="Senha (se criptografado)"
                  value={importPassword}
                  onChangeText={setImportPassword}
                  secureTextEntry
                  placeholder="Somente para backups protegidos"
                />
              </ScrollView>
              <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
                <Button variant="outline" onPress={() => setImportVisible(false)}>
                  Cancelar
                </Button>
                <Button variant="primary" onPress={handleImport}>
                  Restaurar
                </Button>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={phaseVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setPhaseVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setPhaseVisible(false)}
              accessibilityLabel="Fechar"
            />
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                  Fase do tratamento
                </Text>
                <ModalCloseButton onPress={() => setPhaseVisible(false)} />
              </View>
              <ScrollView
                style={styles.modalScroll}
                contentContainerStyle={styles.modalBody}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  A fase é definida por você. O app não decide nem sugere quando mudar.
                </Text>
                <View style={styles.chipsGrid}>
                  {TREATMENT_PHASES.map((phase) => {
                    const active = phaseValue === phase.id;
                    return (
                      <OptionChip
                        key={phase.id}
                        label={phase.label}
                        active={active}
                        onPress={() => setPhaseValue(phase.id)}
                        style={styles.chipHalf}
                      />
                    );
                  })}
                </View>
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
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
                  <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                    Plano livre: dose e intervalo podem ser ajustados em “Editar tratamento”. {PHASE_DOSE_NOTICE}
                  </Text>
                )}
                {phaseValue === 'off' && (
                  <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                    Pós-tratamento: o agendamento de doses fica pausado; peso, medidas, composição, alimentação e diário
                    continuam. É possível retomar depois.
                  </Text>
                )}
              </ScrollView>
              <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
                <Button variant="outline" onPress={() => setPhaseVisible(false)}>
                  Cancelar
                </Button>
                <Button variant="primary" onPress={requestPhaseSave} loading={setTreatmentPhase.isPending}>
                  Salvar fase
                </Button>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={pinVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setPinVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setPinVisible(false)}
              accessibilityLabel="Fechar"
            />
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                  Definir PIN
                </Text>
                <ModalCloseButton onPress={() => setPinVisible(false)} />
              </View>
              <ScrollView
                style={styles.modalScroll}
                contentContainerStyle={styles.modalBody}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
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
                {pinError ? (
                  <Text style={[styles.pinError, { color: colors.danger }]} accessibilityLiveRegion="polite">
                    {pinError}
                  </Text>
                ) : null}
              </ScrollView>
              <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
                <Button variant="outline" onPress={() => setPinVisible(false)}>
                  Cancelar
                </Button>
                <Button variant="primary" onPress={handleSavePin} loading={updateSetting.isPending}>
                  Salvar PIN
                </Button>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          visible={resetVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setResetVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setResetVisible(false)}
              accessibilityLabel="Fechar"
            />
            <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                  Resetar app
                </Text>
                <ModalCloseButton onPress={() => setResetVisible(false)} />
              </View>
              <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  Isso apaga TODOS os dados (medicamentos, aplicações, efeitos, pesos, diário, estoque e vitais). Um
                  backup JSON será baixado automaticamente antes de apagar.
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
              <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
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
      </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Constantes visuais e componentes auxiliares
// ---------------------------------------------------------------------------

/** Ícones Flaticon (coloridos) usados nos itens principais. */
const ICONS = {
  pills: require('../../assets/flaticon/pills.png') as ImageSourcePropType,
  goals: require('../../assets/flaticon/goals.png') as ImageSourcePropType,
  vitals: require('../../assets/flaticon/vitals.png') as ImageSourcePropType,
  water: require('../../assets/flaticon/water.png') as ImageSourcePropType,
  measures: require('../../assets/flaticon/tape.png') as ImageSourcePropType,
  pressure: require('../../assets/flaticon/pressure.png') as ImageSourcePropType,
  bloodDrop: require('../../assets/flaticon/blood-drop.png') as ImageSourcePropType,
  bell: require('../../assets/flaticon/bell.png') as ImageSourcePropType,
  moon: require('../../assets/flaticon/moon.png') as ImageSourcePropType,
  lock: require('../../assets/flaticon/lock.png') as ImageSourcePropType,
  backup: require('../../assets/flaticon/backup.png') as ImageSourcePropType,
  info: require('../../assets/flaticon/info.png') as ImageSourcePropType,
  trophy: require('../../assets/flaticon/trophy.png') as ImageSourcePropType,
  help: require('../../assets/flaticon/help.png') as ImageSourcePropType,
  trash: require('../../assets/flaticon/trash.png') as ImageSourcePropType,
  calendar: require('../../assets/flaticon/calendar.png') as ImageSourcePropType,
  progress: require('../../assets/flaticon/progress.png') as ImageSourcePropType,
  stock: require('../../assets/flaticon/stock.png') as ImageSourcePropType,
  planner: require('../../assets/flaticon/planner.png') as ImageSourcePropType,
  dose: require('../../assets/flaticon/syringe.png') as ImageSourcePropType,
};

const THEME_OPTIONS: { value: ThemeScheme; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Sistema' },
];

const PRIVACY_SUMMARY = [
  {
    title: 'Dados só neste dispositivo',
    text: 'Doses, efeitos, peso, medidas e demais registros ficam armazenados localmente.',
  },
  {
    title: 'Sem conta e sem nuvem',
    text: 'Nada é sincronizado nem enviado para servidores do VITRACK.',
  },
  {
    title: 'Você no controle',
    text: 'Exporte um backup ou apague tudo quando quiser, sem depender de ninguém.',
  },
];

const HELP_ITEMS = [
  {
    id: 'lembretes',
    title: 'Os lembretes disparam no navegador?',
    body: 'No navegador as preferências e horários ficam salvos, mas o alerta do sistema não dispara. No celular, os lembretes usam apenas as notificações locais do aparelho e dependem da permissão do sistema. O VITRACK não envia mensagens nem precisa de internet.',
  },
  {
    id: 'dados',
    title: 'Onde ficam os meus dados?',
    body: 'Somente neste dispositivo, em um banco SQLite local (no navegador ou no aparelho). Não há conta, não há sincronização e nada é enviado para servidores do VITRACK.',
  },
  {
    id: 'backup',
    title: 'Como guardar uma cópia?',
    body: 'Em Privacidade e dados → Backup e restauração você exporta um arquivo .json (ou .shotsy.json protegido com senha) para guardar onde preferir e restaura quando quiser.',
  },
  {
    id: 'clinico',
    title: 'O app interpreta os meus dados?',
    body: 'Não. O VITRACK é um registro pessoal: ele organiza os dados que você adicionou, mas não é diagnóstico, não avalia o efeito de medicamentos e não orienta tratamento. Leve dúvidas a um profissional de saúde.',
  },
];

/** Tom de texto/ícone legível (AA) por categoria, respeitando o tema. */
function toneInk(tone: CategoryTone, colors: ThemeColors, isDark: boolean): string {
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

function IconTile({ source, tone, size = 38 }: { source: ImageSourcePropType; tone: CategoryTone; size?: number }) {
  const { isDark } = useTheme();
  const glyph = Math.round(size * 0.72);
  return (
    <View
      style={[
        styles.iconTile,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          backgroundColor: categoryTintFor(tone, isDark),
        },
      ]}
    >
      <Image
        source={source}
        style={{ width: glyph, height: glyph }}
        resizeMode="contain"
        alt=""
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    </View>
  );
}

function SoftIcon({ name, tone = 'dose' }: { name: ComponentProps<typeof Ionicons>['name']; tone?: CategoryTone }) {
  const { colors, isDark } = useTheme();
  return (
    <View style={[styles.softIcon, { backgroundColor: categoryTintFor(tone, isDark) }]}>
      <Ionicons name={name} size={17} color={toneInk(tone, colors, isDark)} />
    </View>
  );
}

function SurfaceCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 600;
  return (
    <View
      style={[
        styles.surfaceCard,
        { backgroundColor: colors.surface, borderColor: colors.border, padding: compact ? 14 : 18 },
        style,
      ]}
    >
      {children}
    </View>
  );
}

function GroupHeader({
  icon,
  tone = 'dose',
  title,
  subtitle,
  right,
}: {
  icon?: ImageSourcePropType;
  tone?: CategoryTone;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.groupHeader}>
      {icon ? <IconTile source={icon} tone={tone} size={36} /> : null}
      <View style={styles.flex1}>
        <Text style={[styles.groupTitle, { color: colors.text }]} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? <Text style={[styles.groupSubtitle, { color: colors.textMuted }]}>{subtitle}</Text> : null}
      </View>
      {right ? <View style={styles.groupHeaderRight}>{right}</View> : null}
    </View>
  );
}

function Disclosure({
  title,
  summary,
  icon,
  tone = 'dose',
  defaultOpen = false,
  dense = false,
  children,
}: {
  title: string;
  summary?: string;
  icon?: ImageSourcePropType;
  tone?: CategoryTone;
  defaultOpen?: boolean;
  dense?: boolean;
  children: ReactNode;
}) {
  const { colors, isDark } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View
      style={[
        styles.disclosure,
        { borderColor: open ? colors.primaryBorder : colors.border, backgroundColor: isDark ? colors.cardAlt : colors.surface },
      ]}
    >
      <Pressable
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => [
          styles.disclosureHead,
          dense && styles.disclosureHeadDense,
          pressed && styles.pressedSoft,
        ]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}${summary ? `. ${summary}` : ''}`}
      >
        {icon ? <IconTile source={icon} tone={tone} size={dense ? 28 : 34} /> : null}
        <View style={styles.flex1}>
          <Text style={[dense ? styles.rowTitleDense : styles.rowTitle, { color: colors.text }]}>{title}</Text>
          {summary ? <Text style={[styles.rowSummary, { color: colors.textMuted }]}>{summary}</Text> : null}
        </View>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textMuted}
          style={styles.chev}
        />
      </Pressable>
      {open ? (
        <View
          style={[
            styles.disclosureBody,
            dense && styles.disclosureBodyDense,
            { borderTopColor: colors.border, backgroundColor: isDark ? colors.card : '#fbfcfe' },
          ]}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}

function OptionChip({
  label,
  active,
  onPress,
  accessibilityLabel,
  style,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, isDark } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.optionChip,
        {
          borderColor: active ? colors.primary : colors.border,
          backgroundColor: active ? colors.primarySoft : isDark ? colors.card : colors.surface,
        },
        pressed && styles.pressedSoft,
        style,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Text
        style={[
          styles.optionChipText,
          { color: active ? toneInk('dose', colors, isDark) : colors.textBody },
          active && styles.optionChipTextActive,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Campo numérico de configuração com rascunho local.
 *
 * Antes o valor exibido era o próprio dado salvo: ao apagar para digitar
 * outro número, o texto virava vazio/inválido, a gravação era ignorada e o
 * campo voltava ao valor antigo — impossível editar no Android. Agora o texto
 * fica local enquanto o campo está em edição e só é gravado ao sair/confirmar.
 */
function NumberSettingInput({
  value,
  onCommit,
  keyboardType = 'decimal-pad',
  accessibilityLabel,
  placeholder,
  style,
  helperText,
}: {
  value: string;
  onCommit: (text: string) => void;
  keyboardType?: ComponentProps<typeof Input>['keyboardType'];
  accessibilityLabel?: string;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
  helperText?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  const commit = () => {
    setEditing(false);
    if (draft.trim() !== value.trim()) onCommit(draft);
  };
  return (
    <Input
      value={editing ? draft : value}
      onChangeText={(text) => {
        if (!editing) setEditing(true);
        setDraft(text);
      }}
      onFocus={() => {
        setEditing(true);
        setDraft(value);
      }}
      onBlur={commit}
      onSubmitEditing={commit}
      keyboardType={keyboardType}
      accessibilityLabel={accessibilityLabel}
      placeholder={placeholder}
      style={style}
      helperText={helperText}
    />
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  fullWidth = false,
}: {
  options: { value: T; label: string; accessibilityLabel?: string }[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  fullWidth?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const activeBg = isDark ? colors.primary : colors.primaryDark;
  const activeText = isDark ? colors.background : '#ffffff';
  return (
    <View
      style={[
        styles.segmented,
        { backgroundColor: isDark ? colors.cardAlt : '#e9eef5' },
        fullWidth && styles.segmentedFull,
      ]}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.segBtn,
              fullWidth && styles.segBtnFull,
              active && { backgroundColor: activeBg },
              pressed && !active && styles.pressedSoft,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, selected: active }}
            accessibilityLabel={option.accessibilityLabel ?? option.label}
          >
            <Text
              style={[
                styles.segBtnText,
                { color: active ? activeText : colors.textMuted },
                active && styles.segBtnTextActive,
              ]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function DangerOutlineButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors, isDark } = useTheme();
  const ink = toneInk('alert', colors, isDark);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.dangerBtn,
        {
          backgroundColor: isDark ? colors.cardAlt : colors.surface,
          borderColor: colors.danger,
        },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name="trash-outline" size={17} color={ink} />
      <Text style={[styles.dangerBtnText, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

function ModalCloseButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.modalClose, pressed && styles.pressedSoft]}
      accessibilityRole="button"
      accessibilityLabel="Fechar"
      hitSlop={8}
    >
      <Ionicons name="close" size={22} color={colors.textMuted} />
    </Pressable>
  );
}

function IconButton({
  icon,
  color,
  onPress,
  label,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  color: string;
  onPress: () => void;
  label?: string;
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      style={[styles.iconButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
      onPress={onPress}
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
  const { colors, isDark } = useTheme();
  const steps = parseJson<{ week?: number; day?: number; dose: number }[]>(med.titrationSchedule, []);
  const currentStep = med.titrationStep ?? 0;
  const rowBg = isDark ? colors.cardAlt : colors.surface;
  const activeBg = isDark ? colors.primary : colors.primaryDark;
  const activeFg = isDark ? colors.background : '#ffffff';

  return (
    <View style={[styles.medCard, { backgroundColor: rowBg, borderColor: colors.border }]}>
      <View style={styles.medCardHeader}>
        <View style={[styles.medIcon, { backgroundColor: `${med.color ?? '#16a34a'}20` }]}>
          <AppIcon name={medIconName(med.icon)} size={22} />
        </View>
        <View style={styles.flex1}>
          <View style={styles.badgeRow}>
            <Text style={[styles.medName, { color: colors.text }]}>{med.name}</Text>
            {med.isActive ? (
              <Badge variant="success" size="small">
                Ativo
              </Badge>
            ) : (
              <Badge variant="default" size="small">
                Encerrado
              </Badge>
            )}
          </View>
          <Text style={[styles.medDetail, { color: colors.textMuted }]}>
            {formatDose(med.currentDose, med.doseUnit)} •{' '}
            {med.intervalDays ? `a cada ${med.intervalDays} dias` : frequencyLabel(med.frequency)}
            {med.holdDose
              ? ' • dose mantida'
              : med.customDose != null && med.customDoseCount != null
              ? ` • ${med.customDoseCount} ${med.customDoseCount === 1 ? 'aplicação' : 'aplicações'} em ${formatDose(med.customDose, med.doseUnit)}`
              : ''}
            {med.form === 'oral' ? ' • comprimido' : ''}
          </Text>
          <Text style={[styles.medDetail, { color: colors.textMuted }]}>
            Iniciado em {formatDateOnly(med.startDate)}
          </Text>
        </View>
        <View style={styles.medActions}>
          <IconButton
            icon="create-outline"
            color={toneInk('dose', colors, isDark)}
            onPress={onEdit}
            label="Editar tratamento"
          />
          <IconButton
            icon="trash-outline"
            color={toneInk('alert', colors, isDark)}
            onPress={onDelete}
            label="Excluir tratamento"
          />
        </View>
      </View>

      {steps.length > 0 && (
        <View
          style={[
            styles.titrationSection,
            { borderTopColor: colors.border, backgroundColor: isDark ? colors.card : '#f7faff' },
          ]}
        >
          <Text style={[styles.titrationTitle, { color: colors.textBody }]}>Plano de Titulação</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.titrationSteps}>
              {steps.map((step, idx) => {
                const isCurrent = idx === currentStep;
                const isDone = idx < currentStep;
                const stepDone = idx <= currentStep;
                return (
                  <View
                    key={idx}
                    style={[
                      styles.titrationStep,
                      { backgroundColor: rowBg, borderColor: colors.border },
                      isDone && {
                        backgroundColor: categoryTintFor('stock', isDark),
                        borderColor: toneInk('stock', colors, isDark),
                      },
                      isCurrent && { backgroundColor: rowBg, borderColor: colors.primary, borderWidth: 2 },
                    ]}
                  >
                    <View
                      style={[
                        styles.titrationStepNum,
                        { backgroundColor: isDark ? colors.cardPressed : '#e9eef5' },
                        stepDone && { backgroundColor: activeBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.titrationStepNumText,
                          { color: colors.textBody },
                          stepDone && { color: activeFg },
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    </View>
                    <View>
                      <Text style={[styles.titrationWeek, { color: colors.textMuted }]}>
                        {titrationStepLabel(step)}
                      </Text>
                      <Text style={[styles.titrationDose, { color: colors.text }]}>
                        {formatDose(step.dose, med.doseUnit)}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}

      <View style={[styles.treatmentFooter, { borderTopColor: colors.border }]}>
        {onPhase && (
          <Button variant="ghost" size="small" onPress={onPhase}>
            Fase do tratamento
          </Button>
        )}
        <Button variant="ghost" size="small" onPress={onToggle}>
          {med.isActive ? 'Encerrar tratamento' : 'Reativar tratamento'}
        </Button>
      </View>
    </View>
  );
}

function TreatmentModal({ visible, onClose, onSave, form, setForm, allMeds, isEditing, saving }: any) {
  const { colors, isDark } = useTheme();
  const [query, setQuery] = useState('');

  const filteredMeds = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return allMeds;
    return allMeds.filter((med: any) =>
      `${med.name} ${med.brandName ?? ''} ${med.activeIngredient}`.toLowerCase().includes(term)
    );
  }, [allMeds, query]);

  if (!visible) return null;

  const fieldRowBg = isDark ? colors.card : colors.surface;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar" />
        <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
              {isEditing ? 'Editar Medicamento' : 'Adicionar Medicamento'}
            </Text>
            <ModalCloseButton onPress={onClose} />
          </View>

          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalBody}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>Medicamento</Text>
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar por nome ou princípio ativo"
              leftIcon={<Ionicons name="search-outline" size={18} color={colors.textMuted} />}
              accessibilityLabel="Buscar medicamento"
            />
            <View style={styles.medOptions}>
              {filteredMeds.length === 0 && (
                <Text style={[styles.emptyCatalog, { color: colors.textMuted }]}>
                  Nenhum medicamento encontrado.
                </Text>
              )}
              {filteredMeds.map((med: any) => {
                const selected = form.medicationId === med.id;
                return (
                  <Pressable
                    key={med.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Selecionar ${med.name}`}
                    accessibilityState={{ selected }}
                    style={[
                      styles.medOption,
                      {
                        borderColor: selected ? colors.primary : colors.border,
                        backgroundColor: selected ? colors.primarySoft : fieldRowBg,
                      },
                    ]}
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
                    <View style={styles.flex1}>
                      <Text style={[styles.medOptionName, { color: colors.text }]}>{med.name}</Text>
                      <Text style={[styles.medOptionDetail, { color: colors.textMuted }]}>
                        {med.activeIngredient} • {frequencyLabel(med.frequency)}
                      </Text>
                      <Text style={[styles.medOptionDetail, { color: colors.textMuted }]}>
                        {med.defaultDose != null ? `Início ${formatDose(med.defaultDose, med.doseUnit)}` : ''}
                        {med.maxDose != null ? ` • máx. ${formatDose(med.maxDose, med.doseUnit)}` : ''}
                      </Text>
                      {med.concentration ? (
                        <Text style={[styles.medOptionHint, { color: colors.textMuted }]}>{med.concentration}</Text>
                      ) : null}
                    </View>
                    {selected && (
                      <Ionicons name="checkmark-circle" size={20} color={toneInk('dose', colors, isDark)} />
                    )}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.formRow}>
              <Input
                label="Dose Atual *"
                value={String(form.currentDose ?? '')}
                onChangeText={(v) => setForm({ ...form, currentDose: v })}
                placeholder="Ex: 0,5"
                keyboardType="decimal-pad"
                style={styles.formField}
              />
              <Input
                label="Unidade"
                value={form.doseUnit}
                onChangeText={(v) => setForm({ ...form, doseUnit: v })}
                placeholder="mg"
                style={styles.formFieldUnit}
              />
            </View>

            <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>
              A cada quantos dias é a toma?
            </Text>
            <View style={styles.chipsRow}>
              <OptionChip
                label="Semanal"
                active={form.intervalDays == null}
                onPress={() => setForm({ ...form, intervalDays: null })}
                style={{ minWidth: 84 }}
              />
              {[5, 7, 10, 14, 15, 30].map((dias) => (
                <OptionChip
                  key={dias}
                  label={`${dias}d`}
                  active={form.intervalDays === dias}
                  onPress={() => setForm({ ...form, intervalDays: dias })}
                  style={{ minWidth: 48 }}
                />
              ))}
            </View>
            <Text style={[styles.modalHint, { color: colors.textMuted }]}>
              {form.intervalDays && form.intervalDays !== 7
                ? `Uma aplicação a cada ${form.intervalDays} dias, contando da data de início.`
                : 'Semanal usa o dia da semana abaixo. Para diário, escolha "Diária" na frequência.'}
            </Text>

            <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>Frequência</Text>
            <View style={styles.chipsGrid}>
              {FREQUENCY_OPTIONS.map((opt) => (
                <OptionChip
                  key={opt.value}
                  label={opt.label}
                  active={form.frequency === opt.value}
                  onPress={() => setForm({ ...form, frequency: opt.value })}
                  style={styles.chipHalf}
                />
              ))}
            </View>

            {form.frequency === 'weekly' && (form.intervalDays == null || form.intervalDays === 7) && (
              <>
                <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>Dia da toma</Text>
                <View style={styles.chipsRow}>
                  {WEEK_DAYS.map((day, idx) => (
                    <OptionChip
                      key={day}
                      label={day}
                      active={form.injectionDay === idx}
                      onPress={() => setForm({ ...form, injectionDay: idx })}
                      style={styles.weekDayChip}
                    />
                  ))}
                </View>
              </>
            )}

            <View style={styles.rowBetween}>
              <View style={styles.flex1}>
                <Text style={[styles.settingLabel, { color: colors.text }]}>Manter a dose</Text>
                <Text style={[styles.settingDesc, { color: colors.textMuted }]}>
                  Não aumenta a dose com o tempo (ignora a titulação)
                </Text>
              </View>
              <Switch value={!!form.holdDose} onValueChange={(v) => setForm({ ...form, holdDose: v })} />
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
            <Text style={[styles.modalHint, { color: colors.textMuted }]}>
              Este app não substitui orientação médica. Siga sempre a prescrição.
            </Text>
          </ScrollView>

          <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
            <Button variant="outline" onPress={onClose}>
              Cancelar
            </Button>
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
  const { colors, isDark } = useTheme();
  if (!visible) return null;
  const fieldRowBg = isDark ? colors.card : colors.surface;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fechar" />
        <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
              {isEditing ? 'Editar Medicamento' : 'Novo Medicamento'}
            </Text>
            <ModalCloseButton onPress={onClose} />
          </View>

          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalBody}
            keyboardShouldPersistTaps="handled"
          >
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
                placeholder="Ex: 0,6"
                keyboardType="decimal-pad"
                style={styles.formField}
              />
              <Input
                label="Unidade"
                value={form.doseUnit}
                onChangeText={(v) => setForm({ ...form, doseUnit: v })}
                placeholder="mg"
                style={styles.formFieldUnit}
              />
            </View>
            <Input
              label="Dose máxima"
              value={String(form.maxDose ?? '')}
              onChangeText={(v) => setForm({ ...form, maxDose: v })}
              placeholder="Ex: 3,0"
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

            <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>Frequência</Text>
            <View style={styles.chipsGrid}>
              {FREQUENCY_OPTIONS.map((opt) => (
                <OptionChip
                  key={opt.value}
                  label={opt.label}
                  active={form.frequency === opt.value}
                  onPress={() => setForm({ ...form, frequency: opt.value })}
                  style={styles.chipHalf}
                />
              ))}
            </View>

            <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>Cor</Text>
            <View style={styles.colorRow}>
              {MED_COLORS.map((color) => {
                const selected = form.color === color;
                return (
                  <Pressable
                    key={color}
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: color, borderColor: selected ? colors.text : 'transparent' },
                    ]}
                    onPress={() => setForm({ ...form, color })}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Cor ${color}`}
                  />
                );
              })}
            </View>

            <Text style={[styles.modalSectionTitle, { color: colors.textSecondary }]}>Ícone</Text>
            <View style={styles.colorRow}>
              {MED_ICONS.map((icon) => {
                const selected = form.icon === icon;
                return (
                  <Pressable
                    key={icon}
                    style={[
                      styles.iconSwatch,
                      { backgroundColor: selected ? colors.primarySoft : fieldRowBg, borderColor: selected ? colors.primary : colors.border },
                    ]}
                    onPress={() => setForm({ ...form, icon })}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Ícone ${medIconName(icon)}`}
                  >
                    <AppIcon name={medIconName(icon)} size={18} />
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
            <Button variant="outline" onPress={onClose}>
              Cancelar
            </Button>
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
  scroll: { flex: 1, backgroundColor: '#f4f5f7' },
  scrollContent: { flexGrow: 1 },
  page: { width: '100%', alignSelf: 'center', paddingBottom: 96, gap: 16 },

  // Cabeçalho da página
  pageHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 2,
  },
  pageHeadNarrow: { flexDirection: 'column', alignItems: 'stretch' },
  pageHeadCopy: { flexShrink: 1, minWidth: 200 },
  pageTitle: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6, color: '#14243b' },
  pageSubtitle: { fontSize: 13.5, lineHeight: 20, color: '#52657e', marginTop: 4 },
  headChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: '#ffffff',
    borderColor: '#e6e9ee',
  },
  headChipText: { fontSize: 12, fontWeight: '800', color: '#52657e' },

  // Grade principal
  grid: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  gridStack: { flexDirection: 'column', alignItems: 'stretch' },
  colSide: { minWidth: 0, gap: 16 },
  colSideWide: { flex: 0.82 },
  colMain: { minWidth: 0, gap: 20 },
  colMainWide: { flex: 1.18 },
  flex1: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  pressedSoft: { opacity: 0.72 },

  // Painéis e grupos
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  surfaceCard: { borderRadius: 18, borderWidth: 1, gap: 12, overflow: 'hidden' },
  subPanel: { gap: 10 },
  group: { gap: 10 },
  groupHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
  },
  groupHeaderRight: { marginLeft: 'auto' },
  groupTitle: { fontSize: 16.5, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3, color: '#14243b' },
  groupSubtitle: { fontSize: 12, lineHeight: 17, color: '#6b7a90', marginTop: 1 },
  groupNote: { fontSize: 12, lineHeight: 17, color: '#6b7a90', paddingHorizontal: 2 },
  panelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  sectionTitle: { fontSize: 15.5, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  sectionSubtitle: { fontSize: 12, lineHeight: 17, color: '#6b7a90', marginTop: 1 },
  sectionHint: { fontSize: 12, lineHeight: 17, color: '#6b7a90' },
  titleWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 14.5, lineHeight: 20, fontWeight: '800', color: '#14243b' },
  rowTitleStrong: { fontSize: 14.5, lineHeight: 20, fontWeight: '800', color: '#14243b' },
  rowTitleDense: { fontSize: 13.5, lineHeight: 19, fontWeight: '700', color: '#14243b' },
  rowSummary: { fontSize: 12, lineHeight: 16.5, color: '#6b7a90', marginTop: 1 },
  chev: { marginLeft: 2 },

  // Perfil local
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eaf3ff',
    borderColor: '#cfe2fb',
  },
  avatarLetter: { fontSize: 22, fontWeight: '800', letterSpacing: -0.2, color: '#1b6fd6' },
  profileText: { fontSize: 12, lineHeight: 17, color: '#6b7a90', marginTop: 2 },
  profileForm: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '800', color: '#14243b' },
  optional: { fontSize: 12, fontWeight: '600', color: '#6b7a90' },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  nameInput: { flex: 1, minWidth: 0 },
  fieldHint: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90' },
  fieldFeedback: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  fieldFeedbackText: { flex: 1, fontSize: 12, lineHeight: 16, fontWeight: '700' },

  // Privacidade e ajuda
  privacyList: { gap: 11 },
  privacyItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  privacyCheck: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  privacyTitle: { fontSize: 13, lineHeight: 18, fontWeight: '800', color: '#14243b' },
  privacyText: { fontSize: 12, lineHeight: 17, color: '#6b7a90', marginTop: 1 },
  faqList: { gap: 8 },
  faqText: { fontSize: 12.5, lineHeight: 18.5, color: '#52657e' },

  // Linhas e rótulos
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  rowWrap: { flexWrap: 'wrap' },
  rowLast: { borderBottomWidth: 0 },
  rowNote: {
    fontSize: 11.5,
    lineHeight: 17,
    color: '#6b7a90',
    marginTop: 2,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#e6e9ee',
  },
  fieldBlock: { gap: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e6e9ee' },
  settingLabel: { fontSize: 13.5, fontWeight: '700', color: '#14243b' },
  settingDesc: { fontSize: 12, lineHeight: 17, color: '#6b7a90', marginTop: 2 },

  // Medicamentos
  addMedCard: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 26,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#cfd6df',
    backgroundColor: '#ffffff',
  },
  addMedTitle: { fontSize: 16, fontWeight: '800', color: '#14243b', marginTop: 4 },
  addMedText: { fontSize: 13, lineHeight: 18, color: '#6b7a90', textAlign: 'center' },
  medCard: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', backgroundColor: '#ffffff', borderColor: '#e6e9ee' },
  medCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  medIcon: { width: 46, height: 46, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  medName: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  medDetail: { fontSize: 12.5, lineHeight: 18, color: '#6b7a90', marginTop: 2 },
  medActions: { flexDirection: 'row', gap: 6 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e6e9ee',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  titrationSection: { padding: 14, borderTopWidth: 1, borderTopColor: '#e6e9ee', backgroundColor: '#f7faff' },
  titrationTitle: { fontSize: 13, fontWeight: '700', color: '#52657e', marginBottom: 10 },
  titrationSteps: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  titrationStep: {
    width: 96,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e6e9ee',
  },
  titrationStepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#e9eef5',
  },
  titrationStepNumText: { color: '#52657e', fontWeight: '700', fontSize: 12 },
  titrationWeek: { fontSize: 11, color: '#6b7a90', textAlign: 'center' },
  titrationDose: { fontSize: 13, fontWeight: '700', color: '#14243b', textAlign: 'center', marginTop: 1 },
  treatmentFooter: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#e6e9ee',
    alignItems: 'flex-end',
    flexWrap: 'wrap',
    gap: 4,
  },

  // Catálogo
  catalogActions: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  catalogList: { borderRadius: 14, borderWidth: 1, overflow: 'hidden', borderColor: '#e6e9ee', backgroundColor: '#ffffff' },
  emptyCatalog: { padding: 18, fontSize: 13, color: '#6b7a90', textAlign: 'center' },
  catalogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e6e9ee',
  },
  catalogRowLast: { borderBottomWidth: 0 },
  catalogName: { fontSize: 14.5, fontWeight: '700', color: '#14243b' },
  catalogDetail: { fontSize: 12, lineHeight: 17, color: '#6b7a90', marginTop: 2 },
  catalogSource: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90', marginTop: 2 },

  // Chips de opção
  optionChip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: '#e6e9ee',
    backgroundColor: '#ffffff',
  },
  optionChipText: { fontSize: 13, fontWeight: '700', color: '#52657e' },
  optionChipTextActive: { fontWeight: '800' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chipsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipThird: { flexBasis: '29%', flexGrow: 1 },
  chipHalf: { flexBasis: '46%', flexGrow: 1, minHeight: 48 },
  weekDayChip: { flexGrow: 1, flexBasis: 44, minWidth: 44, paddingHorizontal: 6 },

  // Faixas e campos
  rangeGroup: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e6e9ee' },
  rangeGroupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rangeGroupTitle: { fontSize: 13.5, fontWeight: '700', color: '#14243b' },
  rangesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  rangeField: { flexBasis: '46%', flexGrow: 1, minWidth: 130, gap: 4 },
  rangeLabel: { fontSize: 12, fontWeight: '600', color: '#52657e' },
  rangeReference: { fontSize: 11.5, lineHeight: 16.5, color: '#6b7a90' },

  // Tema
  themeCopy: { minWidth: 0 },
  segmented: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    padding: 4,
    borderRadius: 13,
    backgroundColor: '#e9eef5',
  },
  segmentedFull: { width: '100%' },
  segBtn: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnFull: { flex: 1, paddingHorizontal: 4 },
  segBtnText: { fontSize: 12.5, fontWeight: '700', color: '#6b7a90' },
  segBtnTextActive: { fontWeight: '800' },

  // Lembretes
  switchList: { gap: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 56,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    borderColor: '#e6e9ee',
  },
  switchRowColumn: { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  switchRowTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  softIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  switchTitle: { fontSize: 13, lineHeight: 18, fontWeight: '800', color: '#14243b' },
  switchDesc: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90', marginTop: 1 },
  reminderInlineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reminderInlineInfo: { flex: 1, minWidth: 150 },
  reminderInlineControls: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  reminderTimesRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  reminderTimeItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  reminderTimeRemove: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  reminderTimesHint: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90' },
  stockThresholdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eaf3ff',
    borderColor: '#cfe2fb',
  },
  stepperBtnDisabled: { opacity: 0.4 },
  stepperValue: { minWidth: 28, textAlign: 'center', fontSize: 18, fontWeight: '800', color: '#14243b' },
  reminderNote: { fontSize: 11.5, lineHeight: 16.5, color: '#6b7a90', paddingHorizontal: 2 },

  // Backup
  backupGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  backupBtn: { flexGrow: 1, flexBasis: 160, paddingHorizontal: 10 },

  // Sobre
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#e6e9ee',
  },
  infoRowFirst: { paddingTop: 0 },
  infoLabel: { fontSize: 12.5, lineHeight: 18, fontWeight: '700', color: '#6b7a90' },
  infoValue: { fontSize: 13, fontWeight: '700', color: '#14243b' },
  creditsBlock: { gap: 4 },
  creditsText: { fontSize: 12, lineHeight: 18, color: '#52657e' },

  // Apagar dados
  dangerCard: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: '#fff0f1',
    borderColor: '#f0c4c9',
  },
  dangerCopy: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  dangerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#f0c4c9',
  },
  dangerIconImg: { width: 30, height: 30 },
  dangerTitle: { fontSize: 15, lineHeight: 20, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  dangerText: { fontSize: 12.5, lineHeight: 18.5, color: '#52657e', marginTop: 4 },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    alignSelf: 'stretch',
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: '#ffffff',
    borderColor: '#d74955',
  },
  dangerBtnText: { fontSize: 13.5, fontWeight: '800', color: '#b32633' },

  // Rodapé
  localFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    columnGap: 7,
    rowGap: 3,
    paddingTop: 4,
  },
  localFootText: { fontSize: 12, fontWeight: '700', color: '#6b7a90' },
  localFootMeta: { fontSize: 11.5, fontWeight: '600', color: '#6b7a90', textAlign: 'center', width: '100%' },

  // Disclosure (seções expansíveis)
  disclosure: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#ffffff',
    borderColor: '#e6e9ee',
  },
  disclosureHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 58,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  disclosureHeadDense: { minHeight: 48, paddingVertical: 8 },
  disclosureBody: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
    backgroundColor: '#fbfcfe',
  },
  disclosureBodyDense: { paddingHorizontal: 12, paddingVertical: 10 },

  // Modais
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(8, 18, 34, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    alignSelf: 'stretch',
  },
  modalContent: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e6e9ee',
    borderRadius: 20,
    width: '100%',
    maxHeight: '90%',
    overflow: 'hidden',
    maxWidth: 520,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e6e9ee',
  },
  modalTitle: { flex: 1, fontSize: 18, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  modalClose: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 14 },
  modalSectionTitle: { fontSize: 13.5, fontWeight: '800', color: '#344862' },
  modalHint: { fontSize: 12, lineHeight: 17, color: '#6b7a90' },
  modalFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#e6e9ee',
  },
  importFileHint: { fontSize: 12.5, fontWeight: '700', color: '#007a63' },
  pinError: { fontSize: 12.5, color: '#b32633', fontWeight: '700' },

  medOptions: { gap: 8 },
  medOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
    borderColor: '#e6e9ee',
  },
  medOptionIcon: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  medOptionName: { fontSize: 14.5, fontWeight: '700', color: '#14243b' },
  medOptionDetail: { fontSize: 12, lineHeight: 17, color: '#6b7a90' },
  medOptionHint: { fontSize: 11.5, color: '#6b7a90', marginTop: 2 },

  formRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  formField: { flex: 1, minWidth: 130 },
  formFieldUnit: { width: 110 },

  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorSwatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 3, borderColor: 'transparent' },
  iconSwatch: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e6e9ee',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },

  exportOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  exportOption: {
    flex: 1,
    minWidth: 140,
    padding: 14,
    borderWidth: 1.5,
    borderRadius: 12,
    alignItems: 'flex-start',
    borderColor: '#e6e9ee',
  },
  exportLabel: { fontSize: 15.5, fontWeight: '800', color: '#14243b' },
  exportDesc: { fontSize: 12, lineHeight: 17, color: '#6b7a90', marginTop: 4 },
});
