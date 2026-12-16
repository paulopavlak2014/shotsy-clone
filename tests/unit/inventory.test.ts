import test from 'node:test';
import assert from 'node:assert/strict';
import {
  costPerDose,
  inventoryWarnings,
  LOW_STOCK_THRESHOLD,
  pickItemToDecrement,
  pickItemToRestore,
  restockAlerts,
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

test('desconta o item mais antigo com dose disponível', () => {
  const oldest = item({ id: 'old', purchaseDate: NOW - 40 * DAY, dosesRemaining: 1 });
  const newer = item({ id: 'new', purchaseDate: NOW - 5 * DAY });
  const empty = item({ id: 'empty', purchaseDate: NOW - 60 * DAY, dosesRemaining: 0 });
  assert.equal(pickItemToDecrement([newer, oldest, empty])?.id, 'old');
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
