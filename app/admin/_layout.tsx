import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, usePathname, Redirect, Slot, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { themed } from '@/theme';

/**
 * Layout do painel administrativo.
 *
 * A tela de login (`/admin`) fica livre; as demais exigem sessão.
 * O painel é web-only: no app nativo os dados ficam no dispositivo e não há
 * conta de usuário no servidor.
 */
export default function AdminLayout() {
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const params = useLocalSearchParams();
  const pathname = usePathname();
  const router = useRouter();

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
            const loginRes = await fetch('/admin/api/login', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-client': 'web',
              },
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

  const handleLogout = async () => {
    try {
      await fetch('/admin/api/logout', {
        method: 'POST',
        headers: { 'x-requested-with': 'shotsy-admin' },
        credentials: 'include',
      });
    } catch {
      // mesmo se falhar, volta para o login
    }
    router.replace('/admin');
  };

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

  const showBar = Platform.OS === 'web' && authed && !isLoginPage;

  return (
    <View style={styles.shell}>
      {showBar && (
        <View style={styles.topbar}>
          <Text style={styles.brand}>Shotsy Admin</Text>
          <Pressable onPress={handleLogout} accessibilityRole="button" hitSlop={10}>
            <Text style={styles.logout}>Sair</Text>
          </Pressable>
        </View>
      )}
      <View style={styles.content}>
        <Slot />
      </View>
    </View>
  );
}

const styles = themed({
  shell: { flex: 1 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e4e4e7',
    backgroundColor: '#fff',
  },
  brand: { fontSize: 15, fontWeight: '700', color: '#18181b' },
  logout: { fontSize: 14, fontWeight: '600', color: '#ef4444' },
  content: { flex: 1 },
});
