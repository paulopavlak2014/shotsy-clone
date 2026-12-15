/**
 * Estoque e custo — funções puras.
 * Sem marcas: trabalha com “item de estoque” de um tratamento.
 */

export const LOW_STOCK_THRESHOLD = 2;
export const EXPIRY_WARNING_DAYS = 30;

const DAY = 24 * 60 * 60 * 1000;

export interface InventoryItemLike {
  id: string;
  dosesTotal?: number | null;
  dosesRemaining: number;
  expiryDate?: number | null;
  price?: number | null;
  purchaseDate: number;
}

export interface InventoryWarning {
  itemId: string;
  kind: 'low-stock' | 'expiring' | 'expired';
  message: string;
}

/** Custo por dose (preço total ÷ doses compradas). Null se não houver dados. */
export function costPerDose(item: InventoryItemLike): number | null {
  if (item.dosesTotal == null || item.price == null) return null;
  const total = Number(item.dosesTotal);
  const price = Number(item.price);
  if (!Number.isFinite(total) || total <= 0) return null;
  if (!Number.isFinite(price) || price < 0) return null;
  return Math.round((price / total) * 100) / 100;
}

/** Gasto total registrado no estoque. */
export function totalSpent(items: InventoryItemLike[]): number {
  const sum = items.reduce((acc, item) => {
    const price = Number(item.price);
    return acc + (Number.isFinite(price) && price > 0 ? price : 0);
  }, 0);
  return Math.round(sum * 100) / 100;
}

/** Doses disponíveis somadas. */
export function totalDoses(items: InventoryItemLike[]): number {
  return items.reduce(
    (acc, item) => acc + (Number.isFinite(item.dosesRemaining) ? Math.max(0, item.dosesRemaining) : 0),
    0
  );
}

/**
 * Avisos de reposição: 2 doses ou menos e validade em até 30 dias.
 * `expired` tem prioridade sobre `expiring` para o mesmo item.
 */
export function inventoryWarnings(
  items: InventoryItemLike[],
  now = Date.now()
): InventoryWarning[] {
  const warnings: InventoryWarning[] = [];

  for (const item of items) {
    const remaining = Number(item.dosesRemaining);
    if (Number.isFinite(remaining) && remaining >= 0 && remaining <= LOW_STOCK_THRESHOLD) {
      warnings.push({
        itemId: item.id,
        kind: 'low-stock',
        message:
          remaining <= 0
            ? 'Estoque zerado para este tratamento.'
            : `Restam ${remaining} dose(s) no estoque.`,
      });
    }

    const expiry = Number(item.expiryDate);
    if (Number.isFinite(expiry) && expiry > 0) {
      if (expiry < now) {
        warnings.push({
          itemId: item.id,
          kind: 'expired',
          message: 'Item de estoque vencido. Confira a validade antes de usar.',
        });
      } else if (expiry - now <= EXPIRY_WARNING_DAYS * DAY) {
        const days = Math.ceil((expiry - now) / DAY);
        warnings.push({
          itemId: item.id,
          kind: 'expiring',
          message: `Validade em ${days} dia(s).`,
        });
      }
    }
  }

  return warnings;
}

/**
 * Item que deve ser descontado ao registrar uma aplicação:
 * o mais antigo (por compra) que ainda tenha dose disponível.
 */
export function pickItemToDecrement(items: InventoryItemLike[]): InventoryItemLike | null {
  const available = items
    .filter((item) => Number.isFinite(item.dosesRemaining) && item.dosesRemaining > 0)
    .sort((a, b) => a.purchaseDate - b.purchaseDate);
  return available[0] ?? null;
}

/**
 * Item que deve receber uma dose de volta (ex.: exclus?o de uma aplica??o j?
 * registrada). Prefere o item mais recente que ainda tenha espa?o em rela??o
 * ao total comprado; sem total definido, usa o mais recente.
 */
export function pickItemToRestore(items: InventoryItemLike[]): InventoryItemLike | null {
  const valid = items.filter((item) => Number.isFinite(item.dosesRemaining));
  const withRoom = valid
    .filter(
      (item) =>
        item.dosesTotal == null ||
        !Number.isFinite(item.dosesTotal) ||
        item.dosesRemaining < (item.dosesTotal as number)
    )
    .sort((a, b) => b.purchaseDate - a.purchaseDate);
  if (withRoom[0]) return withRoom[0];
  return valid.sort((a, b) => b.purchaseDate - a.purchaseDate)[0] ?? null;
}
