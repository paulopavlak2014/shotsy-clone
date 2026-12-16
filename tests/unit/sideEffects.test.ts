import test from 'node:test';
import assert from 'node:assert/strict';
import {
  averageEffectDuration,
  daysAfterLastDose,
  effectDurationHours,
  effectsByDaysAfterDose,
  filterEffectsByPeriod,
  formatEffectDuration,
} from '../../src/utils/sideEffects';

const HOUR = 60 * 60 * 1000;

test('duração usa durationHours quando existe e cai em endedAt - startedAt', () => {
  const start = new Date(2026, 11, 1, 10).getTime();
  assert.equal(effectDurationHours({ startedAt: start, endedAt: start + 5 * HOUR, durationHours: 7 }), 7);
  assert.equal(effectDurationHours({ startedAt: start, endedAt: start + 5 * HOUR, durationHours: null }), 5);
  assert.equal(effectDurationHours({ startedAt: start, endedAt: null }), null);
  assert.equal(effectDurationHours({ startedAt: start, endedAt: start }), null);
});

test('formata duração em min, h e dias', () => {
  assert.equal(formatEffectDuration(0.5), '30 min');
  assert.equal(formatEffectDuration(12), '12 h');
  assert.equal(formatEffectDuration(24), '1 dia');
  assert.equal(formatEffectDuration(36), '1,5 dias');
  assert.equal(formatEffectDuration(24 * 12), '12 dias');
  assert.equal(formatEffectDuration(null), '—');
});

test('média ignora efeitos sem duração e usa endedAt como fallback', () => {
  const start = new Date(2026, 11, 1, 10).getTime();
  const average = averageEffectDuration([
    { startedAt: start, endedAt: start + 10 * HOUR, durationHours: null },
    { startedAt: start, endedAt: start + 30 * HOUR, durationHours: 30 },
    { startedAt: start, endedAt: null },
  ]);
  assert.equal(average, 20);
  assert.equal(averageEffectDuration([]), null);
});

test('dias apos a ultima dose e agrupamento', () => {
  const day = 24 * HOUR;
  const base = new Date(2026, 11, 1, 9).getTime();
  const doses = [base, base + 7 * day];
  assert.equal(daysAfterLastDose(base + 2 * day + 5 * HOUR, doses), 2);
  assert.equal(daysAfterLastDose(base + 20 * day, doses), 13);
  assert.equal(daysAfterLastDose(base - day, doses), null);
  const buckets = effectsByDaysAfterDose(
    [
      { startedAt: base + day },
      { startedAt: base + 2 * day },
      { startedAt: base + 7 * day + 6 * day },
      { startedAt: base + 7 * day + 10 * day },
      { startedAt: base - day },
    ],
    doses
  );
  assert.deepEqual(buckets.map((bucket) => bucket.value), [1, 1, 0, 1, 1]);
  assert.equal(filterEffectsByPeriod([{ startedAt: base }], 30, base + 40 * day).length, 0);
  assert.equal(filterEffectsByPeriod([{ startedAt: base }], 0, base + 40 * day).length, 1);
});
