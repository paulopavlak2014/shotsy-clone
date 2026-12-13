import { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { useLocalSearchParams, usePathname, Redirect, Slot } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { themed } from '@/theme';

/**
 * Layout do painel administrativo.
 *
 * A tela de login (`/admin`) fica livre; todas as demais exigem token.
 * Em web a autenticação usa cookie via API, no mobile usa expo-secure-store.
 */
export default function AdminLayout() {
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const params = useLocalSearchParams();
  const pathname = usePathname();

  const isLoginPage = pathname.replace(/\/+$/, '') === '/admin';

  useEffect(() => {
    let cancelled = false;

    const checkAuth = async () => {
      let valid = false;

      if (Platform.OS === 'web') {
        try {
          const res = await fetch('/admin/api/me', { credentials: 'include' });
          if (res.ok) {
            valid = true;
          } else if (params.token) {
            // Try token from URL (for direct links)
            const loginRes = await fetch('/admin/api/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: params.token }),
              credentials: 'include',
            });
            valid = loginRes.ok;
          }
        } catch {
          valid = false;
        }
      } else {
        try {
          const token = await SecureStore.getItemAsync('admin_token');
          valid = !!token;
        } catch {
          valid = false;
        }
      }

      if (!cancelled) {
        setAuthed(valid);
        setChecking(false);
      }
    };

    checkAuth();
    return () => {
      cancelled = true;
    };
  }, [params.token]);

  if (checking) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#16a34a" />
      </View>
    );
  }

  if (!authed && !isLoginPage) {
    return <Redirect href="/admin" />;
  }

  return <Slot />;
}

const styles = themed({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});