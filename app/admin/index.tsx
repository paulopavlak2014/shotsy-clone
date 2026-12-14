import { useEffect, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Button, AppIcon } from '@/components/ui';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { themed, useTheme } from '@/theme';

export default function AdminLogin() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const params = useLocalSearchParams();
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [exchangingToken, setExchangingToken] = useState(false);

  // Token vindo por URL (link direto): troca por sessão e entra no painel.
  useEffect(() => {
    const token = typeof params.token === 'string' ? params.token : undefined;
    if (!token) return;

    let cancelled = false;
    setExchangingToken(true);

    (async () => {
      try {
        const res = await fetch('/admin/api/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-client': Platform.OS === 'web' ? 'web' : 'native',
          },
          body: JSON.stringify({ token }),
          credentials: 'include',
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (res.ok && data.success) {
          if (Platform.OS !== 'web' && data.token) {
            await SecureStore.setItemAsync('admin_token', data.token);
          }
          router.replace('/admin/dashboard');
          return;
        }
        setError('Link de acesso inválido ou expirado.');
      } catch {
        if (!cancelled) setError('Não foi possível autenticar pelo link.');
      } finally {
        if (!cancelled) setExchangingToken(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.token]);

  const handleLogin = async () => {
    if (!password) {
      setError('Digite a senha');
      return;
    }
    setLoading(true);
    setError('');

    try {
      const res = await fetch('/admin/api/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client': Platform.OS === 'web' ? 'web' : 'native',
        },
        body: JSON.stringify({ password }),
        credentials: 'include',
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        // Store token for mobile
        if (Platform.OS !== 'web' && data.token) {
          await SecureStore.setItemAsync('admin_token', data.token);
        }
        router.replace('/admin/dashboard');
      } else {
        setError(data.error || 'Senha incorreta');
      }
    } catch {
      setError('Erro de conexão. Verifique se o servidor está rodando.');
    } finally {
      setLoading(false);
    }
  };

  // Troca de token em andamento (link direto)
  if (exchangingToken) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#16a34a" />
        <Text style={styles.loadingText}>Autenticando...</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.logoContainer}>
          <AppIcon name="shield-checkmark" size={44} color="#16a34a" />
          <Text style={styles.title}>Shotsy Admin</Text>
          <Text style={styles.subtitle}>Painel de administração</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Senha de administrador</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={handleLogin}
          />
          {error && <Text style={styles.error}>{error}</Text>}

          <Button
            onPress={handleLogin}
            disabled={loading}
            fullWidth
            style={styles.button}
          >
            {loading ? 'Entrando...' : 'Acessar Painel'}
          </Button>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            Acesso restrito a administradores do sistema.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = themed({
  container: { flex: 1, backgroundColor: '#f2f5f9', justifyContent: 'center', padding: 24 },
  scrollContent: { flexGrow: 1, justifyContent: 'center' },
  logoContainer: { alignItems: 'center', marginBottom: 32 },
  logo: { fontSize: 64, marginBottom: 8 },
  title: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  subtitle: { fontSize: 16, color: '#71717a', marginTop: 4 },
  form: { width: '100%', maxWidth: 400, alignSelf: 'center' },
  label: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e4e9f0',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#18181b',
  },
  error: { color: '#ef4444', fontSize: 14, marginTop: 8, marginBottom: 16 },
  button: { marginTop: 8 },
  footer: { marginTop: 32, alignItems: 'center' },
  footerText: { fontSize: 12, color: '#a1a1aa' },
  loadingText: { marginTop: 16, fontSize: 16, color: '#71717a' },
});