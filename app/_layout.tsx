import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, Text, ActivityIndicator, StyleSheet, Platform, Pressable } from 'react-native';
import { ThemeProvider as NavThemeProvider, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { Providers } from '@/providers';
import { ThemeProvider, useTheme } from '@/theme';
import { DialogHost, WebShell, ErrorBoundary, BrandMark } from '@/components/ui';
import { SecurityGate } from '@/components/security/SecurityGate';
import { AutoBackup } from '@/components/AutoBackup';
import { NotificationResponseHandler } from '@/components/NotificationResponseHandler';
import { AchievementToast } from '@/components/AchievementToast';
import { WidgetSync } from '@/components/WidgetSync';
import { useEffect, useState } from 'react';
import { initDatabase } from '@/db';
import { initNotificationsHandler } from '@/services/notifications';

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
          <Stack.Screen name="daily-log" />
          <Stack.Screen name="inventory" />
          <Stack.Screen name="food" />
          <Stack.Screen name="body-measurements" />
          <Stack.Screen name="measurements" />
          <Stack.Screen name="achievements" />
          <Stack.Screen name="admin" />
        </Stack>
      </WebShell>
      <DialogHost />
      <AutoBackup />
      <NotificationResponseHandler />
      <AchievementToast />
      <WidgetSync />
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);

  useEffect(() => {
    // Em release, um erro JS fatal encerra o processo no Android (o app
    // "fecha sozinho"). Aqui ele é registrado e mostrado numa tela amigável.
    if (Platform.OS === 'web') return;
    const errorUtils = (globalThis as any).ErrorUtils;
    if (!errorUtils?.setGlobalHandler) return;
    errorUtils.setGlobalHandler((fatal: any, isFatal?: boolean) => {
      console.error('[Shotsy] erro não tratado:', fatal);
      if (isFatal) {
        setFatalError(String(fatal?.message ?? fatal ?? 'Erro desconhecido'));
      }
    });
  }, []);

  useEffect(() => {
    initNotificationsHandler();
  }, []);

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
        <BrandMark height={64} />
        <ActivityIndicator size="large" color="#2e86eb" />
      </View>
    );
  }

  if (fatalError) {
    return (
      <View style={styles.splash}>
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>O app encontrou um erro</Text>
          <Text selectable style={styles.errorText}>{fatalError}</Text>
        </View>
        <Pressable style={styles.retryButton} onPress={() => setFatalError(null)} accessibilityRole="button">
          <Text style={styles.retryText}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Providers>
      <ErrorBoundary>
        {error ? (
          <View style={styles.splash}>
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>Não foi possível abrir o banco</Text>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          </View>
        ) : null}
        <ThemeProvider>
          <SecurityGate>
            <AppShell />
          </SecurityGate>
        </ThemeProvider>
      </ErrorBoundary>
    </Providers>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f4f5f7', padding: 24, gap: 16 },
  errorCard: { backgroundColor: '#fef2f2', borderColor: '#fecaca', borderWidth: 1, borderRadius: 12, padding: 16, gap: 6, maxWidth: 520 },
  errorTitle: { fontSize: 15, fontWeight: '700', color: '#991b1b' },
  errorText: { fontSize: 13, color: '#7f1d1d' },
  retryButton: { backgroundColor: '#2e86eb', borderRadius: 10, paddingHorizontal: 20, paddingVertical: 12 },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
