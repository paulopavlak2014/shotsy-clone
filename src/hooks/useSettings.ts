import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { db, resetDatabase } from '@/db';
import { settings, eq } from '@/db/schema';
import { DEFAULT_SETTINGS } from '@/db/defaults';
import { refreshWidgets } from '@/widgets/widgetUpdater';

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
    // Atualiza o cache antes da gravação: campos controlados pelas configurações
    // (ex.: faixas de pressão/glicemia em Ajustes) refletem o valor na hora,
    // sem "voltar" para o valor antigo enquanto a mutação termina.
    onMutate: async ({ key, value, type }) => {
      const t = type || inferType(value);
      const decoded =
        t === 'json' ? value : t === 'number' ? Number(value) : t === 'boolean' ? Boolean(value) : String(value);
      await queryClient.cancelQueries({ queryKey: ['settings'] });
      const previous = queryClient.getQueryData<Record<string, any>>(['settings']);
      const previousKey = queryClient.getQueryData(['settings', key]);
      queryClient.setQueryData<Record<string, any>>(['settings'], (old) =>
        old ? { ...old, [key]: decoded } : old
      );
      queryClient.setQueryData(['settings', key], decoded);
      return { previous, previousKey, key };
    },
    onError: (_error, _variables, context) => {
      if (!context) return;
      if (context.previous !== undefined) queryClient.setQueryData(['settings'], context.previous);
      queryClient.setQueryData(['settings', context.key], context.previousKey);
    },
    onSettled: (_, __, variables) => {
      queryClient.invalidateQueries({ queryKey: ['settings', variables.key] });
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      // Tema, privacidade do widget e meia-vida mudam o que os widgets mostram.
      if (
        variables.key === 'theme' ||
        variables.key === 'widgetHideMedicationName' ||
        variables.key.startsWith('halfLifeOverride:')
      ) {
        void refreshWidgets();
      }
    },
  });
}

/**
 * Zera o app: apaga o banco, recria catálogo/configurações padrão e limpa
 * todo o cache de consultas — sem isso as telas continuariam mostrando os
 * dados antigos depois do reset.
 */
export function useResetApp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await resetDatabase();
    },
    onSuccess: () => {
      queryClient.clear();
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