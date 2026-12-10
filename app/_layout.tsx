import { Stack } from 'expo-router';
import { Providers } from '@/src/providers';
import { useEffect } from 'react';
import { db, initDatabase } from '@/src/db';

export default function RootLayout() {
  const [ready, setReady] = useEffect(() => {
    initDatabase().then(() => setReady(true)).catch(console.error);
  }, []);

  if (!ready) {
    return null;
  }

  return (
    <Providers>
      <Stack
        screenOptions={{
          headerShown: false,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="injection/[id]" />
        <Stack.Screen name="dose-planner" />
        <Stack.Screen name="injection-sites" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="admin/*" />
      </Stack>
    </Providers>
  );
}