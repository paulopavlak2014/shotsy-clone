import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import {
  APPLY_ACTION_ID,
  NOTIFICATION_CATEGORY,
  SNOOZE_ACTION_ID,
  categoryIdentifierFor,
  isSnoozableRoutine,
  isStaleSnoozeNotification,
  normalizeSnoozeMinutes,
  planSnooze,
  reminderKindFromContent,
  snoozeActionTitle,
  type ReminderKind,
} from '../utils/notificationActions';

/**
 * Lembretes locais de injeção.
 *
 * Na web o expo-notifications não agenda nada, então todas as funções viram
 * no-op silencioso — o app continua funcionando e a tela avisa que na web o
 * lembrete depende do sistema operacional.
 */
export const notificationsSupported = Platform.OS !== 'web';

const CHANNEL_ID = 'lembretes-injecao';
const VITAL_CHANNEL_ID = 'lembretes-remedio';
const VITAL_TITLE_PREFIX = 'Hora do remédio';
const ROUTINE_CHANNEL_ID = 'lembretes-rotina';
const ROUTINE_KIND = 'routine-reminder';
const ROUTINE_TITLE_PREFIXES = [
  'Hora de beber água',
  'Hora de medir a pressão',
  'Hora de medir a glicemia',
  'Hora de se pesar',
  'Hora de medir as medidas',
  'Estoque acabando',
  'Validade do estoque',
];
const REMINDER_ID_KEY = 'shotsy.injectionReminderId';
const GLOBAL_KEY = '__shotsyReminderId';

/**
 * Canal Android vai no trigger (o expo-notifications 0.27 ignora channelId
 * dentro de content e usava o canal fallback). No iOS não é enviado.
 */
function androidChannel(channelId: string): { channelId?: string } {
  return Platform.OS === 'android' ? { channelId } : {};
}

function setReminderId(id: string | null) {
  (globalThis as any)[GLOBAL_KEY] = id;
}

function getReminderId(): string | null {
  return (globalThis as any)[GLOBAL_KEY] ?? null;
}

let handlerConfigured = false;

function configureHandler() {
  if (handlerConfigured || !notificationsSupported) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  handlerConfigured = true;
}

/**
 * Registra as categorias (botões) das notificações locais:
 * - Injeção e remédio diário: "Adiar <tempo>" (não abre o app) + "Já apliquei" (abre o app).
 * - Rotina diária (água, pressão, glicemia): somente "Adiar <tempo>".
 * - Categorias finais (após 2 adiamentos): injeção/remédio ficam só com
 *   "Já apliquei"; a rotina fica sem categoria (sem botão).
 * O tempo do adiamento vem de Ajustes → Lembretes.
 */
export async function registerNotificationCategories(snoozeMinutesInput?: unknown): Promise<void> {
  if (!notificationsSupported) return;
  try {
    const minutes = normalizeSnoozeMinutes(snoozeMinutesInput);
    const snoozeAction: Notifications.NotificationAction = {
      identifier: SNOOZE_ACTION_ID,
      buttonTitle: snoozeActionTitle(minutes),
      options: { opensAppToForeground: false },
    };
    const applyAction: Notifications.NotificationAction = {
      identifier: APPLY_ACTION_ID,
      buttonTitle: 'Já apliquei',
      options: { opensAppToForeground: true },
    };
    await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY.injection, [snoozeAction, applyAction]);
    await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY.injectionFinal, [applyAction]);
    await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY.medication, [snoozeAction, applyAction]);
    await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY.medicationFinal, [applyAction]);
    await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY.snoozeOnly, [snoozeAction]);
  } catch (error) {
    console.warn('[Shotsy] falha ao registrar ações de notificação:', error);
  }
}

/** Garante exibição de notificações também com o app aberto em primeiro plano. */
export function initNotificationsHandler(): void {
  try {
    configureHandler();
    void registerNotificationCategories();
  } catch {
    // nunca derruba a abertura do app por causa de notificações
  }
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Lembretes de injeção',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#16a34a',
  });
}

async function ensureVitalChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(VITAL_CHANNEL_ID, {
    name: 'Lembretes de medicamentos',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#8b5cf6',
  });
}

async function ensureRoutineChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ROUTINE_CHANNEL_ID, {
    name: 'Lembretes do dia',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#0ea5e9',
  });
}

