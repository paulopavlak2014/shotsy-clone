import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { ThemeProvider as NavThemeProvider, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { Providers } from '@/providers';
import { ThemeProvider, useTheme } from '@/theme';
import { DialogHost, WebShell } from '@/components/ui';
import { useEffect, useState } from 'react';
import { initDatabase } from '@/db';

function AppShell() {
  const { isDark, colors } = useTheme();

  // O React Navigation tem tema próprio (claro por padrão) e pinta o fundo das
  // telas por baixo do nosso. Sem alinhar os dois, sobrava fundo branco no escuro.
  const base = isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };

  return (
    <NavThemeProvider value={navTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <WebShell>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="injection/[id]" />
          <Stack.Screen name="dose-planner" />
          <Stack.Screen name="injection-sites" />
          <Stack.Screen name="admin" />
        </Stack>
      </WebShell>
      <DialogHost />
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    initDatabase()
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch((e) => {
        console.error('Database init failed:', e);
        // Segue com o app: as telas mostram estados vazios em vez de travar.
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Falha ao abrir o banco de dados');
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color="#16a34a" />
      </View>
    );
  }

  return (
    <Providers>
      {error ? (
        <View style={styles.splash}>
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Não foi possível abrir o banco</Text>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        </View>
      ) : null}
      <ThemeProvider>
        <AppShell />
      </ThemeProvider>
    </Providers>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fafafa', padding: 24 },
  errorCard: { backgroundColor: '#fef2f2', borderColor: '#fecaca', borderWidth: 1, borderRadius: 12, padding: 16, gap: 6 },
  errorTitle: { fontSize: 15, fontWeight: '700', color: '#991b1b' },
  errorText: { fontSize: 13, color: '#7f1d1d' },
});
