/**
 * Backup automático periódico e armazenamento persistente (web).
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const AUTO_BACKUP_INTERVAL_DAYS = [7, 15, 30] as const;

export interface AutoBackupConfig {
  enabled?: boolean | null;
  intervalDays?: number | null;
  lastAt?: number | null;
}

/** true quando o backup automático está ligado e já passou do intervalo. */
export function shouldRunAutoBackup(config: AutoBackupConfig, now = Date.now()): boolean {
  if (!config.enabled) return false;
  const interval = Number(config.intervalDays);
  const days = Number.isFinite(interval) && interval > 0 ? interval : 7;
  const last = Number(config.lastAt);
  if (!Number.isFinite(last) || last <= 0) return true;
  return now - last >= days * DAY_MS;
}

export function backupFileName(now = Date.now()): string {
  return `shotsy-backup-automatico-${new Date(now).toISOString().slice(0, 10)}.json`;
}

export type PersistResult = 'granted' | 'denied' | 'unsupported';

/** Solicita armazenamento persistente no navegador (navigator.storage.persist). */
export async function requestPersistentStorage(): Promise<PersistResult> {
  try {
    const storage =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { storage?: { persist?: () => Promise<boolean>; persisted?: () => Promise<boolean>; estimate?: () => Promise<{ usage?: number; quota?: number }> } }).storage
        : undefined;
    if (!storage || typeof storage.persist !== 'function') return 'unsupported';
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return 'granted';
    const ok = await storage.persist();
    return ok ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

/** Estado atual do armazenamento persistente, sem solicitar. */
export async function persistentStorageStatus(): Promise<PersistResult> {
  try {
    const storage =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { storage?: { persisted?: () => Promise<boolean> } }).storage
        : undefined;
    if (!storage || typeof storage.persisted !== 'function') return 'unsupported';
    return (await storage.persisted()) ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}
