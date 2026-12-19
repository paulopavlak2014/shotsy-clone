/**
 * Ações e roteamento das notificações locais (regras puras, sem expo-notifications).
 *
 * - Injeção e remédio diário: "Adiar" + "Já apliquei".
 * - Água, pressão e glicemia (lembretes diários de rotina): somente "Adiar".
 * - Depois de 2 adiamentos o botão "Adiar" deixa de aparecer.
 */

export const SNOOZE_ACTION_ID = 'snooze';
export const APPLY_ACTION_ID = 'apply';
export const DEFAULT_NOTIFICATION_ACTION = 'expo.modules.notifications.actions.DEFAULT';
export const MAX_SNOOZES = 2;
export const DEFAULT_SNOOZE_MINUTES = 60;

export const SNOOZE_MINUTE_OPTIONS = [30, 60, 120] as const;
export type SnoozeMinutes = (typeof SNOOZE_MINUTE_OPTIONS)[number];

/**
 * Categorias registradas no Android/iOS. Não usar `-` nem `:` nos ids
 * (recomendação do expo-notifications). Estes valores também são usados pelo
 * patch nativo do expo-notifications que trata "Adiar" com o app fechado.
 */
export const NOTIFICATION_CATEGORY = {
  injection: 'vitrack_injection',
  injectionFinal: 'vitrack_injection_final',
  medication: 'vitrack_medication',
  medicationFinal: 'vitrack_medication_final',
  snoozeOnly: 'vitrack_snooze_only',
} as const;

export type NotificationCategoryId = (typeof NOTIFICATION_CATEGORY)[keyof typeof NOTIFICATION_CATEGORY];

export type ReminderKind = 'injection' | 'medication' | 'routine';

export interface ReminderContentLike {
  title?: string | null;
  body?: string | null;
  data?: Record<string, any> | null;
  categoryIdentifier?: string | null;
}

export interface NotificationResponseLike {
  actionIdentifier?: string | null;
  notification?: {
    date?: number | null;
    request?: {
      identifier?: string | null;
      content?: ReminderContentLike | null;
    } | null;
  } | null;
}

export interface NotificationActionPlan {
  action: 'snooze' | 'open' | 'none';
  kind: ReminderKind | null;
  route?: string;
}

export function normalizeSnoozeMinutes(value: unknown): SnoozeMinutes {
  const parsed = Number(value);
  return parsed === 30 || parsed === 120 ? parsed : DEFAULT_SNOOZE_MINUTES;
}

/** "30 min", "1 h" ou "2 h". */
export function formatSnoozeDuration(minutes: SnoozeMinutes): string {
  if (minutes === 30) return '30 min';
  if (minutes === 60) return '1 h';
  return '2 h';
}

/** Texto do botão da notificação, ex.: "Adiar 1 h". */
export function snoozeActionTitle(minutes: SnoozeMinutes): string {
  return `Adiar ${formatSnoozeDuration(minutes)}`;
}

const ROUTINE_DAILY_TITLE_PREFIXES = ['Hora de beber água', 'Hora de medir a pressão', 'Hora de medir a glicemia'];

/** Identifica o tipo do lembrete pelo data.kind ou, em lembretes antigos, pelo título. */
export function reminderKindFromContent(content?: ReminderContentLike | null): ReminderKind | null {
  const data = content?.data ?? {};
  if (data.kind === 'injection-reminder') return 'injection';
  if (data.kind === 'vital-medication') return 'medication';
  if (data.kind === 'routine-reminder') return 'routine';
  const title = String(content?.title ?? '');
  if (title.startsWith('Hora da injeção')) return 'injection';
  if (title.startsWith('Hora do remédio')) return 'medication';
  if (ROUTINE_DAILY_TITLE_PREFIXES.some((prefix) => title.startsWith(prefix))) return 'routine';
  return null;
}

/** Chave do lembrete de rotina (água, pressão, glicemia, semanal, estoque). */
export function routineKeyFromContent(content?: ReminderContentLike | null): string | null {
  const data = content?.data ?? {};
  if (typeof data.routine === 'string' && data.routine) return data.routine;
  const title = String(content?.title ?? '');
  if (title.startsWith('Hora de beber água')) return 'water';
  if (title.startsWith('Hora de medir a pressão')) return 'pressure';
  if (title.startsWith('Hora de medir a glicemia')) return 'glucose';
  if (title.startsWith('Hora de se pesar')) return 'weekly-weight';
  if (title.startsWith('Hora de medir as medidas')) return 'weekly-measures';
  if (title.startsWith('Estoque acabando') || title.startsWith('Validade do estoque')) return 'stock';
  return null;
}

