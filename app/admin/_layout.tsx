import { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const params = useLocalSearchParams();

  useEffect(() => {
    const checkAuth = async () => {
      // On web, check cookie via API call
      if (process.env.EXPO_OS === 'web') {
        try {
          const res = await fetch('/admin/api/me', { credentials: 'include' });
          if (res.ok) {
            setAuthed(true);
          } else if (params.token) {
            // Try token from URL (for direct links)
            const loginRes = await fetch('/admin/api/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: params.token }),
              credentials: 'include',
            });
            if (loginRes.ok) setAuthed(true);
          }
        } catch {
          // Not authed
        }
      } else {
        // Mobile: check SecureStore
        const token = await SecureStore.getItemAsync('admin_token');
        if (token) setAuthed(true);
      }
      setChecking(false);
    };
    checkAuth();
  }, [params.token]);

  if (checking) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#16a34a" />
      </View>
    );
  }

  if (!authed) {
    // Redirect to login (handled by index.tsx)
    return null;
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});