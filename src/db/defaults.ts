/** Valores padrão das configurações — fonte única de verdade. */
export const DEFAULT_SETTINGS = {
  // Lembretes locais (agendados no aparelho; na web não disparam).
  injectionReminderEnabled: true,
  injectionReminderTime: '09:00',
  /** Tempo do botão "Adiar" nas notificações: 30, 60 (1 h) ou 120 (2 h) minutos. */
  snoozeMinutes: 60,
  waterReminderEnabled: false,
  waterReminderTimes: ['10:00'],
  pressureReminderEnabled: false,
  pressureReminderTimes: ['08:00'],
  glucoseReminderEnabled: false,
  glucoseReminderTimes: ['08:00'],
  stockReminderEnabled: false,
  stockReminderTime: '09:00',
  /** Avisar quando restarem esta quantidade de doses (1 a 30; padrão 2). */
  stockReminderDoses: 2,
  theme: 'system', // 'light' | 'dark' | 'system'
  // Meta de peso (opcionais): kg e data-alvo em ms.
  weightGoalKg: null,
  weightGoalDate: null,
  /** Registro de peso escolhido manualmente como refer?ncia ('' = autom?tico). */
  weightReferenceId: '',
  /** Toler?ncia de ades?o: dias ap?s o dia agendado (0 a 14). */
  adherenceToleranceDays: 2,
  /**
   * Faixas de referência pessoais dos vitais — já ativas por padrão com
   * valores informativos baseados no Ministério da Saúde:
   * pressão: normal ≤120/80, pré-hipertensão 121–139/81–89, hipertensão ≥140/90;
   * glicemia: hipoglicemia <70, alvo pós-prandial/aleatória <180 mg/dL (PCDT DM2).
   * São apenas referências editáveis pelo usuário; não é diagnóstico.
   */
  vitalRangesEnabled: true,
  pressureSystolicMin: 100,
  pressureSystolicMax: 140,
  pressureDiastolicMin: 60,
  pressureDiastolicMax: 90,
  glucoseMin: 70,
  glucoseMax: 180,
  /** Metas diarias opcionais (0 = sem meta). */
  dailyWaterGoalMl: 2000,
  dailyProteinGoalG: 0,
  dailyCalorieGoalKcal: 0,
  /** Backup automatico periodico (JSON baixado no aparelho). */
  autoBackupEnabled: false,
  autoBackupIntervalDays: 7,
  lastAutoBackupAt: 0,
  /** Aviso discreto ao desbloquear uma conquista (sem som nem vibração). */
  achievementsNotificationsEnabled: true,
  /** Widget Android: oculta o nome do medicamento (mostra "Próxima aplicação"). */
  widgetHideMedicationName: true,
  /** Unidade de exibição das medidas (os valores são sempre salvos em cm). */
  measurementUnit: 'cm',
  /** Medidas acompanhadas na tela Medidas. */
  trackedMeasurements: ['waist', 'hip', 'abdomen', 'chest', 'arm', 'thigh', 'neck'],
  autoBackupIncludePhotos: false,
  weeklyWeightReminderEnabled: false,
  weeklyWeightReminderTime: '09:00',
  weeklyMeasuresReminderEnabled: false,
  weeklyMeasuresReminderTime: '09:30',
  /** Estoque: dias de antecedencia do aviso de validade e N proximas doses cobertas. */
  expiryAlertDays: 30,
  lowStockUpcomingDoses: 3,
  // Segurança local (nunca sai do dispositivo).
  securityLockEnabled: false,
  securityPinHash: '',
  securityBiometricEnabled: false,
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