async function ensurePermission(): Promise<boolean> {
  if (!notificationsSupported) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export interface InjectionReminderOptions {
  medicationName: string;
  /** 0 = domingo … 6 = sábado */
  weekday?: number | null;
  /** "HH:mm" */
  time?: string | null;
  dose?: string | null;
  /** Para tratamentos diários, repete todo dia. */
  daily?: boolean;
  /**
   * Aviso único numa data específica.
   * Necessário para intervalos personalizados (5, 10, 15, 30 dias), que não
   * cabem no agendamento semanal/diário do sistema.
   */
  at?: Date | null;
  /** Dose que o botão "Já apliquei" deve abrir (quando já existe uma pendente). */
  injectionId?: string | null;
}

/**
 * Cancela o lembrete anterior e agenda o novo.
 * Retorna `false` quando o sistema não permitiu (permissão negada ou web).
 */
export async function scheduleInjectionReminder(options: InjectionReminderOptions): Promise<boolean> {
  if (!notificationsSupported) return false;
  try {
    return await scheduleInner(options);
  } catch (error) {
    // Nunca deixa um erro de agendamento derrubar o app.
    console.warn('[Shotsy] falha ao agendar lembrete:', error);
    return false;
  }
}

async function scheduleInner(options: InjectionReminderOptions): Promise<boolean> {
  configureHandler();

  const granted = await ensurePermission();
  if (!granted) return false;

  await cancelInjectionReminder();
  await ensureChannel();

  const [hour, minute] = (options.time || '09:00')
    .split(':')
    .map((v) => Number.parseInt(v, 10))
    .map((v) => (Number.isFinite(v) ? v : 0));

  const doseText = options.dose ? ` Dose: ${options.dose}.` : '';
  const when = options.at && options.at.getTime() > Date.now() ? options.at : null;

  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: `Hora da injeção — ${options.medicationName}`,
      body: `Não esqueça da sua aplicação de hoje.${doseText}`,
      categoryIdentifier: categoryIdentifierFor('injection', 0),
      data: {
        kind: 'injection-reminder',
        snoozeCount: 0,
        ...(options.injectionId ? { injectionId: options.injectionId } : {}),
      },
    },
    trigger: when
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ({ date: when, ...androidChannel(CHANNEL_ID) } as any)
      : options.daily
      ? { hour, minute, repeats: true, ...androidChannel(CHANNEL_ID) }
      : {
          // expo usa 1 = domingo … 7 = sábado
          weekday: ((options.weekday ?? 0) % 7) + 1,
          hour,
          minute,
          repeats: true,
          ...androidChannel(CHANNEL_ID),
        },
  });

  setReminderId(id);
  return true;
}

export async function cancelInjectionReminder(): Promise<void> {
  if (!notificationsSupported) return;
  const id = getReminderId();
  if (id) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      // já removido
    }
  }
  // Limpeza defensiva: garante que não existam agendamentos órfãos do app.
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of all) {
      const title = String((item.content as any)?.title ?? '');
      if (title.startsWith('Hora da injeção')) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch {
    // ignore
  }
  setReminderId(null);
}

export async function describeReminderState(): Promise<string> {
  if (!notificationsSupported) return 'Indisponível no navegador';
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return 'Permissão não concedida';
    const all = await Notifications.getAllScheduledNotificationsAsync();
    const mine = all.filter((n) => String((n.content as any)?.title ?? '').startsWith('Hora da injeção'));
    return mine.length ? 'Lembrete ativo' : 'Nenhum lembrete agendado';
  } catch {
    return 'Não foi possível verificar';
  }
}

export interface VitalMedicationReminder {
  id: string;
  name: string;
  dose?: string | null;
  kindLabel?: string | null;
  times: string[];
  enabled?: boolean;
}

function isVitalReminder(item: Notifications.NotificationRequest): boolean {
  const content = item.content as any;
  const title = String(content?.title ?? '');
  return title.startsWith(VITAL_TITLE_PREFIX) || content?.data?.kind === 'vital-medication';
}

async function cancelVitalScheduled(): Promise<void> {
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of all) {
      if (isVitalReminder(item)) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch {
    // lista indisponível: nada a cancelar
  }
}

/**
 * Reagenda todos os lembretes diários dos remédios cadastrados em
 * Pressão e glicemia. Cancela os agendamentos antigos do app e cria um
 * gatilho diário repetido para cada horário ativo.
 */
