import { useEffect } from 'react';
import { AppState } from 'react-native';
import { clearWidgetRefreshTimer, refreshWidgets } from '@/widgets/widgetUpdater';

/**
 * Atualiza os widgets Android quando o app abre e sempre que volta ao
 * primeiro plano. Também agenda o refresh no horário da próxima dose enquanto
 * o app estiver aberto (o Android faz o mesmo a cada 30 min pelo sistema).
 */
export function WidgetSync() {
  useEffect(() => {
    void refreshWidgets();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshWidgets();
    });
    return () => {
      subscription.remove();
      clearWidgetRefreshTimer();
    };
  }, []);

  return null;
}
