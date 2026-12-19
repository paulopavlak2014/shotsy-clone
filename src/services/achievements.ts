import type { QueryClient } from '@tanstack/react-query';
import { db } from '@/db';
import { achievements, dailyLogs, eq, injections, settings, weightEntries } from '@/db/schema';
import { normalizeToleranceDays } from '@/utils/adherence';
import { computeDerivedAchievements, type AchievementKey } from '@/utils/achievements';

type UnlockedListener = (keys: AchievementKey[]) => void;

const listeners = new Set<UnlockedListener>();
let notificationsSuppressed = false;

/** Assina os desbloqueios novos para exibir o aviso discreto (sem som/vibração). */
export function subscribeAchievementUnlocked(listener: UnlockedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Durante restauração de backup não dispara vários avisos em sequência. */
export function setAchievementNotificationsSuppressed(value: boolean): void {
  notificationsSuppressed = value;
}

function emitUnlocked(keys: AchievementKey[]) {
  if (notificationsSuppressed || keys.length === 0) return;
  for (const listener of listeners) {
    try {
      listener(keys);
    } catch {
      // um listener com erro nunca impede o restante do app
    }
  }
}

function readToleranceDays(): number | undefined {
  const row = db
    .select()
    .from(settings)
    .where(eq(settings.key, 'adherenceToleranceDays'))
    .get();
  if (!row) return undefined;
  return normalizeToleranceDays(Number(row.value));
}

export interface SyncAchievementsResult {
  newlyUnlocked: AchievementKey[];
  unlocked: number;
}

/**
 * Recalcula os marcos a partir dos registros existentes e grava somente as
 * chaves ainda ausentes na tabela `achievements` (com a data histórica em que
 * foram atingidas). Nunca remove conquistas já desbloqueadas.
 */
export async function syncAchievements(options: { notify?: boolean; now?: number } = {}): Promise<SyncAchievementsResult> {
  const toleranceDays = readToleranceDays();
  const allInjections = db.select().from(injections).all();
  const allWeights = db.select().from(weightEntries).all();
  const allDailyLogs = db.select().from(dailyLogs).all();
  const derived = computeDerivedAchievements({
    injections: allInjections,
    weights: allWeights,
    dailyLogs: allDailyLogs,
    toleranceDays,
    now: options.now,
  });

  const existing = db.select().from(achievements).all();
  const existingKeys = new Set(existing.map((row) => row.key));
  const newlyUnlocked: AchievementKey[] = [];

  for (const item of derived) {
    if (existingKeys.has(item.key)) continue;
    try {
      db.insert(achievements)
        .values({ id: item.key, key: item.key, unlockedAt: item.unlockedAt })
        .run();
      existingKeys.add(item.key);
      newlyUnlocked.push(item.key);
    } catch (error) {
      // Corrida ou chave já existente: mantém a data original.
      console.warn('[Shotsy] não foi possível salvar a conquista:', item.key, error);
    }
  }

  if (options.notify) emitUnlocked(newlyUnlocked);
  return { newlyUnlocked, unlocked: existingKeys.size };
}

/**
 * Recalcula em segundo plano após registrar dose, peso, medida ou diário.
 * Invalida a consulta de conquistas sem bloquear a ação principal.
 */
export function refreshAchievements(
  queryClient: QueryClient,
  options: { notify?: boolean; now?: number } = {}
): Promise<SyncAchievementsResult> {
  return syncAchievements(options)
    .then((result) => {
      queryClient.invalidateQueries({ queryKey: ['achievements'] });
      return result;
    })
    .catch((error) => {
      console.warn('[Shotsy] falha ao recalcular conquistas:', error);
      return { newlyUnlocked: [], unlocked: 0 };
    });
}