export async function syncVitalMedicationReminders(
  entries: VitalMedicationReminder[]
): Promise<{ scheduled: number; permissionDenied: boolean }> {
  if (!notificationsSupported) return { scheduled: 0, permissionDenied: false };
  try {
    configureHandler();
    await cancelVitalScheduled();

    const active = entries.filter((entry) => entry.enabled !== false && entry.times.length > 0);
    if (active.length === 0) return { scheduled: 0, permissionDenied: false };

    const granted = await ensurePermission();
    if (!granted) return { scheduled: 0, permissionDenied: true };

    await ensureVitalChannel();

    let scheduled = 0;
    for (const entry of active) {
      const details = [entry.kindLabel, entry.dose ? `Dose: ${entry.dose}` : ''].filter(Boolean).join(' · ');
      for (const time of entry.times) {
        const [hour, minute] = String(time)
          .split(':')
          .map((value) => Number.parseInt(value, 10));
        if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `${VITAL_TITLE_PREFIX} — ${entry.name}`,
            body: `${details ? `${details}. ` : ''}Toque para abrir o VITRACK.`,
            categoryIdentifier: categoryIdentifierFor('medication', 0),
            data: { kind: 'vital-medication', medicationId: entry.id, snoozeCount: 0 },
          },
          trigger: { hour, minute, repeats: true, ...androidChannel(VITAL_CHANNEL_ID) } as any,
        });
        scheduled++;
      }
    }
    return { scheduled, permissionDenied: false };
  } catch (error) {
    console.warn('[Shotsy] falha ao agendar lembretes de remédios:', error);
    return { scheduled: 0, permissionDenied: false };
  }
}

export async function describeVitalReminderState(): Promise<string> {
  if (!notificationsSupported) return 'No navegador os lembretes não disparam; instale o app no celular.';
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return 'Permissão de notificações não concedida';
    const all = await Notifications.getAllScheduledNotificationsAsync();
    const mine = all.filter((item) => isVitalReminder(item));
    return mine.length ? `${mine.length} lembrete(s) diário(s) ativo(s) no celular` : 'Nenhum lembrete agendado';
  } catch {
    return 'Não foi possível verificar os lembretes';
  }
}

export interface RoutineReminderOptions {
  /** Lista com 1 a 3 horários diários (HH:mm). */
  water?: { enabled: boolean; times?: string[] | string | null };
  pressure?: { enabled: boolean; times?: string[] | string | null };
  glucose?: { enabled: boolean; times?: string[] | string | null };
  stock?: { enabled: boolean; at?: Date | null; title?: string; body?: string } | null;
  /** Lembretes semanais (domingo) com horário configurável em Ajustes. */
  weeklyWeight?: { enabled: boolean; time?: string | null };
  weeklyMeasures?: { enabled: boolean; time?: string | null };
}

function isRoutineReminder(item: Notifications.NotificationRequest): boolean {
  const content = item.content as any;
  if (content?.data?.kind === ROUTINE_KIND) return true;
  const title = String(content?.title ?? '');
  return ROUTINE_TITLE_PREFIXES.some((prefix) => title.startsWith(prefix));
}

async function cancelRoutineScheduled(): Promise<void> {
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of all) {
      if (isRoutineReminder(item)) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch {
    // lista indisponível: nada a cancelar
  }
}

function parseHourMinute(time?: string | null): { hour: number; minute: number } {
  const [hourRaw, minuteRaw] = String(time ?? '09:00')
    .split(':')
    .map((value) => Number.parseInt(value, 10));
  const hour = Number.isFinite(hourRaw) && hourRaw >= 0 && hourRaw <= 23 ? hourRaw : 9;
  const minute = Number.isFinite(minuteRaw) && minuteRaw >= 0 && minuteRaw <= 59 ? minuteRaw : 0;
  return { hour, minute };
}

/**
 * Reagenda os lembretes gerais do app (água, pressão, glicemia, estoque e
 * lembretes semanais de peso/medidas). Cancela antes os agendamentos antigos
 * deste grupo; nada é enviado para servidor — tudo fica no aparelho.
 */
