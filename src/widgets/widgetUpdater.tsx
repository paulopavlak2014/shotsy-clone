import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { loadWidgetSnapshot } from '@/services/widgetData';
import type { WidgetSnapshot } from '@/utils/widgetData';
import { NextDoseWidget } from './NextDoseWidget';
import { EstimatedLevelWidget } from './EstimatedLevelWidget';
import { WIDGET_NAMES } from './widget-names';

let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let inFlight: Promise<void> | null = null;
let pendingRefresh = false;

export function clearWidgetRefreshTimer(): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
}

function scheduleNextDoseRefresh(snapshot: WidgetSnapshot): void {
  clearWidgetRefreshTimer();
  const nextAt = snapshot.nextDose?.scheduledAt;
  if (!nextAt || !Number.isFinite(nextAt)) return;
  const delay = nextAt - Date.now() + 2000;
  if (delay <= 0) return;
  // setTimeout tem limite de ~24,8 dias; reagenda no máximo a cada 24 h
  // (o Android também atualiza o widget a cada 30 min via updatePeriodMillis).
  const wait = Math.min(delay, 24 * 60 * 60 * 1000);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    void refreshWidgets();
  }, wait);
}

/**
 * Atualiza os dois widgets Android com os dados atuais do banco.
 * Chamado quando o app abre/volta ao primeiro plano, quando uma dose é
 * registrada/editada/excluída, quando o tema/privacidade muda e no horário da
 * próxima dose (enquanto o app está aberto). No Android o sistema também
 * atualiza a cada 30 min (mínimo permitido pelo updatePeriodMillis).
 */
export async function refreshWidgets(options: { scheduleNext?: boolean } = {}): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (inFlight) {
    pendingRefresh = true;
    return inFlight;
  }

  const run = async () => {
    try {
      const snapshot = await loadWidgetSnapshot();
      await Promise.all([
        requestWidgetUpdate({
          widgetName: WIDGET_NAMES.nextDose,
          renderWidget: () => <NextDoseWidget snapshot={snapshot} />,
        }),
        requestWidgetUpdate({
          widgetName: WIDGET_NAMES.estimatedLevel,
          renderWidget: () => <EstimatedLevelWidget snapshot={snapshot} />,
        }),
      ]);
      if (options.scheduleNext !== false) scheduleNextDoseRefresh(snapshot);
    } catch (error) {
      // Sem widget na tela inicial ou sem módulo nativo: não é erro fatal.
      console.warn('[Shotsy] não foi possível atualizar os widgets:', error);
    }
  };

  inFlight = run().finally(() => {
    inFlight = null;
    if (pendingRefresh) {
      pendingRefresh = false;
      void refreshWidgets();
    }
  });
  return inFlight;
}
