import { useQuery } from '@tanstack/react-query';
import { db } from '@/db';
import { achievements } from '@/db/schema';
import { syncAchievements } from '@/services/achievements';
import { buildAchievementStates, sortAchievementStates, type AchievementState } from '@/utils/achievements';

/**
 * Lista de conquistas (desbloqueadas primeiro, com data; depois as pendentes).
 * Ao abrir, recalcula silenciosamente para contemplar dados antigos e backups.
 */
export function useAchievements() {
  return useQuery({
    queryKey: ['achievements'],
    queryFn: async (): Promise<AchievementState[]> => {
      try {
        await syncAchievements({ notify: false });
      } catch (error) {
        console.warn('[Shotsy] falha ao recalcular conquistas ao abrir:', error);
      }
      const rows = db.select().from(achievements).all();
      return sortAchievementStates(buildAchievementStates(rows));
    },
  });
}
