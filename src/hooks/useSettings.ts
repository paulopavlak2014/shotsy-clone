import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { settings, eq } from '@/db/schema';

const DEFAULT_SETTINGS = {
  injectionReminderEnabled: true,
  injectionReminderTime: '09:00',
  injectionReminderBefore: 30, // minutes before
  doseChangeReminderEnabled: true,
  refillReminderEnabled: true,
  refillReminderDays: 7,
  weightReminderEnabled: false,
  weightReminderFrequency: 'weekly',
  theme: 'system', // 'light' | 'dark' | 'system'
  language: 'pt-BR',
  units: 'metric', // 'metric' | 'imperial'
  dataExportFormat: 'json',
  biometricAuth: false,
  backupEnabled: false,
  backupFrequency: 'daily',
};

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const rows = db.select().from(settings).all();
      const result = { ...DEFAULT_SETTINGS };
      rows.forEach(row => {
        try {
          result[row.key as keyof typeof result] = row.type === 'json' 
            ? JSON.parse(row.value) 
            : row.type === 'number'
            ? Number(row.value)
            : row.type === 'boolean'
            ? row.value === 'true'
            : row.value;
        } catch {
          result[row.key as keyof typeof result] = row.value;
        }
      });
      return result;
    },
  });
}

export function useSetting<T>(key: string, defaultValue: T) {
  return useQuery({
    queryKey: ['settings', key],
    queryFn: async () => {
      const row = db.select().from(settings).where(eq(settings.key, key)).get();
      if (!row) return defaultValue;
      try {
        if (row.type === 'json') return JSON.parse(row.value);
        if (row.type === 'number') return Number(row.value);
        if (row.type === 'boolean') return row.value === 'true';
        return row.value;
      } catch {
        return defaultValue;
      }
    },
  });
}

export function useUpdateSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, value, type }: { key: string; value: any; type?: 'string' | 'number' | 'boolean' | 'json' }) => {
      const t = type || (typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : Array.isArray(value) || typeof value === 'object' ? 'json' : 'string');
      const v = t === 'json' ? JSON.stringify(value) : String(value);
      return db.insert(settings).values({ key, value: v, type: t }).onConflictDoUpdate({
        target: settings.key,
        set: { value: v, type: t, updatedAt: Date.now() },
      }).run();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['settings', variables.key] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });
}

export function useResetSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      db.delete(settings).run();
      // Re-insert defaults
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        const type = typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'string';
        db.insert(settings).values({ key, value: type === 'json' ? JSON.stringify(value) : String(value), type }).run();
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });
}