import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useSettings } from '@/hooks';
import { DEFAULT_SNOOZE_MINUTES, mapNotificationResponse, normalizeSnoozeMinutes } from '@/utils/notificationActions';
import { handleNotificationSnoozeAction, registerNotificationCategories } from '@/services/notifications';

const HANDLED_KEY = '__vitrackLastHandledNotificationResponse';

/**
 * Chave para não processar a mesma resposta duas vezes (listener + resposta que
 * abriu o app). Também evita repetir a navegação em remontagens do shell.
 */
function alreadyHandled(key: string): boolean {
  const store = globalThis as any;
  if (store[HANDLED_KEY] === key) return true;
  store[HANDLED_KEY] = key;
  return false;
}

function responseKey(response: Notifications.NotificationResponse): string {
  const request = response?.notification?.request;
  return `${request?.identifier ?? ''}:${response?.actionIdentifier ?? ''}:${response?.notification?.date ?? ''}`;
}

/**
 * Trata toques e botões das notificações locais:
 * - "Adiar": reagenda sem abrir o app (usa o tempo escolhido em Ajustes);
 * - "Já apliquei" / toque: abre a tela de registro da dose ou a tela do lembrete;
 * - mantém as categorias atualizadas quando o tempo de adiamento muda.
 */
export function NotificationResponseHandler() {
  const router = useRouter();
  const { data: settings } = useSettings();
  const snoozeMinutes = normalizeSnoozeMinutes(settings?.snoozeMinutes ?? DEFAULT_SNOOZE_MINUTES);
  const snoozeRef = useRef(snoozeMinutes);
  snoozeRef.current = snoozeMinutes;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void registerNotificationCategories(snoozeMinutes);
  }, [snoozeMinutes]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;

    const handle = async (response: Notifications.NotificationResponse) => {
      try {
        const plan = mapNotificationResponse(response);
        if (plan.action === 'none') return;
        const key = responseKey(response);
        if (alreadyHandled(key)) return;
        if (plan.action === 'snooze') {
          await handleNotificationSnoozeAction(response, snoozeRef.current);
          return;
        }
        if (active && plan.route) {
          router.push(plan.route as any);
        }
      } catch (error) {
        console.warn('[Shotsy] falha ao tratar resposta da notificação:', error);
      }
    };

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void handle(response);
    });

    // App aberto pela notificação: o evento pode ter chegado antes do listener.
    Notifications.getLastNotificationResponseAsync?.()
      .then((response) => {
        if (active && response) void handle(response);
      })
      .catch(() => {});

    return () => {
      active = false;
      subscription.remove();
    };
  }, [router]);

  return null;
}
