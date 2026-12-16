import test from 'node:test';
import assert from 'node:assert/strict';
import { averageEffectDuration, effectDurationHours, formatEffectDuration } from '../../src/utils/sideEffects';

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
