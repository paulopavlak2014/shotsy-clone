import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterWeightsByPeriod,
  movingAverage,
  pickReferenceWeight,
  previousWeightChange,
  WEIGHT_REFERENCE_TOLERANCE_DAYS,
} from '../../src/utils/weight';

const DAY = 24 * 60 * 60 * 1000;
const START = new Date(2026, 11, 13, 12).getTime();

const entries = [
  { id: 'jan', measuredAt: new Date(2026, 0, 1, 12).getTime(), weight: 122.5 },
  { id: 'dez10', measuredAt: START - 3 * DAY, weight: 80 },
  { id: 'dez12', measuredAt: START - 1 * DAY, weight: 79.2 },
  { id: 'dez15', measuredAt: START + 2 * DAY, weight: 78.4 },
];

test('peso de referência: mais próximo da data de início dentro de ±14 dias', () => {
  const reference = pickReferenceWeight(entries, START);
  assert.equal(reference?.id, 'dez12');
  assert.ok(WEIGHT_REFERENCE_TOLERANCE_DAYS === 14);
});

test('peso de referência: escolha manual tem prioridade', () => {
  assert.equal(pickReferenceWeight(entries, START, 'jan')?.id, 'jan');
  assert.equal(pickReferenceWeight(entries, START, 'inexistente')?.id, 'dez12');
});

test('peso de referência: sem registro perto do início cai no primeiro', () => {
  const onlyOld = [entries[0], { id: 'mar', measuredAt: new Date(2026, 2, 1, 12).getTime(), weight: 110 }];
  assert.equal(pickReferenceWeight(onlyOld, START)?.id, 'jan');
  assert.equal(pickReferenceWeight([], START), null);
});

test('variação compara com o registro imediatamente anterior e informa os dias', () => {
  const change = previousWeightChange(entries);
  assert.ok(change);
  assert.equal(change?.previous.id, 'dez12');
  assert.equal(change?.latest.id, 'dez15');
  assert.equal(change?.delta, -0.8);
  assert.equal(change?.days, 3);
  assert.equal(previousWeightChange([entries[0]]), null);
});

test('filtro por período e média móvel', () => {
  const now = START + 5 * DAY;
  assert.equal(filterWeightsByPeriod(entries, 30, now).length, 3);
  assert.equal(filterWeightsByPeriod(entries, 7, now).length, 2);
  assert.equal(filterWeightsByPeriod(entries, 0, now).length, 4);
  assert.deepEqual(movingAverage([80, 79, 78, 77], 3), [80, 79.5, 79, 78]);
});
