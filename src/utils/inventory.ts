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
  doseAmount?: number | null;
  doseUnit?: string | null;
  archivedAt?: number | null;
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
  return items
    .filter((item) => item.archivedAt == null)
    .reduce(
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
  now = Date.now(),
  expiryWarningDays = EXPIRY_WARNING_DAYS
): InventoryWarning[] {
  const warnings: InventoryWarning[] = [];

  for (const item of items) {
    if (item.archivedAt != null) continue;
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
      } else if (expiry - now <= expiryWarningDays * DAY) {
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
  const available = items.filter(
    (item) => item.archivedAt == null && Number.isFinite(item.dosesRemaining) && item.dosesRemaining > 0
  );
  // Primeiro o lote com validade mais próxima; lotes sem validade vêm depois
  // e, em empate, o mais antigo por data de compra.
  available.sort((a, b) => {
    const aExp = Number(a.expiryDate);
    const bExp = Number(b.expiryDate);
    const aHas = Number.isFinite(aExp) && aExp > 0;
    const bHas = Number.isFinite(bExp) && bExp > 0;
    if (aHas && bHas && aExp !== bExp) return aExp - bExp;
    if (aHas !== bHas) return aHas ? -1 : 1;
    return a.purchaseDate - b.purchaseDate;
  });
  return available[0] ?? null;
}

/**
 * Item que deve receber uma dose de volta (ex.: exclus?o de uma aplica??o j?
 * registrada). Prefere o item mais recente que ainda tenha espa?o em rela??o
 * ao total comprado; sem total definido, usa o mais recente.
 */
export function pickItemToRestore(items: InventoryItemLike[]): InventoryItemLike | null {
  const valid = items.filter((item) => item.archivedAt == null && Number.isFinite(item.dosesRemaining));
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

export const STOCK_COVERAGE_WARNING_DAYS = 7;

export interface RestockAlert {
  kind: 'low-stock' | 'expiring' | 'expired' | 'refill-soon' | 'dosage';
  message: string;
  itemId?: string;
}

export interface RestockOptions {
  expiryDays?: number;
  /** Quantas próximas doses agendadas precisam estar cobertas pelo estoque. */
  upcomingDoses?: number;
  /** Horários das próximas doses agendadas (pendentes), em ordem crescente. */
  pendingTimes?: number[];
  /** Dose agendada + horário, para conferir dosagem por lote. */
  pendingDoses?: { scheduledAt: number; dose: number }[];
  doseUnit?: string | null;
  intervalDays?: number | null;
}

/**
 * Alertas de reabastecimento e validade ligados ao consumo:
 * - estoque zerado/baixo (<= 2 doses);
 * - validade vencida ou em ate 30 dias;
 * - cobertura curta: doses restantes x intervalo entre aplicacoes <= 7 dias
 *   (usando o intervalo do tratamento ativo).
 */
export function restockAlerts(
  items: InventoryItemLike[],
  intervalDays?: number | null,
  now = Date.now(),
  options: RestockOptions = {}
): RestockAlert[] {
  const alerts: RestockAlert[] = [];
  const seen = new Set<string>();
  const expiryDays = Number(options.expiryDays);
  const expiryWindow = Number.isFinite(expiryDays) && expiryDays > 0 ? expiryDays : EXPIRY_WARNING_DAYS;

  for (const warning of inventoryWarnings(items, now, expiryWindow)) {
    const key = `${warning.itemId}-${warning.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    alerts.push({ kind: warning.kind, message: warning.message, itemId: warning.itemId });
  }

  const total = totalDoses(items);
  const coverage = stockCoverage(items, options.pendingTimes ?? [], now, intervalDays ?? options.intervalDays ?? null);
  const upcomingN = Math.max(1, Math.round(Number(options.upcomingDoses) || 3));

  if (items.length > 0 && (total <= LOW_STOCK_THRESHOLD || coverage.missing > 0)) {
    if (coverage.pendingCount > 0 && total < Math.min(upcomingN, coverage.pendingCount)) {
      alerts.push({
        kind: 'refill-soon',
        message: `O estoque cobre ${total} das pr\u00f3ximas ${Math.min(upcomingN, coverage.pendingCount)} dose(s) agendada(s). Considere repor.`,
      });
    } else if (coverage.pendingCount === 0 && coverage.until != null) {
      alerts.push({
        kind: 'refill-soon',
        message: `O estoque dura at\u00e9 ~${new Date(coverage.until).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}. Considere repor.`,
      });
    }
  }
  if (coverage.until != null) {
    const dateText = new Date(coverage.until).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    alerts.push({ kind: 'low-stock', message: `Pelo consumo, o estoque dura at\u00e9 ~${dateText}.` });
  }

  const dosage = dosageAlerts(items, options.pendingDoses ?? [], options.doseUnit);
  for (const alert of dosage) alerts.push(alert);

  return alerts;
}

export interface StockCoverage {
  /** Data estimada da \u00faltima dose que o estoque cobre (ou null se zerado). */
  until: number | null;
  pendingCount: number;
  /** Doses agendadas que ficar\u00e3o sem estoque. */
  missing: number;
}

/**
 * At\u00e9 quando o estoque dura:
 * - com agenda pendente: data da \u00faltima dose agendada que o saldo cobre;
 * - sem agenda: estimativa por saldo x intervalo entre aplica\u00e7\u00f5es.
 */
export function stockCoverage(
  items: InventoryItemLike[],
  pendingTimes: number[],
  now = Date.now(),
  intervalDays?: number | null
): StockCoverage {
  const total = totalDoses(items);
  const times = pendingTimes.filter((time) => Number.isFinite(time)).sort((a, b) => a - b);
  if (times.length > 0) {
    const missing = Math.max(0, times.length - total);
    const covered = Math.min(total, times.length);
    return {
      until: covered > 0 ? times[covered - 1] : now,
      pendingCount: times.length,
      missing,
    };
  }
  const interval = Number(intervalDays);
  if (total > 0 && Number.isFinite(interval) && interval > 0) {
    return { until: now + Math.max(0, total - 1) * interval * DAY, pendingCount: 0, missing: 0 };
  }
  return { until: null, pendingCount: 0, missing: 0 };
}

/** Avisos de dosagem: dose agendada sem lote com a mesma dosagem em estoque. */
export function dosageAlerts(
  items: InventoryItemLike[],
  pendingDoses: { scheduledAt: number; dose: number }[],
  doseUnit?: string | null
): RestockAlert[] {
  const tracked = items.some(
    (item) => item.archivedAt == null && item.doseAmount != null && Number.isFinite(Number(item.doseAmount))
  );
  if (!tracked || pendingDoses.length === 0) return [];

  const alerts: RestockAlert[] = [];
  const seenDoses = new Set<string>();
  for (const pending of pendingDoses) {
    const dose = Number(pending.dose);
    if (!Number.isFinite(dose) || dose <= 0) continue;
    const key = `${dose.toFixed(3)}-${new Date(pending.scheduledAt).toDateString()}`;
    if (seenDoses.has(key)) continue;
    const hasLot = items.some(
      (item) =>
        item.archivedAt == null &&
        Number.isFinite(item.dosesRemaining) &&
        item.dosesRemaining > 0 &&
        item.doseAmount != null &&
        Math.abs(Number(item.doseAmount) - dose) < 0.001
    );
    if (!hasLot) {
      seenDoses.add(key);
      const dateText = new Date(pending.scheduledAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      alerts.push({
        kind: 'dosage',
        message: `Dose de ${String(dose).replace('.', ',')} ${doseUnit ?? 'mg'} agendada em ${dateText} sem lote nessa dosagem no estoque.`,
      });
    }
  }
  return alerts;
}

/** Gasto agrupado por m\u00eas de compra (YYYY-MM), mais recente primeiro. */
export function spendingByMonth(items: InventoryItemLike[]): { month: string; total: number }[] {
  const map = new Map<string, number>();
  for (const item of items) {
    const price = Number(item.price);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(item.purchaseDate)) continue;
    const date = new Date(item.purchaseDate);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    map.set(key, (map.get(key) ?? 0) + price);
  }
  return Array.from(map.entries())
    .map(([month, total]) => ({ month, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => (a.month < b.month ? 1 : -1));
}

export function spendingInMonth(items: InventoryItemLike[], now = Date.now()): number {
  const date = new Date(now);
  const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  return spendingByMonth(items).find((entry) => entry.month === key)?.total ?? 0;
}

/** Custo por dose efetivamente aplicada (gasto total / aplica\u00e7\u00f5es). */
export function costPerAppliedDose(items: InventoryItemLike[], appliedCount: number): number | null {
  if (!Number.isFinite(appliedCount) || appliedCount <= 0) return null;
  const spent = totalSpent(items);
  if (spent <= 0) return null;
  return Math.round((spent / appliedCount) * 100) / 100;
}
