import test from 'node:test';
import assert from 'node:assert/strict';
import {
  costPerDose,
  inventoryWarnings,
  LOW_STOCK_THRESHOLD,
  pickItemToDecrement,
  pickItemToRestore,
  restockAlerts,
  stockCoverage,
  dosageAlerts,
  spendingByMonth,
  spendingInMonth,
  costPerAppliedDose,
  totalDoses,
  totalSpent,
  type InventoryItemLike,
} from '../../src/utils/inventory';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 0, 15, 12).getTime();

const item = (overrides: Partial<InventoryItemLike> = {}): InventoryItemLike => ({
  id: 'i1',
  dosesTotal: 4,
  dosesRemaining: 4,
  price: 100,
  purchaseDate: NOW - 10 * DAY,
  expiryDate: NOW + 200 * DAY,
  ...overrides,
});

test('custo por dose e gasto total', () => {
  assert.equal(costPerDose(item()), 25);
  assert.equal(costPerDose(item({ dosesTotal: 0 })), null);
  assert.equal(costPerDose(item({ price: null })), null);
  assert.equal(totalSpent([item(), item({ id: 'i2', price: 50 })]), 150);
  assert.equal(totalDoses([item(), item({ id: 'i2', dosesRemaining: 1 })]), 5);
});

test('estoque baixo avisa com 2 doses ou menos', () => {
  const warnings = inventoryWarnings(
    [
      item({ id: 'zero', dosesRemaining: 0 }),
      item({ id: 'two', dosesRemaining: LOW_STOCK_THRESHOLD }),
      item({ id: 'three', dosesRemaining: 3 }),
    ],
    NOW
  );
  const low = warnings.filter((warning) => warning.kind === 'low-stock');
  assert.deepEqual(low.map((warning) => warning.itemId).sort(), ['two', 'zero']);
  assert.match(low.find((w) => w.itemId === 'zero')?.message ?? '', /zerado/);
});

test('validade: vencido e vencendo em 30 dias', () => {
  const warnings = inventoryWarnings(
    [
      item({ id: 'expired', expiryDate: NOW - DAY }),
      item({ id: 'soon', expiryDate: NOW + 10 * DAY }),
      item({ id: 'later', expiryDate: NOW + 60 * DAY }),
    ],
    NOW
  );
  assert.ok(warnings.some((w) => w.itemId === 'expired' && w.kind === 'expired'));
  assert.ok(warnings.some((w) => w.itemId === 'soon' && w.kind === 'expiring'));
  assert.equal(warnings.some((w) => w.itemId === 'later'), false);
});

test('sem validade ou estoque alto não gera aviso', () => {
  const warnings = inventoryWarnings(
    [item({ dosesRemaining: 10, expiryDate: null }), item({ id: 'i2', dosesRemaining: 8, expiryDate: 0 })],
    NOW
  );
  assert.equal(warnings.length, 0);
});

test('desconta o lote com validade mais proxima (sem validade por ultimo)', () => {
  const near = item({ id: 'near', purchaseDate: NOW - 5 * DAY, expiryDate: NOW + 10 * DAY });
  const far = item({ id: 'far', purchaseDate: NOW - 40 * DAY, expiryDate: NOW + 90 * DAY });
  const noExpiry = item({ id: 'no', purchaseDate: NOW - 60 * DAY, expiryDate: null });
  const empty = item({ id: 'empty', purchaseDate: NOW - 10 * DAY, dosesRemaining: 0, expiryDate: NOW + 1 * DAY });
  assert.equal(pickItemToDecrement([far, noExpiry, near, empty])?.id, 'near');
  assert.equal(pickItemToDecrement([far, noExpiry])?.id, 'far');
  assert.equal(pickItemToDecrement([empty]), null);
});

test('item sem preço/doses não quebra cálculo', () => {
  assert.equal(costPerDose(item({ price: null, dosesTotal: null })), null);
  assert.equal(totalSpent([item({ price: null })]), 0);
  assert.equal(totalDoses([item({ dosesRemaining: -2 })]), 0);
});

