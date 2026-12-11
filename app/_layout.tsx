import { Stack } from 'expo-router';
import { Providers } from '@/providers';
import { useEffect, useState } from 'react';
import { initDatabase } from '@/db';

export default function RootLayout() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    initDatabase()
      .then(() => setReady(true))
      .catch((error) => {
        console.error('Database init failed:', error);
        setReady(true);
      });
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
      </Stack>
    </Providers>
  );
}
