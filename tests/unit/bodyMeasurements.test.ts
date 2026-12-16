import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fieldDelta,
  latestMeasurement,
  parseBodyCm,
  seriesForField,
} from '../../src/utils/bodyMeasurements';

test('parseBodyCm aceita vazio, vírgula e rejeita fora da faixa', () => {
  assert.deepEqual(parseBodyCm(''), { value: null, error: null });
  assert.deepEqual(parseBodyCm('82,5'), { value: 82.5, error: null });
  assert.equal(parseBodyCm('5').value, null);
  assert.ok(parseBodyCm('5').error);
  assert.ok(parseBodyCm('abc').error);
});

test('última medição, série por campo e variação', () => {
  const entries = [
    { id: 'a', measuredAt: 1000, waist: 90, hip: 100 },
    { id: 'b', measuredAt: 3000, waist: 88, hip: null },
    { id: 'c', measuredAt: 2000, waist: null, hip: 98 },
  ];
  assert.equal(latestMeasurement(entries)?.id, 'b');
  assert.deepEqual(seriesForField(entries, 'waist'), [
    { at: 1000, value: 90 },
    { at: 3000, value: 88 },
  ]);
  assert.equal(fieldDelta(entries, 'waist'), -2);
  assert.equal(fieldDelta(entries, 'hip'), -2);
  assert.equal(fieldDelta([], 'waist'), null);
});