export async function syncRoutineReminders(
  options: RoutineReminderOptions
): Promise<{ scheduled: number; permissionDenied: boolean }> {
  if (!notificationsSupported) return { scheduled: 0, permissionDenied: false };
  try {
    configureHandler();
    await cancelRoutineScheduled();

    const daily: { key: string; enabled: boolean; times?: string[] | string | null; title: string; body: string }[] = [
      {
        key: 'water',
        enabled: !!options.water?.enabled,
        times: options.water?.times,
        title: 'Hora de beber água',
        body: 'Que tal um copo de água agora?',
      },
      {
        key: 'pressure',
        enabled: !!options.pressure?.enabled,
        times: options.pressure?.times,
        title: 'Hora de medir a pressão',
        body: 'Registre sua pressão no VITRACK se quiser acompanhar.',
      },
      {
        key: 'glucose',
        enabled: !!options.glucose?.enabled,
        times: options.glucose?.times,
        title: 'Hora de medir a glicemia',
        body: 'Registre sua glicemia no VITRACK se quiser acompanhar.',
      },
    ];

    const normalizeTimes = (raw: string[] | string | null | undefined): string[] => {
      const list = Array.isArray(raw)
        ? raw
        : typeof raw === 'string'
        ? raw.split(',')
        : [];
      const valid = list
        .map((value) => String(value).trim())
        .filter((value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
      return Array.from(new Set(valid)).sort().slice(0, 3);
    };
    const weekly: { key: string; enabled: boolean; title: string; body: string; time: string }[] = [
      {
        key: 'weekly-weight',
        enabled: !!options.weeklyWeight?.enabled,
        title: 'Hora de se pesar',
        body: 'Um lembrete semanal para registrar seu peso, se fizer sentido para você.',
        time: options.weeklyWeight?.time || '09:00',
      },
      {
        key: 'weekly-measures',
        enabled: !!options.weeklyMeasures?.enabled,
        title: 'Hora de medir as medidas',
        body: 'Um lembrete semanal para registrar suas medidas, se fizer sentido para você.',
        time: options.weeklyMeasures?.time || '09:30',
      },
    ];
    const stock = options.stock?.enabled && options.stock.at && options.stock.at.getTime() > Date.now()
      ? options.stock
      : null;

    const hasAny =
      daily.some((item) => item.enabled) || weekly.some((item) => item.enabled) || stock != null;
    if (!hasAny) return { scheduled: 0, permissionDenied: false };

    const granted = await ensurePermission();
    if (!granted) return { scheduled: 0, permissionDenied: true };

    await ensureRoutineChannel();

    let scheduled = 0;
    for (const item of daily) {
      if (!item.enabled) continue;
      const times = normalizeTimes(item.times);
      for (const time of times.length ? times : ['09:00']) {
        const { hour, minute } = parseHourMinute(time);
        const data = { kind: ROUTINE_KIND, routine: item.key, time, snoozeCount: 0 };
        await Notifications.scheduleNotificationAsync({
          content: {
            title: item.title,
            body: item.body,
            // Água, pressão e glicemia têm somente o botão "Adiar".
            categoryIdentifier: categoryIdentifierFor('routine', 0, { routineAllowed: true }),
            data,
          },
          trigger: { hour, minute, repeats: true, ...androidChannel(ROUTINE_CHANNEL_ID) } as any,
        });
        scheduled++;
      }
    }
    for (const item of weekly) {
      if (!item.enabled) continue;
      const { hour, minute } = parseHourMinute(item.time);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: item.title,
          body: item.body,
          data: { kind: ROUTINE_KIND, routine: item.key },
        },
        trigger: { weekday: 1, hour, minute, repeats: true, ...androidChannel(ROUTINE_CHANNEL_ID) } as any,
      });
      scheduled++;
    }
    if (stock) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: stock.title || 'Estoque acabando',
          body: stock.body || 'Confira seu estoque no VITRACK.',
          data: { kind: ROUTINE_KIND, routine: 'stock' },
        },
        trigger: { date: stock.at, ...androidChannel(ROUTINE_CHANNEL_ID) } as any,
      });
      scheduled++;
    }
    return { scheduled, permissionDenied: false };
  } catch (error) {
    console.warn('[Shotsy] falha ao agendar lembretes do dia:', error);
    return { scheduled: 0, permissionDenied: false };
  }
}

/**
 * Cancela somente os lembretes de injeção que foram adiados (uma vez), sem
 * mexer no lembrete recorrente original. Chamado quando a dose é registrada
 * por qualquer caminho no app.
 */
