'use client';

import { useState, useMemo, useEffect } from 'react';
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
  DateField,
  TimeField,
  HistoryFooter,
  HistoryMonthHeader,
  useProgressiveList,
  Reveal,
} from '@/components/ui';
import { groupByMonth } from '@/utils/history';
import { formatDateOnly, formatDose, frequencyLabel, maskDateInput, parseDateInput, parseJson } from '@/utils/format';
import { ALL_FRONT_SITE_IDS, recommendedSiteId, resolveRotationCycle } from '@/utils/rotation';
import { dateKey, monthLabel, monthMatrix } from '@/utils/dailyLog';
import { buildApplicationTimestamp, combineDateAndTime, timeValueFor } from '@/utils/dateTime';
import { isAppliedLate, normalizeToleranceDays } from '@/utils/adherence';
import { inventoryWarnings } from '@/utils/inventory';
import { phaseLabel } from '@/utils/treatmentPhase';
import {
  useActiveMedication,
  useInjections,
  useUpcomingInjections,
  useInjectionStats,
  useAdministerInjection,
  useGenerateInjectionSchedule,
  useInventory,
  useUpdateInjection,
  useDeleteInjection,
  useDeleteInjections,
  useSettings,
} from '@/hooks';
import { themed, useTheme, type ThemeColors } from '@/theme';
import { category, categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';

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

const WEEKDAYS_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const WEEKDAYS_PLURAL = [
  'domingos',
  'segundas',
  'terças',
  'quartas',
  'quintas',
  'sextas',
  'sábados',
];
const MONTHS_LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const TABS = [
  ['calendar', 'Calendário', 'calendar-outline'],
  ['list', 'Lista', 'list-outline'],
  ['plan', 'Planejar', 'options-outline'],
] as const;

/** Ícones coloridos do Flaticon usados nesta tela. */
const ICONS = {
  syringe: require('../../assets/flaticon/syringe.png'),
  calendar: require('../../assets/flaticon/calendar.png'),
  location: require('../../assets/flaticon/location.png'),
  planner: require('../../assets/flaticon/planner.png'),
  stock: require('../../assets/flaticon/stock.png'),
  pills: require('../../assets/flaticon/pills.png'),
  rotation: require('../../assets/flaticon/rotation.png'),
  progress: require('../../assets/flaticon/progress.png'),
  trophy: require('../../assets/flaticon/trophy.png'),
  info: require('../../assets/flaticon/info.png'),
  trash: require('../../assets/flaticon/trash.png'),
} as const;

type FlatIconName = keyof typeof ICONS;

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function dayTitle(key: string): string {
  const date = new Date(`${key}T12:00:00`);
  if (Number.isNaN(date.getTime())) return key;
  return capitalize(date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', weekday: 'long' }));
}

/** "Quinta-feira, 17 de dezembro" */
function longDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return capitalize(date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }));
}

function timeLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function siteLabel(siteId?: string | null): string {
  if (!siteId) return '';
  return INJECTION_SITES.find((s) => s.id === siteId)?.label || siteId;
}

function weekRangeLabel(start: Date): string {
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const sDay = start.getDate();
  const eDay = end.getDate();
  const sMonth = MONTHS_LONG[start.getMonth()];
  const eMonth = MONTHS_LONG[end.getMonth()];
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `Semana de ${sDay} a ${eDay} de ${sMonth}`;
  }
  if (start.getFullYear() === end.getFullYear()) {
    return `Semana de ${sDay} de ${sMonth} a ${eDay} de ${eMonth}`;
  }
  return `Semana de ${sDay} de ${sMonth} de ${start.getFullYear()} a ${eDay} de ${eMonth} de ${end.getFullYear()}`;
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

