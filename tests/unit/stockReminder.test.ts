import test from 'node:test';
import assert from 'node:assert/strict';
import { planStockReminder } from '../../src/utils/stockReminder';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 16, 7, 0, 0).getTime();

test('lembrete de estoque: sem itens ativos não agenda', () => {
  assert.equal(planStockReminder({ items: [], now: NOW }), null);
  assert.equal(
    planStockReminder({
      items: [{ dosesRemaining: 3, archivedAt: NOW }],
      now: NOW,
    }),
    null
  );
});

test('lembrete de estoque: avisa no próximo horário quando já está com 2 doses ou menos', () => {
  const plan = planStockReminder({
    items: [{ dosesRemaining: 2 }],
    now: NOW,
    reminderTime: '09:00',
  });
  assert.equal(plan?.kind, 'low');
  assert.ok(plan?.body.includes('2 dose'));
  const at = new Date(plan!.at);
  assert.equal(at.getDate(), 16);
  assert.equal(at.getHours(), 9);

  const late = planStockReminder({
    items: [{ dosesRemaining: 0 }],
    now: new Date(2026, 11, 16, 10, 0, 0).getTime(),
    reminderTime: '09:00',
  });
  assert.equal(late?.kind, 'empty');
  assert.equal(new Date(late!.at).getDate(), 17);
});

test('lembrete de estoque: usa próximas doses pendentes para estimar quando chega a 2', () => {
  const pending = [NOW + 2 * DAY, NOW + 9 * DAY, NOW + 16 * DAY, NOW + 23 * DAY];
  const plan = planStockReminder({
    items: [{ dosesRemaining: 4 }],
    now: NOW,
    reminderTime: '09:00',
    pendingTimes: pending,
  });
  assert.equal(plan?.kind, 'low');
  assert.equal(new Date(plan!.at).getDate(), new Date(pending[2]).getDate());
});

test('lembrete de estoque: quantidade de doses para avisar é configurável', () => {
  const pending = [NOW + 2 * DAY, NOW + 9 * DAY, NOW + 16 * DAY, NOW + 23 * DAY, NOW + 30 * DAY];
  const plan = planStockReminder({
    items: [{ dosesRemaining: 5 }],
    now: NOW,
    reminderTime: '09:00',
    pendingTimes: pending,
    lowStockDoses: 4,
  });
  assert.equal(plan?.kind, 'low');
  assert.ok(plan?.body.includes('4 dose'));
  // Com 5 doses e limite 4, o alerta cai na 2ª dose pendente (índice 1).
  assert.equal(new Date(plan!.at).getDate(), new Date(pending[1]).getDate());

  const immediate = planStockReminder({
    items: [{ dosesRemaining: 3 }],
    now: NOW,
    reminderTime: '09:00',
    lowStockDoses: 4,
  });
  assert.equal(immediate?.kind, 'low');
  assert.ok(immediate?.body.includes('3 dose'));
  assert.equal(new Date(immediate!.at).getDate(), 16);
});

test('lembrete de estoque: validade mais próxima tem prioridade quando vem antes', () => {
  const plan = planStockReminder({
    items: [{ dosesRemaining: 6, expiryDate: NOW + 10 * DAY }],
    now: NOW,
    reminderTime: '09:00',
    expiryDays: 30,
  });
  assert.equal(plan?.kind, 'expiry');
  assert.ok(plan?.body.includes('vence em'));
  // Base é NOW porque a janela de 30 dias já começou; cai hoje às 09:00.
  assert.equal(new Date(plan!.at).getDate(), 16);
});
