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
    queryFn: async (): Promise<Record<string, any>> => {
      const rows = db.select().from(settings).all();
      const result: Record<string, any> = { ...DEFAULT_SETTINGS };
      rows.forEach(row => {
        try {
          result[row.key] = row.type === 'json' 
            ? JSON.parse(row.value) 
            : row.type === 'number'
            ? Number(row.value)
            : row.type === 'boolean'
            ? row.value === 'true'
            : row.value;
        } catch {
          result[row.key] = row.value;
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

function inferType(value: unknown): 'string' | 'number' | 'boolean' | 'json' {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value) || (typeof value === 'object' && value !== null)) return 'json';
  return 'string';
}

function serialize(value: unknown, type: 'string' | 'number' | 'boolean' | 'json'): string {
  return type === 'json' ? JSON.stringify(value) : String(value);
}

export function useUpdateSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, value, type }: { key: string; value: any; type?: 'string' | 'number' | 'boolean' | 'json' }) => {
      const t = type || inferType(value);
      const v = serialize(value, t);
      return db.insert(settings).values({ key, value: v, type: t, updatedAt: Date.now() }).onConflictDoUpdate({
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
      const now = Date.now();
      db.delete(settings).run();
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        const t = inferType(value);
        db.insert(settings).values({ key, value: serialize(value, t), type: t, updatedAt: now }).run();
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });
}