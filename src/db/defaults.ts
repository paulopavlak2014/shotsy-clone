/** Valores padrão das configurações — fonte única de verdade. */
export const DEFAULT_SETTINGS = {
  injectionReminderEnabled: true,
  injectionReminderTime: '09:00',
  injectionReminderBefore: 30, // minutos de antecedência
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
} as const;

export type SettingsMap = Record<string, any>;

export function inferSettingType(value: unknown): 'string' | 'number' | 'boolean' | 'json' {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value) || (typeof value === 'object' && value !== null)) return 'json';
  return 'string';
}

export function serializeSetting(value: unknown, type: 'string' | 'number' | 'boolean' | 'json'): string {
  return type === 'json' ? JSON.stringify(value) : String(value);
}

/**
 * INSERTs que recriam as configurações padrão.
 * Compartilhado entre a resetagem nativa e a web.
 */
export function defaultSettingsRows(): { key: string; value: string; type: string }[] {
  return Object.entries(DEFAULT_SETTINGS).map(([key, value]) => {
    const type = inferSettingType(value);
    return { key, value: serializeSetting(value, type), type };
  });
}
