import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { initDatabase } from '@/db';
import { fallbackWidgetSnapshot, loadWidgetSnapshot } from '@/services/widgetData';
import { NextDoseWidget } from './NextDoseWidget';
import { EstimatedLevelWidget } from './EstimatedLevelWidget';
import { WIDGET_NAMES } from './widget-names';

let dbReady: Promise<void> | null = null;

async function ensureDatabase(): Promise<void> {
  if (!dbReady) {
    dbReady = initDatabase().catch((error) => {
      dbReady = null;
      throw error;
    });
  }
  return dbReady;
}

/**
 * Handler headless chamado pelo Android quando o widget é criado, atualizado
 * (inclusive pelo updatePeriodMillis de 30 min), redimensionado ou removido.
 * Lê o mesmo SQLite do app e não duplica dados. Toques com OPEN_URI são
 * tratados nativamente (deep link do app), sem passar por aqui.
 */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps): Promise<void> {
  const { widgetInfo, widgetAction, renderWidget } = props;
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;

  const name = widgetInfo.widgetName;
  if (name !== WIDGET_NAMES.nextDose && name !== WIDGET_NAMES.estimatedLevel) return;

  let snapshot;
  try {
    await ensureDatabase();
    snapshot = await loadWidgetSnapshot();
  } catch (error) {
    console.warn('[Shotsy] falha ao carregar dados do widget:', error);
    snapshot = fallbackWidgetSnapshot();
  }

  if (name === WIDGET_NAMES.nextDose) {
    renderWidget(<NextDoseWidget snapshot={snapshot} />);
  } else {
    renderWidget(<EstimatedLevelWidget snapshot={snapshot} />);
  }
}
