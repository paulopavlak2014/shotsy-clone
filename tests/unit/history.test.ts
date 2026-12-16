import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByMonth, monthYearLabel } from '../../src/utils/history';

test('histórico agrupa por mês/ano preservando a ordem recebida', () => {
  const items = [
    { id: 'a', at: new Date(2026, 11, 16, 10).getTime() },
    { id: 'b', at: new Date(2026, 11, 2, 8).getTime() },
    { id: 'c', at: new Date(2026, 10, 28, 9).getTime() },
    { id: 'd', at: new Date(2026, 10, 1, 9).getTime() },
    { id: 'e', at: new Date(2025, 11, 20, 9).getTime() },
  ];
  const groups = groupByMonth(items, (item) => item.at);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].key, '2026-12');
  assert.deepEqual(groups[0].items.map((item) => item.id), ['a', 'b']);
  assert.equal(groups[1].key, '2026-11');
  assert.deepEqual(groups[1].items.map((item) => item.id), ['c', 'd']);
  assert.equal(groups[2].key, '2025-12');
  assert.deepEqual(groups[2].items.map((item) => item.id), ['e']);
  assert.ok(monthYearLabel(items[0].at).toLowerCase().includes('2026'));
  assert.equal(monthYearLabel(Number.NaN), 'Sem data');
  assert.deepEqual(groupByMonth([], (item: { at: number }) => item.at), []);
});