export async function cancelSnoozedInjectionReminders(): Promise<void> {
  if (!notificationsSupported) return;
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of all) {
      const content = item.content as any;
      const data = content?.data ?? {};
      const isInjection =
        data.kind === 'injection-reminder' || String(content?.title ?? '').startsWith('Hora da injeção');
      if (isInjection && data.snoozed === true) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch {
    // lista indisponível: nada a cancelar
  }
}

export interface SnoozeResult {
  scheduled: boolean;
  nextCount?: number;
  reason?: 'unsupported' | 'limit' | 'stale' | 'error';
}

async function ensureChannelForKind(kind: ReminderKind) {
  if (kind === 'injection') await ensureChannel();
  else if (kind === 'medication') await ensureVitalChannel();
  else await ensureRoutineChannel();
}

/**
 * Reagenda o lembrete adiado mantendo título, corpo e canal originais.
 * Limita a 2 adiamentos por lembrete e evita duplicar agendamentos do mesmo
 * lembrete (cancela o adiamento pendente antes de criar o próximo).
 */
export async function handleNotificationSnoozeAction(
  response: Notifications.NotificationResponse,
  snoozeMinutesInput?: unknown
): Promise<SnoozeResult> {
  if (!notificationsSupported) return { scheduled: false, reason: 'unsupported' };
  try {
    const minutes = normalizeSnoozeMinutes(snoozeMinutesInput);
    const request = response?.notification?.request;
    const content = (request?.content ?? {}) as any;
    const kind = reminderKindFromContent(content);
    if (!kind) return { scheduled: false, reason: 'unsupported' };
    const routineAllowed = kind === 'routine' ? isSnoozableRoutine(content) : true;
    if (!routineAllowed) return { scheduled: false, reason: 'unsupported' };

    const data = content.data && typeof content.data === 'object' ? content.data : {};
    const plan = planSnooze(kind, data, { routineAllowed });
    if (!plan.allowed) return { scheduled: false, nextCount: plan.nextCount, reason: 'limit' };
    if (isStaleSnoozeNotification(response?.notification?.date, Date.now(), minutes)) {
      return { scheduled: false, nextCount: plan.nextCount, reason: 'stale' };
    }

    await ensureChannelForKind(kind);

    const snoozeKey =
      typeof data.snoozeKey === 'string' && data.snoozeKey
        ? data.snoozeKey
        : `${request?.identifier ?? 'lembrete'}:${response?.notification?.date ?? Date.now()}`;

    // Evita notificação duplicada se o usuário tocar duas vezes em "Adiar".
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      for (const item of all) {
        const itemData = (item.content as any)?.data ?? {};
        if (itemData.snoozed === true && itemData.snoozeKey === snoozeKey) {
          await Notifications.cancelScheduledNotificationAsync(item.identifier);
        }
      }
    } catch {
      // lista indisponível: segue com o agendamento
    }

    const channelId =
      kind === 'injection' ? CHANNEL_ID : kind === 'medication' ? VITAL_CHANNEL_ID : ROUTINE_CHANNEL_ID;
    const kindValue =
      data.kind ||
      (kind === 'injection' ? 'injection-reminder' : kind === 'medication' ? 'vital-medication' : ROUTINE_KIND);

    await Notifications.scheduleNotificationAsync({
      content: {
        title: content.title ?? undefined,
        body: content.body ?? undefined,
        ...(plan.categoryIdentifier ? { categoryIdentifier: plan.categoryIdentifier } : {}),
        data: {
          ...data,
          kind: kindValue,
          snoozeCount: plan.nextCount,
          snoozed: true,
          snoozeKey,
        },
      },
      trigger: { seconds: minutes * 60, ...androidChannel(channelId) } as any,
    });
    return { scheduled: true, nextCount: plan.nextCount };
  } catch (error) {
    console.warn('[Shotsy] falha ao adiar lembrete:', error);
    return { scheduled: false, reason: 'error' };
  }
}

export async function describeRoutineReminderState(): Promise<string> {
  if (!notificationsSupported) return 'No navegador os lembretes do sistema não disparam';
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return 'Permissão de notificações não concedida';
    const all = await Notifications.getAllScheduledNotificationsAsync();
    const mine = all.filter((item) => isRoutineReminder(item));
    return mine.length ? `${mine.length} lembrete(s) ativo(s) no celular` : 'Nenhum lembrete ativo';
  } catch {
    return 'Não foi possível verificar os lembretes';
  }
}

export { REMINDER_ID_KEY };
