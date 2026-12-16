import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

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
const REMINDER_ID_KEY = 'shotsy.injectionReminderId';
const GLOBAL_KEY = '__shotsyReminderId';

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

async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Lembretes de injeção',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#16a34a',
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
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
    },
    trigger: when
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ({ date: when } as any)
      : options.daily
      ? { hour, minute, repeats: true }
      : {
          // expo usa 1 = domingo … 7 = sábado
          weekday: ((options.weekday ?? 0) % 7) + 1,
          hour,
          minute,
          repeats: true,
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

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(VITAL_CHANNEL_ID, {
        name: 'Lembretes de medicamentos',
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#8b5cf6',
      });
    }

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
            body: `${details ? `${details}. ` : ''}Toque para abrir o Shotsy.`,
            ...(Platform.OS === 'android' ? { channelId: VITAL_CHANNEL_ID } : {}),
            data: { kind: 'vital-medication', medicationId: entry.id },
          },
          trigger: { hour, minute, repeats: true } as any,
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

export { REMINDER_ID_KEY };