/** Lembretes de rotina que aceitam "Adiar" (diários de água, pressão e glicemia). */
export function isSnoozableRoutine(content?: ReminderContentLike | null): boolean {
  const key = routineKeyFromContent(content);
  return key === 'water' || key === 'pressure' || key === 'glucose';
}

/**
 * Categoria da notificação conforme o tipo e a quantidade de adiamentos.
 * Depois de 2 adiamentos, injeção/remédio ficam só com "Já apliquei" e a
 * rotina fica sem categoria (sem botão).
 */
export function categoryIdentifierFor(
  kind: ReminderKind,
  snoozeCount: number,
  options: { routineAllowed?: boolean } = {}
): NotificationCategoryId | undefined {
  const final = snoozeCount >= MAX_SNOOZES;
  if (kind === 'injection') {
    return final ? NOTIFICATION_CATEGORY.injectionFinal : NOTIFICATION_CATEGORY.injection;
  }
  if (kind === 'medication') {
    return final ? NOTIFICATION_CATEGORY.medicationFinal : NOTIFICATION_CATEGORY.medication;
  }
  if (options.routineAllowed === false) return undefined;
  return final ? undefined : NOTIFICATION_CATEGORY.snoozeOnly;
}

export interface SnoozePlan {
  allowed: boolean;
  nextCount: number;
  categoryIdentifier?: NotificationCategoryId;
}

/** Plano do próximo adiamento, respeitando o limite de 2 por lembrete. */
export function planSnooze(
  kind: ReminderKind,
  data?: Record<string, any> | null,
  options: { routineAllowed?: boolean } = {}
): SnoozePlan {
  const currentRaw = Number(data?.snoozeCount ?? 0);
  const current = Number.isFinite(currentRaw) ? Math.max(0, Math.floor(currentRaw)) : 0;
  if (current >= MAX_SNOOZES) {
    return {
      allowed: false,
      nextCount: current,
      categoryIdentifier: categoryIdentifierFor(kind, current, options),
    };
  }
  const nextCount = current + 1;
  return {
    allowed: true,
    nextCount,
    categoryIdentifier: categoryIdentifierFor(kind, nextCount, options),
  };
}

function safeInjectionId(value: unknown): string | null {
  const id = typeof value === 'string' ? value.trim() : '';
  return /^[A-Za-z0-9_-]{1,120}$/.test(id) ? id : null;
}

/** Tela aberta ao tocar na notificação (ou em "Já apliquei"). */
export function notificationRouteFor(
  kind: ReminderKind | null,
  content?: ReminderContentLike | null
): string {
  const data = content?.data ?? {};
  if (kind === 'injection') {
    const injectionId = safeInjectionId(data.injectionId);
    return injectionId ? `/injection/${injectionId}` : '/injections';
  }
  if (kind === 'medication') return '/vitals';
  if (kind === 'routine') {
    const key = routineKeyFromContent(content);
    if (key === 'water') return '/daily-log';
    if (key === 'pressure' || key === 'glucose') return '/vitals';
    if (key === 'weekly-weight') return '/progress';
    if (key === 'weekly-measures') return '/measurements';
    if (key === 'stock') return '/inventory';
    return '/';
  }
  return '/';
}

/**
 * Traduz a resposta da notificação (toque comum ou botão) em uma ação:
 * 'snooze' (reagendar sem abrir o app), 'open' (navegar para route) ou 'none'.
 */
export function mapNotificationResponse(response?: NotificationResponseLike | null): NotificationActionPlan {
  const content = response?.notification?.request?.content ?? null;
  const kind = reminderKindFromContent(content);
  const actionIdentifier = String(response?.actionIdentifier ?? DEFAULT_NOTIFICATION_ACTION);

  if (actionIdentifier === SNOOZE_ACTION_ID) {
    const snoozable = kind === 'injection' || kind === 'medication' || (kind === 'routine' && isSnoozableRoutine(content));
    if (!snoozable) return { action: 'none', kind };
    return { action: 'snooze', kind };
  }

  if (actionIdentifier === APPLY_ACTION_ID && kind === 'routine') {
    // Categoria de rotina não tem esse botão; se chegar, só abre a tela.
    return { action: 'open', kind, route: notificationRouteFor(kind, content) };
  }

  return { action: 'open', kind, route: notificationRouteFor(kind, content) };
}

/**
 * Resposta de snooze processada tarde demais (ex.: app encerrado e o Expo só
 * entregou o evento ao reabrir). Evita agendar um adiamento já vencido.
 */
export function isStaleSnoozeNotification(
  notificationDate: number | null | undefined,
  now: number,
  snoozeMinutes: SnoozeMinutes
): boolean {
  const date = Number(notificationDate);
  if (!Number.isFinite(date) || date <= 0) return false;
  const graceMs = 5 * 60 * 1000;
  return now - date > snoozeMinutes * 60 * 1000 + graceMs;
}
