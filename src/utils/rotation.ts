/**
 * Rotação de locais de aplicação: ciclo ativo, ordem e sugestão.
 * Funções puras; o ciclo fica em settings (`rotationCycle`, lista de ids).
 */

export const ALL_FRONT_SITE_IDS = [
  'abdomen_left',
  'abdomen_right',
  'thigh_left',
  'thigh_right',
  'arm_left',
  'arm_right',
] as const;

/** Locais de costas só entram se o catálogo do medicamento listar. */
export const BACK_SITE_IDS = ['back_left', 'back_right'] as const;

export interface SiteUsage {
  id: string;
  count: number;
  lastUsed?: number | null;
}

/**
 * Resolve o ciclo ativo: ordem salva filtrada pelos locais permitidos; se não
 * houver ciclo salvo, usa os permitidos na ordem padrão. Se o ciclo salvo
 * ficar vazio após o filtro, cai na ordem padrão.
 */
export function resolveRotationCycle(allowedIds: string[], storedCycle?: string[] | null): string[] {
  const allowed = Array.from(new Set(allowedIds.filter(Boolean)));
  const stored = Array.isArray(storedCycle) ? storedCycle.filter((id) => allowed.includes(id)) : [];
  const uniqueStored = Array.from(new Set(stored));
  if (uniqueStored.length > 0) return uniqueStored;
  return allowed;
}

/** Ordena os locais da tela conforme o ciclo salvo. */
export function sortSitesByCycle<T extends { id: string }>(sites: T[], cycle: string[]): T[] {
  const order = new Map(cycle.map((id, index) => [id, index]));
  return [...sites].sort((a, b) => {
    const ai = order.has(a.id) ? (order.get(a.id) as number) : Number.MAX_SAFE_INTEGER;
    const bi = order.has(b.id) ? (order.get(b.id) as number) : Number.MAX_SAFE_INTEGER;
    return ai - bi;
  });
}

/**
 * Próximo local sugerido: entre os locais ativos, o de menor uso; nunca usados
 * primeiro; empate respeita a ordem do ciclo.
 */
export function recommendedSiteId(cycle: string[], usages: SiteUsage[]): string | null {
  if (cycle.length === 0) return null;
  const byId = new Map(usages.map((usage) => [usage.id, usage]));
  let best = cycle[0];
  let bestCount = Number.POSITIVE_INFINITY;
  let bestLast = Number.POSITIVE_INFINITY;
  for (const id of cycle) {
    const usage = byId.get(id);
    const count = usage?.count ?? 0;
    const last = usage?.lastUsed ?? 0;
    if (count < bestCount || (count === bestCount && last < bestLast)) {
      best = id;
      bestCount = count;
      bestLast = last;
    }
  }
  return best;
}

/** Ciclo completo começando pelo local recomendado (próxima rotação sugerida). */
export function rotationQueue(cycle: string[], recommendedId: string | null): string[] {
  if (cycle.length === 0) return [];
  const index = recommendedId ? cycle.indexOf(recommendedId) : -1;
  if (index <= 0) return [...cycle];
  return [...cycle.slice(index), ...cycle.slice(0, index)];
}

/** Move um item de posição no ciclo (delta -1 sobe, +1 desce). */
export function moveInCycle(cycle: string[], id: string, delta: number): string[] {
  const index = cycle.indexOf(id);
  if (index < 0) return cycle;
  const target = Math.max(0, Math.min(cycle.length - 1, index + delta));
  if (target === index) return cycle;
  const next = [...cycle];
  next.splice(index, 1);
  next.splice(target, 0, id);
  return next;
}

/** Remove (desativa) ou adiciona (ativa) um local mantendo a ordem. */
export function toggleInCycle(cycle: string[], id: string, allowedCanonical: string[]): string[] {
  if (cycle.includes(id)) return cycle.filter((item) => item !== id);
  return [...cycle, id];
}

/** Nome amigável de reação no local da injeção (detecta o efeito pelo nome). */
export function isInjectionSiteReaction(name: string | null | undefined): boolean {
  const text = String(name ?? '').toLowerCase();
  return /rea[cç][aã]o/.test(text) && /(local|inje)/.test(text);
}

/** Conta reações no local por id de local, a partir de efeitos ligados a injeções. */
export function reactionsBySite(
  sideEffects: { name: string; injectionId?: string | null }[],
  injectionSiteById: Map<string, string | null | undefined>
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const effect of sideEffects) {
    if (!effect.injectionId || !isInjectionSiteReaction(effect.name)) continue;
    const site = injectionSiteById.get(effect.injectionId);
    if (!site) continue;
    counts[site] = (counts[site] ?? 0) + 1;
  }
  return counts;
}
