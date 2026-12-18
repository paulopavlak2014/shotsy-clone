import { Platform } from 'react-native';

/**
 * Biometria é opcional e só existe no app nativo.
 * O require é feito dentro da função para a web nunca carregar o módulo nativo.
 */
function localAuth(): any | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-local-authentication');
  } catch {
    return null;
  }
}

export async function biometricsAvailable(): Promise<boolean> {
  const module = localAuth();
  if (!module) return false;
  try {
    const hardware = await module.hasHardwareAsync();
    if (!hardware) return false;
    return await module.isEnrolledAsync();
  } catch {
    return false;
  }
}

export async function authenticateBiometric(): Promise<boolean> {
  const module = localAuth();
  if (!module) return false;
  try {
    const result = await module.authenticateAsync({
      promptMessage: 'Desbloquear o VITRACK',
      cancelLabel: 'Usar PIN',
      disableDeviceFallback: false,
    });
    return !!result?.success;
  } catch {
    return false;
  }
}
