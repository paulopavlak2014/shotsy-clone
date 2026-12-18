import { useEffect, useState } from 'react';
import { AppState, Platform, Text, View } from 'react-native';
import { Button, Input, BrandMark } from '@/components/ui';
import { useSettings } from '@/hooks';
import { authenticateBiometric, biometricsAvailable } from '@/services/biometrics';
import { verifyPin } from '@/utils/pin';
import { themed } from '@/theme';

/**
 * Bloqueio local por PIN (opcional) com biometria quando disponível.
 * Bloqueia ao abrir e ao voltar do segundo plano. Nada é enviado ao servidor.
 */
export function SecurityGate({ children }: { children: React.ReactNode }) {
  const { data: settings } = useSettings();

  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);

  const lockEnabled = settings?.securityLockEnabled === true;
  const bioEnabled = settings?.securityBiometricEnabled === true;
  const pinHash = typeof settings?.securityPinHash === 'string' ? settings.securityPinHash : '';

  useEffect(() => {
    setUnlocked(!lockEnabled);
  }, [lockEnabled]);

  useEffect(() => {
    if (settings === undefined) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (!lockEnabled) return;
      if (state === 'background' || state === 'inactive') {
        setUnlocked(false);
        setPin('');
        setError('');
      }
    });
    return () => subscription.remove();
  }, [settings, lockEnabled]);

  useEffect(() => {
    let cancelled = false;
    if (lockEnabled && bioEnabled && Platform.OS !== 'web') {
      biometricsAvailable().then((available) => {
        if (!cancelled) setBioAvailable(available);
      });
    } else {
      setBioAvailable(false);
    }
    return () => {
      cancelled = true;
    };
  }, [lockEnabled, bioEnabled]);

  // Mantém o app montado por baixo do bloqueio: assim a tela e a navegação
  // sobrevivem ao desbloqueio (antes o app reiniciava no Início).
  const tryUnlock = (value: string) => {
    if (verifyPin(value, pinHash)) {
      setUnlocked(true);
      setPin('');
      setError('');
    } else {
      setError('PIN incorreto.');
      setPin('');
    }
  };

  const tryBiometric = async () => {
    const ok = await authenticateBiometric();
    if (ok) {
      setUnlocked(true);
      setError('');
    } else {
      setError('Biometria não reconhecida. Use o PIN.');
    }
  };

  const locked = lockEnabled && !unlocked;

  const lockCard = (
    <View style={styles.card}>
      <View style={styles.lockLogo}>
        <BrandMark height={56} />
      </View>
      <Text style={styles.title}>VITRACK bloqueado</Text>
      <Text style={styles.subtitle}>Seus dados continuam só neste dispositivo.</Text>

      <Input
        label="PIN"
        value={pin}
        onChangeText={(value) => {
          const digits = value.replace(/\D/g, '').slice(0, 8);
          setPin(digits);
          if (error) setError('');
        }}
        placeholder="••••"
        secureTextEntry
        keyboardType="numeric"
        autoFocus
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {bioEnabled && bioAvailable && (
        <Button variant="outline" fullWidth onPress={tryBiometric}>
          Usar biometria
        </Button>
      )}

      <Button variant="primary" fullWidth onPress={() => tryUnlock(pin)}>
        Desbloquear
      </Button>

      <Text style={styles.note}>Esqueceu o PIN? Só é possível redefinir reinstalando o app.</Text>
    </View>
  );

  return (
    <View style={styles.shell}>
      {children}
      {(settings === undefined || locked) && (
        <View style={styles.overlay}>
          {settings === undefined ? (
            <>
              <BrandMark height={62} />
              <Text style={styles.splashText}>Carregando…</Text>
            </>
          ) : (
            lockCard
          )}
        </View>
      )}
    </View>
  );
}

const styles = themed({
  shell: { flex: 1 },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2000,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
    backgroundColor: '#f4f5f7',
  },
  lockLogo: { alignItems: 'center', marginBottom: 4 },
  splashText: { color: '#6b7a90' },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#f2f5f9',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    padding: 24,
    gap: 12,
  },
  icon: { fontSize: 40, textAlign: 'center' },
  title: { fontSize: 20, fontWeight: '800', color: '#18181b', textAlign: 'center' },
  subtitle: { fontSize: 13, color: '#71717a', textAlign: 'center', marginBottom: 4 },
  error: { fontSize: 12.5, color: '#ef4444', fontWeight: '600' },
  note: { fontSize: 11, color: '#71717a', textAlign: 'center', lineHeight: 15 },
});