function StatMini({
  icon,
  tone,
  value,
  label,
}: {
  icon: FlatIconName;
  tone: CategoryTone;
  value: string | number;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <Card padding={10} style={styles.statMini}>
      <IconTile icon={icon} tone={tone} size={28} iconSize={20} />
      <View style={styles.statMiniCopy}>
        <Text style={[styles.statMiniValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        <Text style={[styles.statMiniLabel, { color: colors.textMuted }]} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      </View>
    </Card>
  );
}

export default function InjectionsScreen() {
  const { colors, isDark } = useTheme(); // assina mudanças de tema — as cores vêm de themed()
  const { width } = useWindowDimensions();
  const isWide = width >= 980;
  const compactWeek = width < 520;

  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: upcoming = [] } = useUpcomingInjections(activeMed?.id, 10);
  const { data: stats } = useInjectionStats(activeMed?.id);
  const { data: inventory = [] } = useInventory(activeMed?.id);
  const administerInjection = useAdministerInjection();
  const generateSchedule = useGenerateInjectionSchedule();

  const [showModal, setShowModal] = useState(false);
  const [viewMode, setViewMode] = useState<'calendar' | 'list' | 'plan'>('calendar');
  const { data: settings } = useSettings();
  const toleranceDays = normalizeToleranceDays(settings?.adherenceToleranceDays);
  const deleteInjection = useDeleteInjection();
  const deleteInjections = useDeleteInjections();
  const [bulkVisible, setBulkVisible] = useState(false);
  const [bulkFilter, setBulkFilter] = useState<'pending' | 'recorded' | 'all'>('pending');
  const [bulkSelected, setBulkSelected] = useState<string[]>([]);
  const [editingInjection, setEditingInjection] = useState<typeof injections[0] | null>(null);
  const [formData, setFormData] = useState(() => {
    const now = Date.now();
    return {
      dose: '',
      site: '',
      notes: '',
      scheduledAt: now,
      administeredAt: now,
      administeredTime: timeValueFor(now, 15),
    };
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
  const [weekOffset, setWeekOffset] = useState(0);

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
    // A data/horário escolhidos permitem registrar uma injeção atrasada na
    // data em que ela realmente aconteceu (inclusive dias anteriores).
    const { timestamp: administeredAt, isFuture } = buildApplicationTimestamp(
      formData.administeredAt,
      formData.administeredTime
    );
    if (isFuture) {
      AppAlert.alert(
        'Data inválida',
        'A data e o horário da aplicação não podem estar no futuro.'
      );
      return;
    }
    // A dose editada precisa ser salva: antes o modal pedia a dose e o valor
    // digitado era descartado, ficando a dose programada no histórico.
    await administerInjection.mutateAsync({
      id: inj.id,
      administeredAt,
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
      customDose: activeMed.holdDose ? undefined : activeMed.customDose,
      customDoseCount: activeMed.holdDose ? undefined : activeMed.customDoseCount,
    });
    setShowScheduleModal(false);
    AppAlert.alert(
      'Tudo certo',
      `${result.created} dose(s) agendada(s).` +
        (result.replaced ? ` ${result.replaced} pendente(s) anterior(es) substituída(s).` : '')
    );
  };

  const resetForm = () => {
    const now = Date.now();
    setFormData({
      dose: '',
      site: '',
      notes: '',
      scheduledAt: now,
      administeredAt: now,
      administeredTime: timeValueFor(now, 15),
    });
    setEditingInjection(null);
  };

  // Calendário de agendadas
  const updateInjection = useUpdateInjection();
  const pendingInjections = useMemo(
    () => injections.filter((i) => i.status === 'pending').sort((a, b) => a.scheduledAt - b.scheduledAt),
    [injections]
  );
  const recordedInjections = useMemo(
    () =>
      injections
        .filter((i) => i.status !== 'pending')
        .sort((a, b) => (b.administeredAt ?? b.scheduledAt) - (a.administeredAt ?? a.scheduledAt)),
    [injections]
  );
  const bulkDoses = useMemo(() => {
    if (bulkFilter === 'pending') return pendingInjections;
    if (bulkFilter === 'recorded') return recordedInjections;
    return [...injections].sort(
      (a, b) => (b.administeredAt ?? b.scheduledAt) - (a.administeredAt ?? a.scheduledAt)
    );
  }, [bulkFilter, pendingInjections, recordedInjections, injections]);
  const bulkAllSelected = bulkDoses.length > 0 && bulkDoses.every((d) => bulkSelected.includes(d.id));
  const openBulkModal = () => {
    setBulkFilter('pending');
    setBulkSelected([]);
    setBulkVisible(true);
  };
  const toggleBulkDose = (id: string) =>
    setBulkSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  const toggleBulkAll = () =>
    setBulkSelected((prev) =>
      bulkAllSelected
        ? prev.filter((id) => !bulkDoses.some((dose) => dose.id === id))
        : [...new Set([...prev, ...bulkDoses.map((dose) => dose.id)])]
    );
  const confirmBulkDelete = () => {
    const count = bulkSelected.length;
    if (count === 0) return;
    AppAlert.alert(
      'Apagar doses em massa',
      `Apagar ${count} dose${count > 1 ? 's' : ''}? Essa ação não pode ser desfeita. Doses já aplicadas selecionadas devolvem 1 unidade ao estoque.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: `Apagar (${count})`,
          style: 'destructive',
          onPress: async () => {
            try {
              const result = await deleteInjections.mutateAsync(bulkSelected);
              setBulkVisible(false);
              setBulkSelected([]);
              AppAlert.alert(
                'Doses apagadas',
                `${result.deleted} dose${result.deleted === 1 ? '' : 's'} removida${result.deleted === 1 ? '' : 's'}.` +
                  (result.stockReturned
                    ? ` ${result.stockReturned} unidade${result.stockReturned === 1 ? '' : 's'} devolvida${
                        result.stockReturned === 1 ? '' : 's'
                      } ao estoque.`
                    : '')
              );
            } catch (error) {
              AppAlert.alert('Erro ao apagar', error instanceof Error ? error.message : 'Tente novamente.');
            }
          },
        },
      ]
    );
  };
  const todayKey = dateKey(Date.now());
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string>(todayKey);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDose, setEditingDose] = useState('');
  const [editingDate, setEditingDate] = useState(() => Date.now());
  const [editingTime, setEditingTime] = useState(() => timeValueFor(Date.now(), 15));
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
    setEditingDate(injection.scheduledAt);
    setEditingTime(timeValueFor(injection.scheduledAt, 15));
  };

  const savePendingEdit = async (injection: typeof pendingInjections[number]) => {
    const value = parseFloat(editingDose.replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) {
      AppAlert.alert('Dose inválida', 'Digite um número, por exemplo 2,5.');
      return;
    }
    const scheduledAt = combineDateAndTime(editingDate, editingTime);
    try {
      await updateInjection.mutateAsync({
        id: injection.id,
        data: { dose: value, scheduledAt },
      });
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
    const now = Date.now();
    setEditingInjection(inj);
    setFormData({
      // Prefixa a dose programada desta aplicação (não a dose-base do tratamento).
      dose: String(Number.isFinite(inj.dose) && inj.dose > 0 ? inj.dose : activeMed?.currentDose ?? ''),
      site: recommendedRotationSite ?? '',
      notes: '',
      scheduledAt: inj.scheduledAt,
      administeredAt: now,
      administeredTime: timeValueFor(now, 15),
    });
    setShowModal(true);
  };

  // ---------------------------------------------------------------------------
  // Dados derivados apenas para apresentação (sem alterar regra de negócio)
  // ---------------------------------------------------------------------------
  const warnings = activeMed?.phase !== 'off' ? inventoryWarnings(inventory) : [];
  const totalDosesInStock = useMemo(
    () =>
      inventory.reduce((sum, item) => {
        if (item.archivedAt != null) return sum;
        const remaining = Number(item.dosesRemaining);
        return sum + (Number.isFinite(remaining) && remaining > 0 ? remaining : 0);
      }, 0),
    [inventory]
  );

  const administeredToday = useMemo(
    () =>
      injections
        .filter((i) => i.status === 'administered' && dateKey(i.administeredAt ?? i.scheduledAt) === todayKey)
        .sort((a, b) => (b.administeredAt ?? b.scheduledAt) - (a.administeredAt ?? a.scheduledAt))[0] ?? null,
    [injections, todayKey]
  );
  const todayPending = pendingInjections.find((i) => dateKey(i.scheduledAt) === todayKey) ?? null;
  const focusPending = todayPending ?? pendingInjections[0] ?? null;
  const followingPending = focusPending
    ? pendingInjections.find((i) => i.id !== focusPending.id && i.scheduledAt > focusPending.scheduledAt) ?? null
    : null;
  const nextAfterFocus = todayPending ? followingPending : administeredToday ? focusPending : followingPending;
  const focusIsOverdue = !!focusPending && focusPending.scheduledAt < Date.now();
  const focusTs = todayPending
    ? todayPending.scheduledAt
    : administeredToday
    ? administeredToday.administeredAt ?? administeredToday.scheduledAt
    : focusPending
    ? focusPending.scheduledAt
    : Date.now();
  const focusEyebrow = todayPending || administeredToday ? 'Dose de hoje' : 'Próxima aplicação';
  const focusDetail = todayPending
    ? `${formatDateOnly(todayPending.scheduledAt)} · ${timeLabel(todayPending.scheduledAt)} · Horário registrado`
    : administeredToday
    ? `${formatDateOnly(administeredToday.administeredAt ?? administeredToday.scheduledAt)} · ${timeLabel(
        administeredToday.administeredAt ?? administeredToday.scheduledAt
      )} · Aplicação registrada`
    : focusPending
    ? `${formatDateOnly(focusPending.scheduledAt)} · ${timeLabel(focusPending.scheduledAt)} · Horário registrado`
    : formatDateOnly(Date.now());

  const handleUndoAdminister = async (inj: typeof injections[0]) => {
    try {
      await updateInjection.mutateAsync({ id: inj.id, data: { status: 'pending', administeredAt: null } });
    } catch (error) {
      AppAlert.alert('Erro ao desfazer', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const lastUsedSite = useMemo(() => {
    const administered = injections
      .filter((i) => i.status === 'administered' && i.site)
      .sort((a, b) => (b.administeredAt ?? b.scheduledAt) - (a.administeredAt ?? a.scheduledAt));
    return administered[0] ?? null;
  }, [injections]);

  const recommendedSiteLabel = siteLabel(recommendedRotationSite) || '—';
  const lastUsedSiteLabel = lastUsedSite ? siteLabel(lastUsedSite.site) : '';
  const lastUsedSiteAt = lastUsedSite ? lastUsedSite.administeredAt ?? lastUsedSite.scheduledAt : null;

  // Semana exibida na faixa superior (segunda a domingo).
  const weekStart = useMemo(() => {
    const base = new Date();
    base.setHours(12, 0, 0, 0);
    const diffToMonday = (base.getDay() + 6) % 7;
    base.setDate(base.getDate() - diffToMonday + weekOffset * 7);
    return base;
  }, [weekOffset]);

  const weekDaysInfo = useMemo(() => {
    const appliedKeys = new Set(
      injections
        .filter((i) => i.status === 'administered')
        .map((i) => dateKey(i.administeredAt ?? i.scheduledAt))
    );
    const pendingKeys = new Set(pendingInjections.map((i) => dateKey(i.scheduledAt)));
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart);
      date.setDate(date.getDate() + index);
      const key = dateKey(date.getTime());
      const applied = appliedKeys.has(key);
      const pending = pendingKeys.has(key);
      const today = key === todayKey;
      const state = applied ? 'applied' : today ? 'today' : pending ? 'pending' : 'empty';
      const stateLabel = applied ? 'Aplicada' : today ? 'Hoje' : pending ? 'Pendente' : 'Sem dose';
      return {
        key,
        dow: WEEKDAYS_SHORT[index] ?? '',
        day: date.getDate(),
        month: date.getMonth(),
        applied,
        pending,
        today,
        state,
        stateLabel,
      };
    });
  }, [weekStart, injections, pendingInjections, todayKey]);

  const weekMonthTitle = capitalize(monthLabel(weekStart.getFullYear(), weekStart.getMonth()));
  const weekSubtitle = weekRangeLabel(weekStart);

  // Plano atual (aba Planejar)
  const planFrequency = activeMed
    ? activeMed.intervalDays
      ? `A cada ${activeMed.intervalDays} dias`
      : activeMed.frequency === 'weekly' && activeMed.injectionDay != null
      ? `Semanal · ${WEEKDAYS_PLURAL[activeMed.injectionDay] ?? ''}`.trim()
      : frequencyLabel(activeMed.frequency)
    : '—';
  const planTime = activeMed?.injectionTime ?? '—';
  const planStart = activeMed ? formatDateOnly(activeMed.startDate) || '—' : '—';
  const planPhase = activeMed ? phaseLabel(activeMed.phase) : '—';
  const planPhaseSince = activeMed
    ? formatDateOnly(activeMed.phaseStartedAt ?? activeMed.startDate) || '—'
    : '—';
  const planNextDoses = pendingInjections.slice(0, 4);
  const showPhaseSteps = activeMed ? activeMed.phase !== 'off' : false;
  const phaseSteps = [
    { id: 'titration', label: 'Titulação' },
    { id: 'maintenance', label: 'Manutenção' },
    { id: 'reduction', label: 'Redução' },
  ] as const;
  const activePhaseIndex = phaseSteps.findIndex((step) => step.id === activeMed?.phase);

  // Superfícies e cores derivadas do tema (claro/escuro).
  const itemSurface = isDark ? colors.cardAlt : colors.surface;
  const panelSurface = isDark ? colors.card : colors.surface;
  const heroCardStyle = { backgroundColor: panelSurface, borderColor: colors.border, borderWidth: 1 };
  const neutralDayBg = isDark ? colors.card : colors.surfaceAlt;
  const segmentedTrack = isDark ? colors.card : colors.surfaceAlt;
  const segmentedActive = isDark ? colors.primarySoft : colors.surface;
  const segmentedActiveText = isDark ? colors.primaryDark : colors.infoDark;
  const primaryActionBg = colors.primaryDark;
  const primaryActionInk = isDark ? colors.background : '#ffffff';
  const successInk = colors.successDark;
  const dangerInk = isDark ? colors.dangerDark : colors.dangerDark;
  const linkInk = isDark ? colors.primaryDark : colors.infoDark;
  const secondaryBtnStyle = { backgroundColor: isDark ? colors.cardAlt : colors.surface, borderColor: colors.border };
  const secondaryBtnText = { color: colors.textBody };
  const dayCellText = isDark ? colors.background : '#ffffff';
  const todayCircleText = isDark ? colors.background : '#ffffff';
  const weekStateText = (state: string) =>
    state === 'applied'
      ? colors.successDark
      : state === 'today' || state === 'pending'
      ? linkInk
      : colors.textMuted;

  if (!activeMed) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: colors.background }]}>
        <IconTile icon="syringe" tone="dose" size={56} iconSize={38} />
        <Text style={[styles.emptyTitle, { color: colors.text }]}>Nenhum medicamento ativo</Text>
        <Text style={[styles.emptyPageDesc, { color: colors.textMuted }]}>Configure seu medicamento em Ajustes</Text>
        <Button variant="primary" onPress={() => router.push('/settings')}>
          Ir para Ajustes
        </Button>
      </View>
    );
  }

  const renderPendingActions = (
    inj: typeof pendingInjections[number],
    time: string,
    options: { onDelete?: () => void } = {}
  ) => {
    const handleDelete = options.onDelete ?? (() => deleteInjection.mutate(inj.id));
    return (
      <View style={styles.rowActions}>
        <TouchableOpacity
          style={[
            styles.primaryIconBtn,
            { backgroundColor: primaryActionBg, borderColor: primaryActionBg },
          ]}
          hitSlop={2}
          accessibilityRole="button"
          accessibilityLabel={`Registrar aplicação ${time}`}
          onPress={() => openAdministerModal(inj)}
        >
          <Ionicons name="checkmark" size={20} color={primaryActionInk} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.rowIconBtn, { backgroundColor: 'transparent', borderColor: colors.border }]}
          hitSlop={4}
          onPress={() => startEditing(inj)}
          accessibilityRole="button"
          accessibilityLabel="Editar dose e data"
        >
          <Ionicons name="create-outline" size={18} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.rowIconBtn, { backgroundColor: 'transparent', borderColor: colors.border }]}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Excluir agendamento"
          onPress={() =>
            AppAlert.alert('Excluir', 'Remover esta aplicação agendada?', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Excluir', style: 'destructive', onPress: handleDelete },
            ])
          }
        >
          <Ionicons name="trash-outline" size={18} color={dangerInk} />
        </TouchableOpacity>
      </View>
    );
  };

  // Edição de uma aplicação pendente: dose, data e horário programados.
  const renderPendingEditor = (inj: typeof pendingInjections[number]) => (
    <View style={[styles.editPanel, { backgroundColor: itemSurface, borderColor: colors.border }]}>
      <View style={styles.editPanelRow}>
        <Input
          label="Dose"
          value={editingDose}
          onChangeText={setEditingDose}
          keyboardType="decimal-pad"
          style={styles.editDoseField}
          accessibilityLabel="Dose"
        />
        <DateField
          label="Data"
          value={editingDate}
          onChange={setEditingDate}
          style={styles.editField}
        />
        <TimeField
          label="Horário"
          value={editingTime}
          onChange={setEditingTime}
          step={15}
          style={styles.editField}
        />
      </View>
      <View style={styles.editPanelFooter}>
        <Button
          variant="primary"
          size="small"
          onPress={() => savePendingEdit(inj)}
          loading={updateInjection.isPending}
        >
          Salvar alterações
        </Button>
        <Button variant="outline" size="small" onPress={() => setEditingId(null)}>
          Cancelar
        </Button>
      </View>
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingHorizontal: isWide ? 24 : 16 }]}
      >
        <View style={styles.inner}>
          {/* Cabeçalho */}
          <Reveal delay={0}>
            <View style={styles.pageHead}>
              <View style={styles.headerText}>
                <Text style={[styles.pageTitle, { color: colors.text }]}>Injeções</Text>
                <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
                  {activeMed.name} · {formatDose(activeMed.currentDose, activeMed.doseUnit)}
                </Text>
              </View>
              <View style={[styles.headActions, !isWide && styles.headActionsFull]}>
                <Button
                  variant="secondary"
                  onPress={() => router.push('/dose-planner')}
                  leftIcon={<Ionicons name="options-outline" size={17} color={colors.textBody} />}
                  style={[secondaryBtnStyle, !isWide && styles.headBtnFlex]}
                  textStyle={secondaryBtnText}
                  accessibilityLabel="Abrir planejador de doses"
                >
                  Planejar
                </Button>
                <Button
                  variant="primary"
                  onPress={openScheduleModal}
                  leftIcon={<Ionicons name="add" size={18} color="#ffffff" />}
                  style={!isWide ? styles.headBtnFlex : undefined}
                  accessibilityLabel="Agendar dose"
                >
                  Agendar dose
                </Button>
              </View>
            </View>
          </Reveal>

          <View style={styles.medicalNoteRow}>
            <Image source={ICONS.info} style={styles.medicalNoteIcon} resizeMode="contain" accessible={false} />
            <Text style={[styles.medicalNote, { color: colors.textMuted }]}>
              Registro pessoal. Não substitui orientação médica.
            </Text>
          </View>

          {/* Resumo rápido */}
          <Reveal delay={35}>
            <View style={styles.summaryRow}>
              <StatMini icon="calendar" tone="dose" value={upcoming.length} label="Próximas" />
              <StatMini icon="syringe" tone="stock" value={stats?.administered ?? 0} label="Realizadas" />
              <StatMini
                icon="progress"
                tone="goal"
                value={stats ? `${stats.adherence}%` : '—'}
                label="Aderência"
              />
            </View>
          </Reveal>

          {/* Faixa da semana */}
          <Reveal delay={60}>
            <View style={[styles.weekPanel, heroCardStyle]}>
              <View style={styles.weekHead}>
                <TouchableOpacity
                  style={[styles.weekNavBtn, { backgroundColor: itemSurface, borderColor: colors.border }]}
                  onPress={() => setWeekOffset((value) => value - 1)}
                  accessibilityRole="button"
                  accessibilityLabel="Semana anterior"
                >
                  <Ionicons name="chevron-back" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
                <View style={styles.weekTitle}>
                  <Text style={[styles.weekTitleText, { color: colors.text }]} numberOfLines={1}>
                    {weekMonthTitle}
                  </Text>
                  <Text style={[styles.weekSubtitle, { color: colors.textMuted }]} numberOfLines={2}>
                    {weekSubtitle}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.weekNavBtn, { backgroundColor: itemSurface, borderColor: colors.border }]}
                  onPress={() => setWeekOffset((value) => value + 1)}
                  accessibilityRole="button"
                  accessibilityLabel="Próxima semana"
                >
                  <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
                <View style={styles.weekLegend} accessibilityLabel="Legenda de status da semana">
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: category.stock }]} />
                    <Text style={[styles.legendText, { color: colors.textMuted }]}>Aplicada</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: category.dose }]} />
                    <Text style={[styles.legendText, { color: colors.textMuted }]}>Hoje</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: category.dose, opacity: 0.45 }]} />
                    <Text style={[styles.legendText, { color: colors.textMuted }]}>Pendente</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDotEmpty, { borderColor: colors.borderStrong }]} />
                    <Text style={[styles.legendText, { color: colors.textMuted }]}>Sem dose</Text>
                  </View>
                </View>
                {weekOffset !== 0 && (
                  <TouchableOpacity
                    onPress={() => setWeekOffset(0)}
                    style={[styles.todayChip, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}
                    accessibilityRole="button"
                    accessibilityLabel="Voltar para a semana atual"
                  >
                    <Text style={[styles.todayChipText, { color: segmentedActiveText }]}>Hoje</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.weekDays} accessibilityLabel={weekSubtitle}>
                {weekDaysInfo.map((day) => {
                  const isApplied = day.applied;
                  const isToday = day.today;
                  const cellBg = isToday ? colors.primarySoft : neutralDayBg;
                  const cellBorder = isToday ? colors.primaryBorder : 'transparent';
                  const circleBg = isApplied
                    ? isToday
                      ? colors.successDark
                      : categoryTintFor('stock', isDark)
                    : isToday
                    ? colors.primaryDark
                    : 'transparent';
                  const circleText = isApplied
                    ? isToday
                      ? isDark
                        ? colors.background
                        : '#ffffff'
                      : colors.successDark
                    : isToday
                    ? todayCircleText
                    : colors.text;
                  return (
                    <View
                      key={day.key}
                      style={[styles.weekDay, { backgroundColor: cellBg, borderColor: cellBorder }]}
                      accessible
                      accessibilityLabel={`${day.dow}, ${day.day} de ${MONTHS_LONG[day.month]}: ${day.stateLabel}`}
                    >
                      <Text
                        style={[
                          styles.weekDow,
                          { color: isToday ? linkInk : colors.textMuted },
                        ]}
                      >
                        {day.dow}
                      </Text>
                      <View style={[styles.weekNumCircle, { backgroundColor: circleBg }]}>
                        <Text style={[styles.weekNum, { color: circleText }]}>{day.day}</Text>
                      </View>
                      <View style={styles.weekState}>
                        {isApplied ? (
                          <Ionicons name="checkmark" size={12} color={colors.successDark} />
                        ) : !isToday ? (
                          <View
                            style={[
                              styles.weekStateDot,
                              day.pending
                                ? { backgroundColor: category.dose }
                                : { borderWidth: 1.5, borderColor: colors.borderStrong },
                            ]}
                          />
                        ) : null}
                        {(!compactWeek || day.state !== 'empty') && (
                          <Text
                            style={[styles.weekStateText, { color: weekStateText(day.state) }]}
                            numberOfLines={1}
                          >
                            {day.stateLabel}
                          </Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          </Reveal>

          {/* Grade principal */}
          <View style={[styles.mainGrid, isWide && styles.mainGridRow]}>
            <View style={[styles.colMain, isWide && styles.colMainWide]}>
              {/* Dose de hoje */}
              <View style={[styles.doseCard, heroCardStyle]}>
                <View style={styles.doseCopy}>
                  <View style={styles.eyebrowRow}>
                    <FlatIcon name="syringe" size={15} />
                    <Text style={[styles.eyebrow, { color: linkInk }]}>{focusEyebrow}</Text>
                    {focusIsOverdue && !todayPending && (
                      <Badge variant="danger" size="small">
                        Atrasada
                      </Badge>
                    )}
                  </View>
                  <Text style={[styles.doseTitle, { color: colors.text }]}>{longDate(focusTs)}</Text>
                  <Text style={[styles.doseDetail, { color: colors.textMuted }]}>{focusDetail}</Text>
                  <Text style={[styles.doseHelp, { color: colors.textMuted }]}>
                    Lembrete da sua agenda pessoal. O registro da aplicação é feito por você.
                  </Text>

                  {todayPending && (
                    <View style={[styles.doseActions, !isWide && styles.doseActionsWrap]}>
                      <Button
                        variant="primary"
                        onPress={() => openAdministerModal(todayPending)}
                        leftIcon={<Ionicons name="checkmark" size={18} color="#ffffff" />}
                        style={!isWide ? styles.doseActionBtn : undefined}
                      >
                        Registrar aplicação
                      </Button>
                      <Button
                        variant="secondary"
                        onPress={() => {
                          startEditing(todayPending);
                          setSelectedDay(dateKey(todayPending.scheduledAt));
                          if (viewMode === 'plan') setViewMode('calendar');
                        }}
                        style={[secondaryBtnStyle, !isWide && styles.doseActionBtn]}
                        textStyle={secondaryBtnText}
                      >
                        Editar
                      </Button>
                    </View>
                  )}

                  {!todayPending && administeredToday && (
                    <View
                      style={[
                        styles.successBox,
                        { backgroundColor: colors.successSoft, borderColor: colors.border },
                      ]}
                      accessibilityRole="alert"
                    >
                      <View style={[styles.successIcon, { backgroundColor: colors.successDark }]}>
                        <Ionicons
                          name="checkmark"
                          size={16}
                          color={isDark ? colors.background : '#ffffff'}
                        />
                      </View>
                      <View style={styles.successCopy}>
                        <Text style={[styles.successTitle, { color: successInk }]}>Registrada com sucesso!</Text>
                        <Text style={[styles.successText, { color: colors.textBody }]}>
                          aplicação de hoje registrada às{' '}
                          {timeLabel(administeredToday.administeredAt ?? administeredToday.scheduledAt)}
                          {administeredToday.dose ? ` · ${formatDose(administeredToday.dose, administeredToday.doseUnit)}` : ''}.
                        </Text>
                      </View>
                      <Button
                        variant="ghost"
                        size="small"
                        onPress={() => handleUndoAdminister(administeredToday)}
                        loading={updateInjection.isPending}
                        leftIcon={<Ionicons name="arrow-undo-outline" size={16} color={linkInk} />}
                        textStyle={{ color: linkInk }}
                        accessibilityLabel="Desfazer registro da aplicação de hoje"
                      >
                        Desfazer
                      </Button>
                    </View>
                  )}

                  {!todayPending && !administeredToday && focusPending && (
                    <View style={[styles.doseActions, !isWide && styles.doseActionsWrap]}>
                      <Button
                        variant="primary"
                        onPress={() => openAdministerModal(focusPending)}
                        leftIcon={<Ionicons name="checkmark" size={18} color="#ffffff" />}
                        style={!isWide ? styles.doseActionBtn : undefined}
                      >
                        Registrar aplicação
                      </Button>
                      <Button
                        variant="secondary"
                        onPress={() => {
                          startEditing(focusPending);
                          setSelectedDay(dateKey(focusPending.scheduledAt));
                          setCursor({
                            year: new Date(focusPending.scheduledAt).getFullYear(),
                            month: new Date(focusPending.scheduledAt).getMonth(),
                          });
                          setViewMode('calendar');
                        }}
                        style={[secondaryBtnStyle, !isWide && styles.doseActionBtn]}
                        textStyle={secondaryBtnText}
                      >
                        Editar
                      </Button>
                    </View>
                  )}

                  {!todayPending && !administeredToday && !focusPending && (
                    <View style={styles.doseActions}>
                      <Button
                        variant="outline"
                        onPress={openScheduleModal}
                        leftIcon={<Ionicons name="calendar-outline" size={17} color={colors.primary} />}
                      >
                        Agendar dose
                      </Button>
                    </View>
                  )}

                  {nextAfterFocus && (
                    <View style={[styles.nextLine, { borderTopColor: colors.border }]}>
                      <View style={styles.nextLineLabel}>
                        <Ionicons name="time-outline" size={15} color={colors.primary} />
                        <Text style={[styles.nextLineLabelText, { color: colors.textMuted }]}>Próxima dose</Text>
                      </View>
                      <Text style={[styles.nextLineDate, { color: colors.text }]}>
                        {formatDateOnly(nextAfterFocus.scheduledAt)} · {timeLabel(nextAfterFocus.scheduledAt)}
                      </Text>
                      <Badge
                        variant={nextAfterFocus.scheduledAt < Date.now() ? 'danger' : 'info'}
                        size="small"
                      >
                        {nextAfterFocus.scheduledAt < Date.now() ? 'Atrasada' : 'Pendente'}
                      </Badge>
                    </View>
                  )}
                </View>
                <View
                  style={[
                    styles.doseArt,
                    {
                      backgroundColor: categoryTintFor('dose', isDark),
                      borderColor: colors.primaryBorder,
                    },
                    !isWide && styles.doseArtCompact,
                  ]}
                >
                  <FlatIcon name="syringe" size={isWide ? 54 : 36} />
                </View>
              </View>

              {/* Abas Lista / Calendário / Planejar */}
              <View style={[styles.tabsBar, !isWide && styles.tabsBarStack]}>
                <View
                  style={[styles.segmented, { backgroundColor: segmentedTrack, borderColor: colors.border }]}
                  accessibilityRole="tablist"
                  accessibilityLabel="Visualização das doses"
                >
                  {TABS.map(([mode, label, icon]) => {
                    const active = viewMode === mode;
                    return (
                      <TouchableOpacity
                        key={mode}
                        style={[
                          styles.segBtn,
                          active && { backgroundColor: segmentedActive, borderColor: colors.border },
                        ]}
                        onPress={() => setViewMode(mode)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`Ver ${label.toLowerCase()}`}
                      >
                        <Ionicons
                          name={icon as any}
                          size={15}
                          color={active ? segmentedActiveText : colors.textMuted}
                        />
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
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={[styles.tabsHint, { color: colors.textMuted }]}>
                    {pendingInjections.length === 0
                      ? 'Sem doses pendentes'
                      : `${pendingInjections.length} pendente${pendingInjections.length > 1 ? 's' : ''}`}
                  </Text>
                  {injections.length > 0 ? (
                    <TouchableOpacity
                      style={styles.linkBtn}
                      onPress={openBulkModal}
                      accessibilityRole="button"
                      accessibilityLabel="Apagar doses em massa"
                    >
                      <Ionicons name="trash-outline" size={13} color={dangerInk} />
                      <Text style={[styles.linkBtnText, { color: dangerInk }]}>Apagar em massa</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              {/* Painel: Planejar */}
              {viewMode === 'plan' ? (
                <Card padding={16} style={{ gap: 12 }}>
                  <View style={styles.panelTitleRow}>
                    <Text style={[styles.panelTitle, { color: colors.text }]}>Plano atual</Text>
                    <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>Resumo do planejamento</Text>
                  </View>
                  <View style={styles.planGrid}>
                    <View style={[styles.planItem, { backgroundColor: itemSurface, borderColor: colors.border }]}>
                      <Text style={[styles.planLabel, { color: colors.textMuted }]}>Frequência</Text>
                      <Text style={[styles.planValue, { color: colors.text }]}>{planFrequency}</Text>
                    </View>
                    <View style={[styles.planItem, { backgroundColor: itemSurface, borderColor: colors.border }]}>
                      <Text style={[styles.planLabel, { color: colors.textMuted }]}>Horário</Text>
                      <Text style={[styles.planValue, { color: colors.text }]}>{planTime}</Text>
                    </View>
                    <View style={[styles.planItem, { backgroundColor: itemSurface, borderColor: colors.border }]}>
                      <Text style={[styles.planLabel, { color: colors.textMuted }]}>Início</Text>
                      <Text style={[styles.planValue, { color: colors.text }]}>{planStart}</Text>
                    </View>
                    <View style={[styles.planItem, { backgroundColor: itemSurface, borderColor: colors.border }]}>
                      <Text style={[styles.planLabel, { color: colors.textMuted }]}>Fase atual</Text>
                      <Text style={[styles.planValue, { color: colors.text }]}>{planPhase}</Text>
                    </View>
                  </View>

                  <View style={[styles.planNext, { backgroundColor: itemSurface, borderColor: colors.border }]}>
                    <Text style={[styles.planNextLabel, { color: colors.textMuted }]}>PRÓXIMAS DOSES GERADAS</Text>
                    {planNextDoses.length === 0 ? (
                      <Text style={[styles.planNextEmpty, { color: colors.textBody }]}>
                        Nenhuma dose pendente na agenda. Use “Agendar dose” para criar seus lembretes.
                      </Text>
                    ) : (
                      <View style={styles.planChips}>
                        {planNextDoses.map((inj) => (
                          <View
                            key={inj.id}
                            style={[
                              styles.planChip,
                              { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
                            ]}
                          >
                            <View style={[styles.planChipDot, { backgroundColor: category.dose }]} />
                            <Text style={[styles.planChipText, { color: segmentedActiveText }]}>
                              {formatDateOnly(inj.scheduledAt)} · {timeLabel(inj.scheduledAt)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>

                  <View style={styles.planActions}>
                    <Button
                      variant="secondary"
                      onPress={() => router.push('/dose-planner')}
                      leftIcon={<Ionicons name="calendar-outline" size={17} color={colors.textBody} />}
                      style={secondaryBtnStyle}
                      textStyle={secondaryBtnText}
                    >
                      Abrir planejador de doses
                    </Button>
                    <Button
                      variant="secondary"
                      onPress={openScheduleModal}
                      leftIcon={<Ionicons name="add" size={17} color={colors.textBody} />}
                      style={secondaryBtnStyle}
                      textStyle={secondaryBtnText}
                    >
                      Agendar dose
                    </Button>
                  </View>
                  <Text style={[styles.panelNote, { color: colors.textMuted }]}>
                    O planejador organiza apenas os seus lembretes pessoais. Ele não sugere dose, frequência ou mudança
                    de tratamento.
                  </Text>
                </Card>
              ) : pendingInjections.length === 0 ? (
                <Card padding={22} style={[styles.emptyCard, { borderWidth: 1, borderColor: colors.border }]}>
                  <IconTile icon="calendar" tone="calendar" size={48} iconSize={32} />
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>Nenhuma aplicação agendada</Text>
                  <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
                    {'Use "Agendar dose" ou a aba Planejar.'}
                  </Text>
                  <Button variant="outline" size="small" onPress={openScheduleModal}>
                    Criar agendamento
                  </Button>
                </Card>
              ) : viewMode === 'calendar' ? (
                <>
                  <Card padding={14} style={{ gap: 4 }}>
                    <View style={styles.calendarHeader}>
                      <TouchableOpacity
                        onPress={() => changeMonth(-1)}
                        style={[styles.calendarArrow, { backgroundColor: itemSurface, borderColor: colors.border }]}
                        accessibilityRole="button"
                        accessibilityLabel="Mês anterior"
                      >
                        <Ionicons name="chevron-back" size={18} color={colors.textSecondary} />
                      </TouchableOpacity>
                      <View style={styles.calendarTitleWrap}>
                        <Text style={[styles.calendarTitle, { color: colors.text }]}>
                          {capitalize(monthLabel(cursor.year, cursor.month))}
                        </Text>
                        <Text style={[styles.calendarSub, { color: colors.textMuted }]}>
                          {monthCount === 0 ? 'Sem doses' : `${monthCount} dose${monthCount > 1 ? 's' : ''} no mês`}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => changeMonth(1)}
                        style={[styles.calendarArrow, { backgroundColor: itemSurface, borderColor: colors.border }]}
                        accessibilityRole="button"
                        accessibilityLabel="Próximo mês"
                      >
                        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.weekRow}>
                      {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((day, index) => (
                        <Text key={`${day}-${index}`} style={[styles.weekday, { color: colors.textMuted }]}>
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
                                hasDoses && { backgroundColor: colors.primarySoft },
                                isToday && !isSelected && { borderColor: colors.primary },
                                isSelected && { backgroundColor: primaryActionBg, borderColor: primaryActionBg },
                              ]}
                              onPress={() => setSelectedDay(key)}
                              hitSlop={4}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isSelected }}
                              accessibilityLabel={`${key}${hasDoses ? ', com aplicação agendada' : ''}${
                                isToday ? ', hoje' : ''
                              }`}
                            >
                              <Text
                                style={[
                                  styles.dayText,
                                  { color: colors.textSecondary },
                                  hasDoses && !isSelected && { color: linkInk, fontWeight: '800' },
                                  isSelected && { color: dayCellText, fontWeight: '800' },
                                ]}
                              >
                                {Number(key.slice(8))}
                              </Text>
                              {hasDoses && (
                                <View
                                  style={[
                                    styles.dayDot,
                                    { backgroundColor: isSelected ? dayCellText : category.dose },
                                  ]}
                                />
                              )}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ))}
                    <Text style={[styles.panelNote, { color: colors.textMuted }]}>
                      Toque em um dia para ver, registrar ou editar as doses agendadas.
                    </Text>
                  </Card>

                  <Card padding={14} style={{ gap: 10, ...heroCardStyle }}>
                    <View style={styles.cardHeader}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.dayCardTitle, { color: colors.text }]}>{dayTitle(selectedDay)}</Text>
                        <Text style={[styles.dayCardHint, { color: colors.textMuted }]}>
                          {dayInjections.length === 0
                            ? 'Nenhuma aplicação neste dia'
                            : `${dayInjections.length} aplicação${dayInjections.length > 1 ? 'ões' : ''}`}
                        </Text>
                      </View>
                    </View>

                    {dayInjections.length === 0 ? (
                      <Text style={[styles.previewEmpty, { color: colors.textMuted }]}>
                        Escolha outro dia no calendário.
                      </Text>
                    ) : (
                      <View style={styles.dayList}>
                        {dayInjections.map((inj) => {
                          const time = timeLabel(inj.scheduledAt);
                          const isOverdue = inj.scheduledAt < Date.now();
                          if (editingId === inj.id) {
                            return <View key={inj.id}>{renderPendingEditor(inj)}</View>;
                          }
                          return (
                            <View key={inj.id} style={styles.dayItem}>
                              <View style={[styles.dayTimeBox, { backgroundColor: itemSurface, borderColor: colors.border }]}>
                                <Text style={[styles.dayTime, { color: colors.textBody }]}>{time}</Text>
                              </View>
                              <View style={styles.dayItemInfo}>
                                <Text style={[styles.dayDose, { color: colors.text }]}>
                                  {formatDose(inj.dose, inj.doseUnit)}
                                </Text>
                                {isOverdue ? (
                                  <Badge variant="danger" size="small">
                                    Atrasada
                                  </Badge>
                                ) : (
                                  <Badge variant="info" size="small">
                                    Pendente
                                  </Badge>
                                )}
                              </View>
                              {renderPendingActions(inj, time)}
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </Card>
                </>
              ) : (
                <Card padding={10} style={{ gap: 6 }}>
                  {pendingInjections.map((inj) => {
                    const at = new Date(inj.scheduledAt);
                    const isOverdue = inj.scheduledAt < Date.now();
                    const time = timeLabel(inj.scheduledAt);
                    if (editingId === inj.id) {
                      return <View key={inj.id}>{renderPendingEditor(inj)}</View>;
                    }
                    return (
                      <View
                        key={inj.id}
                        style={[styles.listRow, { backgroundColor: itemSurface, borderColor: colors.border }]}
                      >
                        <View style={[styles.listDateBox, { backgroundColor: neutralDayBg }]}>
                          <Text style={[styles.listDay, { color: colors.text }]}>{at.getDate()}</Text>
                          <Text style={[styles.listMonth, { color: colors.textMuted }]}>
                            {at.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}
                          </Text>
                        </View>
                        <View style={styles.listInfo}>
                          <Text style={[styles.listDoseText, { color: colors.text }]} numberOfLines={1}>
                            {formatDose(inj.dose, inj.doseUnit)}
                          </Text>
                          <Text
                            style={[
                              styles.listMetaText,
                              { color: isOverdue ? dangerInk : colors.textMuted },
                            ]}
                            numberOfLines={1}
                          >
                            {time} · {isOverdue ? 'Atrasada' : 'Pendente'}
                          </Text>
                        </View>
                        {renderPendingActions(inj, time)}
                      </View>
                    );
                  })}
                </Card>
              )}
            </View>

            {/* Coluna lateral */}
            <View style={[styles.colSide, isWide && styles.colSideWide]}>
              {/* Próximo local (rotação) */}
              <View style={[styles.sideCard, heroCardStyle]}>
                <View style={styles.sideCardTitleRow}>
                  <Text style={[styles.sideCardTitle, { color: colors.text }]}>Próximo local (rotação)</Text>
                  <IconTile icon="location" tone="goal" size={30} iconSize={21} />
                </View>
                <Text style={[styles.siteName, { color: colors.text }]}>{recommendedSiteLabel}</Text>
                <Text style={[styles.siteDesc, { color: colors.textMuted }]}>
                  Sugestão baseada no histórico de locais registrados.
                  {lastUsedSiteLabel && lastUsedSiteAt
                    ? ` Último local: ${lastUsedSiteLabel} · ${formatDateOnly(lastUsedSiteAt)}.`
                    : ' Nenhum local registrado ainda.'}
                </Text>
                <View style={[styles.siteActions, { borderTopColor: colors.border }]}>
                  <Text style={[styles.miniNote, { color: colors.textMuted }]}>
                    O mapa só registra a escolha; não recomenda nem substitui orientação profissional.
                  </Text>
                  <TouchableOpacity
                    style={styles.linkBtn}
                    onPress={() => router.push('/injection-sites')}
                    accessibilityRole="button"
                    accessibilityLabel="Abrir locais de rotação"
                  >
                    <Text style={[styles.linkBtnText, { color: linkInk }]}>Locais de rotação</Text>
                    <Ionicons name="chevron-forward" size={14} color={linkInk} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Atalhos */}
              <Card padding={16} style={{ gap: 10 }}>
                <View style={styles.panelTitleRow}>
                  <Text style={[styles.panelTitle, { color: colors.text }]}>Atalhos</Text>
                  <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>Ações rápidas</Text>
                </View>
                <View style={{ gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.quickLink, { backgroundColor: itemSurface, borderColor: colors.border }]}
                    onPress={openScheduleModal}
                    accessibilityRole="button"
                    accessibilityLabel="Agendar dose"
                  >
                    <IconTile icon="calendar" tone="dose" size={32} iconSize={22} />
                    <View style={styles.quickCopy}>
                      <Text style={[styles.quickTitle, { color: colors.text }]}>Agendar dose</Text>
                      <Text style={[styles.quickSub, { color: colors.textMuted }]}>Escolher data e horário</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.quickLink, { backgroundColor: itemSurface, borderColor: colors.border }]}
                    onPress={() => router.push('/dose-planner')}
                    accessibilityRole="button"
                    accessibilityLabel="Planejar tratamento"
                  >
                    <IconTile icon="planner" tone="mood" size={32} iconSize={22} />
                    <View style={styles.quickCopy}>
                      <Text style={[styles.quickTitle, { color: colors.text }]}>Planejar tratamento</Text>
                      <Text style={[styles.quickSub, { color: colors.textMuted }]}>Frequência, dias e fases</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.quickLink, { backgroundColor: itemSurface, borderColor: colors.border }]}
                    onPress={() => router.push('/inventory')}
                    accessibilityRole="button"
                    accessibilityLabel="Abrir estoque"
                  >
                    <IconTile icon="stock" tone="stock" size={32} iconSize={22} />
                    <View style={styles.quickCopy}>
                      <Text style={[styles.quickTitle, { color: colors.text }]}>Abrir estoque</Text>
                      <Text style={[styles.quickSub, { color: colors.textMuted }]}>
                        {totalDosesInStock > 0
                          ? `${totalDosesInStock} dose${totalDosesInStock > 1 ? 's' : ''} disponível${
                              totalDosesInStock > 1 ? 'eis' : ''
                            } nos lotes ativos`
                          : 'Acompanhe lotes e validades'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.quickLink, { backgroundColor: itemSurface, borderColor: colors.border }]}
                    onPress={openBulkModal}
                    accessibilityRole="button"
                    accessibilityLabel="Apagar doses em massa"
                  >
                    <IconTile icon="trash" tone="alert" size={32} iconSize={22} />
                    <View style={styles.quickCopy}>
                      <Text style={[styles.quickTitle, { color: colors.text }]}>Apagar doses em massa</Text>
                      <Text style={[styles.quickSub, { color: colors.textMuted }]}>Selecionar várias e remover</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </TouchableOpacity>
                </View>
              </Card>

              {/* Tratamento e estoque */}
              <Card padding={16} style={{ gap: 10 }}>
                <View style={styles.panelTitleRow}>
                  <Text style={[styles.panelTitle, { color: colors.text }]}>Tratamento e estoque</Text>
                  <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>Fase atual</Text>
                </View>
                <View style={[styles.treatPhase, { backgroundColor: itemSurface, borderColor: colors.border }]}>
                  <IconTile icon="pills" tone="mood" size={34} iconSize={23} />
                  <View style={styles.treatCopy}>
                    <Text style={[styles.treatName, { color: colors.text }]} numberOfLines={1}>
                      {planPhase}
                    </Text>
                    <Text style={[styles.treatMeta, { color: colors.textMuted }]} numberOfLines={1}>
                      {activeMed.phase === 'off' ? 'Sem agendamento de doses' : `Desde ${planPhaseSince}`}
                    </Text>
                  </View>
                  <Badge variant={activeMed.phase === 'off' ? 'default' : 'success'} size="small">
                    {activeMed.phase === 'off' ? 'Encerrado' : 'Em andamento'}
                  </Badge>
                </View>

                {showPhaseSteps && (
                  <View style={styles.phaseSteps} accessibilityLabel="Fases do tratamento">
                    {phaseSteps.map((step, index) => {
                      const current = step.id === activeMed.phase;
                      const isActive = index === activePhaseIndex;
                      return (
                        <View key={step.id} style={styles.phaseStep}>
                          {index > 0 && <View style={[styles.phaseStepLine, { backgroundColor: colors.border }]} />}
                          <View
                            style={[
                              styles.phaseStepDot,
                              {
                                borderColor: isActive ? colors.successDark : colors.borderStrong,
                                backgroundColor: isActive ? colors.successDark : 'transparent',
                              },
                            ]}
                          />
                          <Text
                            style={[
                              styles.phaseStepText,
                              { color: isActive || current ? linkInk : colors.textMuted },
                              (isActive || current) && { fontWeight: '800' },
                            ]}
                          >
                            {step.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {activeMed.phase !== 'off' && warnings.length > 0 ? (
                  <View style={{ gap: 8 }}>
                    {warnings.map((warning, index) => (
                      <View
                        key={`${warning.itemId}-${warning.kind}-${index}`}
                        style={[
                          styles.stockNote,
                          { backgroundColor: colors.warningSoft, borderColor: colors.border },
                        ]}
                      >
                        <IconTile icon="stock" tone="effect" size={30} iconSize={21} />
                        <Text style={[styles.stockNoteText, { color: colors.textBody }]}>
                          <Text style={{ fontWeight: '800', color: colors.text }}>Estoque: </Text>
                          {warning.message}
                        </Text>
                        <TouchableOpacity
                          onPress={() => router.push('/inventory')}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Abrir estoque"
                        >
                          <Text style={[styles.stockLink, { color: toneInk('effect', isDark, colors) }]}>Abrir</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View
                    style={[
                      styles.stockNote,
                      { backgroundColor: itemSurface, borderColor: colors.border },
                    ]}
                  >
                    <IconTile icon="stock" tone="stock" size={30} iconSize={21} />
                    <Text style={[styles.stockNoteText, { color: colors.textBody }]}>
                      {activeMed.phase === 'off'
                        ? 'Avisos de estoque ficam pausados no pós-tratamento.'
                        : totalDosesInStock > 0
                        ? `${totalDosesInStock} dose${totalDosesInStock > 1 ? 's' : ''} disponível${
                            totalDosesInStock > 1 ? 'eis' : ''
                          } nos lotes ativos. Confira as validades.`
                        : 'Nenhum item cadastrado no estoque.'}
                    </Text>
                    <TouchableOpacity
                      onPress={() => router.push('/inventory')}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Abrir estoque"
                    >
                      <Text style={[styles.stockLink, { color: linkInk }]}>Abrir</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <Text style={[styles.panelNote, { color: colors.textMuted }]}>
                  As fases são anotações suas para organizar o tratamento; não são orientação clínica nem definem dose.
                </Text>
              </Card>
            </View>
          </View>

          {/* Histórico */}
          <Reveal delay={80}>
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <IconTile icon="trophy" tone="dose" size={30} iconSize={21} />
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>Histórico</Text>
                  <View style={[styles.countPill, { backgroundColor: colors.cardAlt }]}>
                    <Text style={[styles.countPillText, { color: colors.textBody }]}>{pastInjections.length}</Text>
                  </View>
                </View>
                {pastInjections.length > 0 ? (
                  <Text style={[styles.sectionHint, { color: colors.textMuted }]}>Mais recentes primeiro</Text>
                ) : null}
              </View>
              {pastInjections.length === 0 ? (
                <Card padding={22} style={[styles.emptyCard, { borderWidth: 1, borderColor: colors.border }]}>
                  <IconTile icon="trophy" tone="dose" size={44} iconSize={30} />
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>Nenhuma aplicação realizada ainda</Text>
                </Card>
              ) : (
                <>
                  {groupedPastHistory.map((group) => (
                    <View key={group.key} style={styles.historyGroup}>
                      <HistoryMonthHeader label={group.label} count={group.items.length} tone="dose" />
                      <Card padding={10} style={{ gap: 6 }}>
                        {group.items.map((item) => {
                          const at = item.administeredAt || item.scheduledAt;
                          const late = item.status === 'administered' && isAppliedLate(item, toleranceDays);
                          const statusTone: CategoryTone | 'neutral' =
                            item.status === 'administered'
                              ? 'stock'
                              : item.status === 'missed'
                              ? 'alert'
                              : item.status === 'pending'
                              ? 'dose'
                              : 'neutral';
                          const statusIcon =
                            item.status === 'administered'
                              ? 'checkmark'
                              : item.status === 'missed'
                              ? 'close'
                              : item.status === 'pending'
                              ? 'time-outline'
                              : 'play-skip-forward';
                          const statusInk =
                            statusTone === 'neutral' ? colors.textBody : toneInk(statusTone, isDark, colors);
                          const statusBg =
                            statusTone === 'neutral'
                              ? isDark
                                ? colors.cardPressed
                                : colors.surfaceAlt
                              : categoryTintFor(statusTone, isDark);
                          return (
                            <TouchableOpacity
                              key={item.id}
                              activeOpacity={0.75}
                              onPress={() => router.push(`/injection/${item.id}` as never)}
                              accessibilityRole="button"
                              accessibilityLabel={`Abrir aplicação de ${formatDateOnly(at)} para editar data e detalhes`}
                              style={[styles.doseRow, { backgroundColor: itemSurface, borderColor: colors.border }]}
                            >
                              <View style={[styles.doseIco, { backgroundColor: statusBg }]}>
                                <Ionicons name={statusIcon as any} size={16} color={statusInk} />
                              </View>
                              <View style={styles.doseInfo}>
                                <Text style={[styles.doseRowTitle, { color: colors.text }]} numberOfLines={1}>
                                  {formatDateOnly(at).slice(0, 5)} · {formatDose(item.dose, item.doseUnit)}
                                </Text>
                                <Text style={[styles.doseMeta, { color: colors.textMuted }]} numberOfLines={1}>
                                  {timeLabel(at)}
                                  {item.site ? ` · ${siteLabel(item.site)}` : ''}
                                </Text>
                              </View>
                              <View style={styles.doseBadges}>
                                {late && (
                                  <Badge variant="warning" size="small">
                                    Com atraso
                                  </Badge>
                                )}
                                <Badge
                                  variant={
                                    item.status === 'administered'
                                      ? 'success'
                                      : item.status === 'skipped'
                                      ? 'default'
                                      : 'danger'
                                  }
                                  size="small"
                                >
                                  {STATUS_LABELS[item.status as keyof typeof STATUS_LABELS]?.label}
                                </Badge>
                              </View>
                              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                            </TouchableOpacity>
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
              <Text style={[styles.panelNote, { color: colors.textMuted }]}>
                Os status são calculados a partir das doses agendadas e dos registros feitos por você. Atrasada, Pulada
                e Perdida aparecem conforme o seu histórico.
              </Text>
            </View>
          </Reveal>
        </View>
      </ScrollView>

      {/* Modal Administrar aplicação */}
      <Modal
        visible={showModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          setShowModal(false);
          resetForm();
        }}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setShowModal(false);
              resetForm();
            }}
            accessibilityLabel="Fechar"
          />
          <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Registrar aplicação</Text>
              <TouchableOpacity
                style={[styles.modalClose, { backgroundColor: isDark ? colors.cardAlt : colors.card }]}
                onPress={() => {
                  setShowModal(false);
                  resetForm();
                }}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScrollBody} contentContainerStyle={styles.modalBody}>
              <Input
                label="Dose"
                value={formData.dose}
                onChangeText={(v) => setFormData({ ...formData, dose: v })}
                placeholder={`${activeMed.currentDose} ${activeMed.doseUnit}`}
                keyboardType="decimal-pad"
              />

              <View style={styles.dateTimeRow}>
                <DateField
                  label="Data da aplicação"
                  value={formData.administeredAt}
                  onChange={(ms) => setFormData((prev) => ({ ...prev, administeredAt: ms }))}
                  style={styles.dateTimeField}
                />
                <TimeField
                  label="Horário"
                  value={formData.administeredTime}
                  onChange={(time) => setFormData((prev) => ({ ...prev, administeredTime: time }))}
                  step={15}
                  style={styles.dateTimeField}
                />
              </View>
              <Text style={[styles.dateTimeHint, { color: colors.textMuted }]}>
                Se a aplicação foi em outro dia (por exemplo, atrasada e registrada depois), escolha a
                data e o horário em que ela foi realmente aplicada.
              </Text>

              <View style={{ gap: 8 }}>
                <Text style={[styles.modalSectionTitle, { color: colors.text }]}>Local da Aplicação</Text>
                <View style={styles.sitesGrid}>
                  {INJECTION_SITES.map((site) => {
                    const selected = formData.site === site.id;
                    return (
                      <TouchableOpacity
                        key={site.id}
                        style={[
                          styles.siteOption,
                          { backgroundColor: itemSurface, borderColor: colors.border },
                          selected && {
                            borderColor: colors.primary,
                            backgroundColor: isDark ? colors.primarySoft : categoryTintFor('dose', false),
                          },
                        ]}
                        onPress={() => setFormData({ ...formData, site: formData.site === site.id ? '' : site.id })}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={site.label}
                      >
                        <Image
                          source={ICONS.location}
                          style={[styles.siteIcon, { opacity: selected ? 1 : 0.75 }]}
                          resizeMode="contain"
                          accessible={false}
                        />
                        <Text
                          style={[
                            styles.siteLabel,
                            { color: selected ? segmentedActiveText : colors.textSecondary },
                            selected && { fontWeight: '800' },
                          ]}
                        >
                          {site.label}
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
                placeholder="Ex: Dor no local, esqueci de rotacionar..."
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
              <Button
                variant="outline"
                onPress={() => {
                  setShowModal(false);
                  resetForm();
                }}
                style={styles.modalFooterBtn}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                onPress={() => handleAdminister(editingInjection!)}
                loading={administerInjection.isPending}
                style={styles.modalFooterBtn}
              >
                Confirmar
              </Button>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Agendar */}
      <Modal
        visible={showScheduleModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowScheduleModal(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowScheduleModal(false)} accessibilityLabel="Fechar" />
          <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Agendar Aplicações</Text>
              <TouchableOpacity
                style={[styles.modalClose, { backgroundColor: isDark ? colors.cardAlt : colors.card }]}
                onPress={() => setShowScheduleModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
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
                onChangeText={(v) => setScheduleData({ ...scheduleData, endDate: maskDateInput(v) })}
                placeholder="dd/mm/aaaa — vazio = 1 ano"
                keyboardType="numeric"
              />

              <View style={{ gap: 8 }}>
                <Text style={[styles.modalSectionTitle, { color: colors.text }]}>
                  A cada quantos dias é a toma?
                </Text>
                <View style={styles.intervalOptions}>
                  <TouchableOpacity
                    style={[
                      styles.intervalOption,
                      { minWidth: 78, backgroundColor: itemSurface, borderColor: colors.border },
                      scheduleData.intervalDays == null && {
                        borderColor: colors.primary,
                        backgroundColor: isDark ? colors.primarySoft : categoryTintFor('dose', false),
                      },
                    ]}
                    onPress={() => setScheduleData({ ...scheduleData, intervalDays: null })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: scheduleData.intervalDays == null }}
                  >
                    <Text
                      style={[
                        styles.intervalLabel,
                        {
                          color:
                            scheduleData.intervalDays == null ? segmentedActiveText : colors.textSecondary,
                        },
                      ]}
                    >
                      Padrão
                    </Text>
                  </TouchableOpacity>
                  {[5, 7, 10, 14, 15, 30].map((dias) => {
                    const selected = scheduleData.intervalDays === dias;
                    return (
                      <TouchableOpacity
                        key={dias}
                        style={[
                          styles.intervalOption,
                          { backgroundColor: itemSurface, borderColor: colors.border },
                          selected && {
                            borderColor: colors.primary,
                            backgroundColor: isDark ? colors.primarySoft : categoryTintFor('dose', false),
                          },
                        ]}
                        onPress={() => setScheduleData({ ...scheduleData, intervalDays: dias })}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`A cada ${dias} dias`}
                      >
                        <Text
                          style={[
                            styles.intervalLabel,
                            { color: selected ? segmentedActiveText : colors.textSecondary },
                          ]}
                        >
                          {dias}d
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={[styles.freqHint, { color: colors.textMuted }]}>
                  {scheduleData.intervalDays
                    ? `Uma aplicação a cada ${scheduleData.intervalDays} dias.`
                    : activeMed.intervalDays
                    ? `Padrão do tratamento: a cada ${activeMed.intervalDays} dias.`
                    : 'Segue a frequência escolhida abaixo.'}
                </Text>
              </View>

              <View style={{ gap: 8 }}>
                <Text style={[styles.modalSectionTitle, { color: colors.text }]}>Frequência</Text>
                <View style={styles.frequencyOptions} accessibilityRole="radiogroup">
                  {['weekly', 'daily'].map((freq) => {
                    const selected = scheduleData.frequency === freq;
                    return (
                      <TouchableOpacity
                        key={freq}
                        style={[
                          styles.freqOption,
                          { backgroundColor: itemSurface, borderColor: colors.border },
                          selected && {
                            borderColor: colors.primary,
                            backgroundColor: isDark ? colors.primarySoft : categoryTintFor('dose', false),
                          },
                        ]}
                        onPress={() => setScheduleData({ ...scheduleData, frequency: freq })}
                        accessibilityRole="radio"
                        accessibilityState={{ selected, checked: selected }}
                      >
                        <Text
                          style={[
                            styles.freqLabel,
                            { color: selected ? segmentedActiveText : colors.textSecondary },
                          ]}
                        >
                          {freq === 'weekly' ? 'Semanal' : 'Diária'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {scheduleData.frequency === 'weekly' &&
                ((scheduleData.intervalDays ?? activeMed.intervalDays) == null ||
                  (scheduleData.intervalDays ?? activeMed.intervalDays) === 7) && (
                <View style={{ gap: 8 }}>
                  <Text style={[styles.modalSectionTitle, { color: colors.text }]}>Dia da semana</Text>
                  <View style={styles.dayOptions} accessibilityRole="radiogroup">
                    {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day, idx) => {
                      const selected = scheduleData.injectionDay === idx;
                      return (
                        <TouchableOpacity
                          key={idx}
                          style={[
                            styles.dayOption,
                            { backgroundColor: itemSurface, borderColor: colors.border },
                            selected && {
                              borderColor: colors.primary,
                              backgroundColor: isDark ? colors.primarySoft : categoryTintFor('dose', false),
                            },
                          ]}
                          onPress={() => setScheduleData({ ...scheduleData, injectionDay: idx })}
                          accessibilityRole="radio"
                          accessibilityState={{ selected, checked: selected }}
                          accessibilityLabel={day}
                        >
                          <Text
                            style={[
                              styles.dayLabel,
                              { color: selected ? segmentedActiveText : colors.textSecondary },
                            ]}
                          >
                            {day}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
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

            <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
              <Button
                variant="outline"
                onPress={() => setShowScheduleModal(false)}
                style={styles.modalFooterBtn}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                onPress={handleSaveSchedule}
                loading={generateSchedule.isPending}
                style={styles.modalFooterBtn}
              >
                Criar Agendamento
              </Button>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: apagar doses em massa */}
      <Modal
        visible={bulkVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !deleteInjections.isPending && setBulkVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !deleteInjections.isPending && setBulkVisible(false)}
          />
          <View style={[styles.modalContent, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Apagar doses em massa</Text>
              <TouchableOpacity
                onPress={() => !deleteInjections.isPending && setBulkVisible(false)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
              >
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScrollBody} contentContainerStyle={styles.modalBody}>
              <Text style={[styles.bulkIntro, { color: colors.textBody }]}>
                Selecione as doses que deseja remover. Doses já aplicadas devolvem 1 unidade ao estoque. O
                tratamento e o planejamento não são alterados.
              </Text>

              <View style={styles.bulkChipRow}>
                {(
                  [
                    ['pending', `Pendentes (${pendingInjections.length})`],
                    ['recorded', `Com registro (${recordedInjections.length})`],
                    ['all', `Todas (${injections.length})`],
                  ] as const
                ).map(([key, label]) => {
                  const active = bulkFilter === key;
                  return (
                    <TouchableOpacity
                      key={key}
                      onPress={() => {
                        setBulkFilter(key);
                        setBulkSelected([]);
                      }}
                      style={[
                        styles.bulkChip,
                        {
                          borderColor: active ? colors.primary : colors.border,
                          backgroundColor: active ? colors.primarySoft : colors.surface,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`Filtrar: ${label}`}
                    >
                      <Text
                        style={[
                          styles.bulkChipText,
                          { color: active ? colors.primaryDark : colors.textBody },
                          active && styles.bulkChipTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.bulkToolbar}>
                <Text style={[styles.bulkSummary, { color: colors.textMuted }]}>
                  {bulkSelected.length} selecionada{bulkSelected.length === 1 ? '' : 's'}
                </Text>
                <TouchableOpacity
                  onPress={toggleBulkAll}
                  disabled={bulkDoses.length === 0}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={bulkAllSelected ? 'Desmarcar todas' : 'Selecionar todas'}
                  style={{ opacity: bulkDoses.length === 0 ? 0.45 : 1 }}
                >
                  <Text style={[styles.bulkSelectAll, { color: colors.primary }]}>
                    {bulkAllSelected ? 'Desmarcar todas' : 'Selecionar todas'}
                  </Text>
                </TouchableOpacity>
              </View>

              {bulkDoses.length === 0 ? (
                <Text style={[styles.bulkEmpty, { color: colors.textMuted }]}>Nenhuma dose nesta lista.</Text>
              ) : (
                <View style={{ gap: 6 }}>
                  {bulkDoses.map((inj) => {
                    const checked = bulkSelected.includes(inj.id);
                    const statusMeta =
                      STATUS_LABELS[inj.status as keyof typeof STATUS_LABELS] ?? STATUS_LABELS.pending;
                    const when = inj.status === 'pending' ? inj.scheduledAt : inj.administeredAt ?? inj.scheduledAt;
                    return (
                      <TouchableOpacity
                        key={inj.id}
                        onPress={() => toggleBulkDose(inj.id)}
                        style={[
                          styles.bulkRow,
                          {
                            borderColor: checked ? colors.primary : colors.border,
                            backgroundColor: checked ? colors.primarySoft : colors.surface,
                          },
                        ]}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked }}
                        accessibilityLabel={`${formatDateOnly(when)} ${timeLabel(when)}, ${formatDose(
                          inj.dose,
                          inj.doseUnit
                        )}, ${statusMeta.label}`}
                      >
                        <View
                          style={[
                            styles.bulkCheck,
                            {
                              borderColor: checked ? colors.primary : colors.borderStrong,
                              backgroundColor: checked ? colors.primary : 'transparent',
                            },
                          ]}
                        >
                          {checked ? <Ionicons name="checkmark" size={15} color="#ffffff" /> : null}
                        </View>
                        <View style={styles.bulkRowMain}>
                          <Text style={[styles.bulkRowTitle, { color: colors.text }]}>
                            {formatDateOnly(when)} · {timeLabel(when)}
                          </Text>
                          <Text style={[styles.bulkRowSub, { color: colors.textMuted }]} numberOfLines={1}>
                            {formatDose(inj.dose, inj.doseUnit)}
                            {inj.site ? ` · ${siteLabel(inj.site)}` : ''}
                          </Text>
                        </View>
                        <Badge
                          variant={
                            inj.status === 'administered' ? 'success' : inj.status === 'pending' ? 'warning' : 'default'
                          }
                          size="small"
                        >
                          {statusMeta.label}
                        </Badge>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
              <Button
                variant="outline"
                onPress={() => setBulkVisible(false)}
                disabled={deleteInjections.isPending}
                style={styles.modalFooterBtn}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                onPress={confirmBulkDelete}
                disabled={bulkSelected.length === 0}
                loading={deleteInjections.isPending}
                style={styles.modalFooterBtn}
              >
                {`Apagar (${bulkSelected.length})`}
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themed({
  root: { flex: 1, backgroundColor: '#f4f5f7' },
  scroll: { flex: 1 },
  content: { paddingTop: 20, paddingBottom: 110, gap: 14 },
  inner: { width: '100%', maxWidth: 1240, alignSelf: 'center', gap: 14 },

  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 8 },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: '#14243b', marginTop: 6, textAlign: 'center' },
  emptyPageDesc: { fontSize: 14, color: '#6b7a90', textAlign: 'center', marginBottom: 12 },

  pageHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  headerText: { flex: 1, minWidth: 200, gap: 4 },
  pageTitle: { fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, color: '#14243b' },
  pageSubtitle: { fontSize: 13.5, lineHeight: 20, color: '#6b7a90' },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  headActionsFull: { width: '100%', flexWrap: 'nowrap' },
  headBtnFlex: { flex: 1, paddingHorizontal: 12 },
  medicalNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  medicalNoteIcon: { width: 16, height: 16 },
  medicalNote: { flex: 1, fontSize: 12, lineHeight: 16, color: '#6b7a90' },

  summaryRow: { flexDirection: 'row', gap: 8, flexWrap: 'nowrap' },
  statMini: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14 },
  statMiniCopy: { flex: 1, minWidth: 0, gap: 1 },
  statMiniValue: { fontSize: 19, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3, color: '#14243b' },
  statMiniLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase', color: '#6b7a90' },

  iconTile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },

  weekPanel: { padding: 16, paddingHorizontal: 18, borderRadius: 18, gap: 12 },
  weekHead: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  weekNavBtn: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekTitle: { flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 0 },
  weekTitleText: { fontSize: 16, lineHeight: 21, fontWeight: '800', letterSpacing: -0.3, color: '#14243b' },
  weekSubtitle: { fontSize: 12, lineHeight: 16, color: '#6b7a90', marginTop: 2 },
  weekLegend: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginLeft: 'auto' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendDotEmpty: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
  legendText: { fontSize: 11.5, fontWeight: '700', color: '#6b7a90' },
  todayChip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  todayChipText: { fontSize: 12, fontWeight: '800' },
  weekDays: { flexDirection: 'row', gap: 5 },
  weekDay: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 4,
    paddingTop: 9,
    paddingBottom: 8,
    paddingHorizontal: 2,
    borderRadius: 13,
    borderWidth: 1,
    minHeight: 86,
  },
  weekDow: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  weekNumCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekNum: { fontSize: 14.5, fontWeight: '800' },
  weekState: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 15 },
  weekStateDot: { width: 6, height: 6, borderRadius: 3 },
  weekStateText: { fontSize: 10.5, fontWeight: '800' },

  mainGrid: { gap: 14 },
  mainGridRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  colMain: { gap: 14, minWidth: 0 },
  colMainWide: { flexGrow: 1.42, flexShrink: 1, flexBasis: 0 },
  colSide: { gap: 14, minWidth: 0 },
  colSideWide: { flexGrow: 0.78, flexShrink: 1, flexBasis: 0 },

  doseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    padding: 18,
    paddingHorizontal: 20,
    borderRadius: 18,
    overflow: 'hidden',
  },
  doseCopy: { flex: 1, minWidth: 0 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, textTransform: 'uppercase' },
  doseTitle: { fontSize: 21, lineHeight: 26, fontWeight: '800', letterSpacing: -0.4, marginTop: 8, marginBottom: 4 },
  doseDetail: { fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
  doseHelp: { fontSize: 12, lineHeight: 17, marginTop: 6 },
  doseActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  doseActionsWrap: { flexWrap: 'nowrap' },
  doseActionBtn: { flex: 1, paddingHorizontal: 12 },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    padding: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  successIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  successCopy: { flex: 1, minWidth: 140 },
  successTitle: { fontSize: 13.5, fontWeight: '800' },
  successText: { fontSize: 12, lineHeight: 16, marginTop: 1 },
  nextLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    rowGap: 4,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  nextLineLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  nextLineLabelText: { fontSize: 12, fontWeight: '700' },
  nextLineDate: { fontSize: 12.5, fontWeight: '800' },
  doseArt: {
    width: 86,
    height: 86,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  doseArtCompact: { width: 56, height: 56, borderRadius: 16 },

  tabsBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  tabsBarStack: { alignItems: 'stretch' },
  tabsHint: { fontSize: 12, fontWeight: '700' },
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
  segBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segBtnText: { fontSize: 13, fontWeight: '700' },
  segBtnTextActive: { fontWeight: '800' },

  panelTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  panelTitle: { fontSize: 14.5, fontWeight: '800', letterSpacing: -0.1, color: '#14243b' },
  panelSubtitle: { fontSize: 11.5, fontWeight: '700', color: '#6b7a90' },
  panelNote: { fontSize: 11.5, lineHeight: 16, color: '#6b7a90', marginTop: 2 },

  planGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  planItem: {
    flexGrow: 1,
    flexBasis: '22%',
    minWidth: 128,
    padding: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
    gap: 3,
  },
  planLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  planValue: { fontSize: 13.5, fontWeight: '800' },
  planNext: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  planNextLabel: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7 },
  planNextEmpty: { fontSize: 12.5, lineHeight: 17 },
  planChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  planChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  planChipDot: { width: 6, height: 6, borderRadius: 3 },
  planChipText: { fontSize: 12, fontWeight: '800' },
  planActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  emptyCard: { alignItems: 'center', gap: 8, borderRadius: 18 },
  emptyText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  emptyDesc: { fontSize: 12.5, textAlign: 'center' },

  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  calendarArrow: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarTitleWrap: { alignItems: 'center', gap: 1, flex: 1, minWidth: 0 },
  calendarTitle: { fontSize: 15, fontWeight: '800' },
  calendarSub: { fontSize: 11.5, fontWeight: '600' },
  weekRow: { flexDirection: 'row', alignItems: 'center' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '800', paddingVertical: 4 },
  dayCell: {
    flex: 1,
    height: 44,
    margin: 2,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayText: { fontSize: 13, fontWeight: '700' },
  dayDot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },

  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  dayCardTitle: { fontSize: 15, fontWeight: '800' },
  dayCardHint: { fontSize: 12, marginTop: 1 },
  previewEmpty: { textAlign: 'center', paddingVertical: 12, fontSize: 12.5 },
  dayList: { gap: 6 },
  dayItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayTimeBox: {
    minWidth: 52,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayItemInfo: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  dayEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  listEditRow: { padding: 8, borderRadius: 12, borderWidth: 1 },
  editPanel: { width: '100%', gap: 8, padding: 10, borderRadius: 12, borderWidth: 1 },
  editPanelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' },
  editDoseField: { flex: 1, minWidth: 96 },
  editField: { flex: 1, minWidth: 132 },
  editPanelFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  dateTimeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'flex-start' },
  dateTimeField: { flex: 1, minWidth: 140 },
  dateTimeHint: { fontSize: 11.5, lineHeight: 16, marginTop: -6 },
  dayTime: { fontSize: 12.5, fontWeight: '800', minWidth: 40 },
  dayDose: { fontSize: 14.5, fontWeight: '800' },

  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  primaryIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 12,
  },
  listDateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  listDay: { fontSize: 17, fontWeight: '800', lineHeight: 20 },
  listMonth: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  listInfo: { flex: 1, minWidth: 0 },
  listDoseText: { fontSize: 14, fontWeight: '800' },
  listMetaText: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },

  sideCard: { padding: 16, borderRadius: 18, gap: 8 },
  sideCardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sideCardTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: '#14243b' },
  siteName: { fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4, marginTop: 2 },
  siteDesc: { fontSize: 12.5, lineHeight: 18 },
  siteActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  miniNote: { flexGrow: 1, flexShrink: 1, flexBasis: 170, fontSize: 11, lineHeight: 15 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingHorizontal: 4 },
  linkBtnText: { fontSize: 12.5, fontWeight: '800' },

  quickLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 52,
    paddingVertical: 7,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderRadius: 12,
  },
  quickCopy: { flex: 1, minWidth: 0 },
  quickTitle: { fontSize: 13, fontWeight: '800' },
  quickSub: { fontSize: 11, marginTop: 1, lineHeight: 15 },

  treatPhase: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 9,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 12,
  },
  treatCopy: { flex: 1, minWidth: 0 },
  treatName: { fontSize: 13.5, fontWeight: '800' },
  treatMeta: { fontSize: 11.5, marginTop: 1 },
  phaseSteps: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingHorizontal: 2 },
  phaseStep: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  phaseStepLine: { width: 14, height: 1, marginRight: 2 },
  phaseStepDot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
  phaseStepText: { fontSize: 11.5, fontWeight: '700' },
  stockNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 9,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 12,
  },
  stockNoteText: { flex: 1, fontSize: 11.5, lineHeight: 16 },
  stockLink: { fontSize: 12, fontWeight: '800', paddingVertical: 4 },

  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
  sectionTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  sectionHint: { fontSize: 12, color: '#6b7a90' },
  countPill: { minWidth: 26, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, alignItems: 'center' },
  countPillText: { fontSize: 11.5, fontWeight: '800' },
  historyGroup: { gap: 8 },
  doseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 52,
  },
  doseIco: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  doseInfo: { flex: 1, minWidth: 0 },
  doseRowTitle: { fontSize: 13.5, fontWeight: '800' },
  doseMeta: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  doseBadges: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(10, 20, 35, 0.5)', justifyContent: 'center', alignItems: 'center', padding: 16 },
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
  modalBody: { padding: 18, gap: 16 },
  modalScrollBody: { flexShrink: 1, maxHeight: 440 },
  modalSectionTitle: { fontSize: 13.5, fontWeight: '800' },
  sitesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  siteOption: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderWidth: 1.5,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  siteIcon: { width: 20, height: 20 },
  siteLabel: { fontSize: 12.5, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  frequencyOptions: { flexDirection: 'row', gap: 8 },
  freqOption: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  freqLabel: { fontSize: 14, fontWeight: '700' },
  freqHint: { fontSize: 12, lineHeight: 17 },
  intervalOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  intervalOption: {
    minWidth: 52,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intervalLabel: { fontSize: 13, fontWeight: '700' },
  dayOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dayOption: {
    flexGrow: 1,
    flexBasis: 40,
    minHeight: 44,
    paddingHorizontal: 4,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayLabel: { fontSize: 12.5, fontWeight: '700' },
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
  bulkIntro: { fontSize: 13, lineHeight: 19 },
  bulkChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bulkChip: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulkChipText: { fontSize: 12.5, fontWeight: '700' },
  bulkChipTextActive: { fontWeight: '800' },
  bulkToolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  bulkSummary: { fontSize: 12.5, fontWeight: '700' },
  bulkSelectAll: { fontSize: 12.5, fontWeight: '800' },
  bulkEmpty: { fontSize: 13, textAlign: 'center', paddingVertical: 18 },
  bulkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1.5,
    borderRadius: 14,
  },
  bulkCheck: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulkRowMain: { flex: 1, minWidth: 0, gap: 2 },
  bulkRowTitle: { fontSize: 13.5, fontWeight: '800' },
  bulkRowSub: { fontSize: 12, fontWeight: '600' },
});