test('devolve a dose ao item mais recente com espaco', () => {
  const full = item({ id: 'full', purchaseDate: NOW - 2 * DAY, dosesTotal: 4, dosesRemaining: 4 });
  const withRoom = item({ id: 'room', purchaseDate: NOW - 10 * DAY, dosesTotal: 4, dosesRemaining: 1 });
  assert.equal(pickItemToRestore([full, withRoom])?.id, 'room');
  assert.equal(pickItemToRestore([full])?.id, 'full');
  assert.equal(pickItemToRestore([]), null);
});

test('alertas de reposicao consideram cobertura por intervalo', () => {
  const items = [item({ id: 'a', dosesRemaining: 1, dosesTotal: 4, expiryDate: null })];
  const alerts = restockAlerts(items, 7, NOW);
  assert.ok(alerts.some((a) => a.kind === 'refill-soon'));
  assert.ok(alerts.some((a) => a.kind === 'low-stock'));
  const comfortable = [item({ id: 'b', dosesRemaining: 8, dosesTotal: 12, expiryDate: null })];
  assert.equal(restockAlerts(comfortable, 7, NOW).filter((a) => a.kind === 'refill-soon').length, 0);
});

test('cobertura pelo estoque e agenda, dosagem e gasto por mes', () => {
  const items = [
    item({ id: 'a', dosesRemaining: 2, dosesTotal: 4, expiryDate: NOW + 20 * DAY, doseAmount: 2.5 }),
  ];
  const times = [NOW + DAY, NOW + 8 * DAY, NOW + 15 * DAY];
  const coverage = stockCoverage(items, times, NOW, 7);
  assert.equal(coverage.pendingCount, 3);
  assert.equal(coverage.missing, 1);
  assert.equal(coverage.until, NOW + 8 * DAY);
  const alerts = restockAlerts(items, 7, NOW, {
    pendingTimes: times,
    pendingDoses: [
      { scheduledAt: times[0], dose: 2.5 },
      { scheduledAt: times[1], dose: 5 },
    ],
    doseUnit: 'mg',
    upcomingDoses: 3,
  });
  assert.ok(alerts.some((a) => a.kind === 'dosage' && a.message.includes('5 mg')));
  assert.ok(alerts.some((a) => a.kind === 'refill-soon'));
  const silent = dosageAlerts([item({ id: 'x', doseAmount: null })], [{ scheduledAt: times[1], dose: 5 }], 'mg');
  assert.equal(silent.length, 0);
  const july = new Date(2026, 6, 10).getTime();
  const monthItems = [
    item({ id: 'm1', price: 200, purchaseDate: july }),
    item({ id: 'm2', price: 100, purchaseDate: july }),
    item({ id: 'm3', price: 50, purchaseDate: NOW }),
  ];
  assert.equal(spendingInMonth(monthItems, july), 300);
  assert.equal(spendingByMonth(monthItems).length, 2);
  assert.equal(costPerAppliedDose(monthItems, 2), 175);
  assert.equal(costPerAppliedDose(monthItems, 0), null);
});

test('lote arquivado sai do saldo, alertas e baixa, mas continua no gasto total', () => {
  const active = item({ id: 'ativo', dosesRemaining: 3, price: 100, expiryDate: null, archivedAt: null });
  const archived = item({ id: 'arq', dosesRemaining: 2, price: 300, expiryDate: NOW - DAY, archivedAt: NOW - DAY });
  assert.equal(totalDoses([active, archived]), 3);
  assert.equal(totalSpent([active, archived]), 400);
  assert.equal(pickItemToDecrement([archived, active])?.id, 'ativo');
  const alerts = restockAlerts([active, archived], 7, NOW, { expiryDays: 30, pendingTimes: [] });
  assert.equal(alerts.some((a) => a.itemId === 'arq'), false);
});
