import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './src/widgets/widget-task-handler';

// Deve ser o último import: inicializa o Expo Router (entry customizado).
import 'expo-router/entry';

// Registra o handler headless dos widgets Android. Na web e no Expo Go o
// módulo nativo não existe; a chamada fica restrita ao Android.
if (Platform.OS === 'android') {
  registerWidgetTaskHandler(widgetTaskHandler);
}
