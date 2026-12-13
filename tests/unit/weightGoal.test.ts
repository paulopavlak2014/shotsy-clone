import test from 'node:test';
import assert from 'node:assert/strict';
import {
  forecastGoalDate,
  goalProgress,
  validateWeightGoal,
  weeklyTrend,
} from '../../src/utils/weightGoal';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 0, 15, 12).getTime();

test('valida meta e rejeita extremos', () => {
  assert.equal(validateWeightGoal(80, NOW + 30 * DAY, NOW), null);
  assert.match(validateWeightGoal(20, NOW + 30 * DAY, NOW) ?? '', /entre 30 e 300/);
  assert.match(validateWeightGoal(400, NOW + 30 * DAY, NOW) ?? '', /entre 30 e 300/);
  assert.match(validateWeightGoal(null, NOW, NOW) ?? '', /Informe/);
  assert.match(validateWeightGoal(80, NOW - 5 * DAY, NOW) ?? '', /futuro/);
});

test('progresso da meta entre 0 e 100', () => {
  assert.equal(goalProgress(100, 90, 80), 50);
  assert.equal(goalProgress(100, 100, 80), 0);
  assert.equal(goalProgress(100, 78, 80), 100);
  assert.equal(goalProgress(100, 110, 80), 0);
  assert.equal(goalProgress(null, 90, 80), null);
});

test('tendência semanal exige 2 pontos e 7 dias', () => {
  const points = [
    { measuredAt: NOW - 28 * DAY, weight: 100 },
    { measuredAt: NOW - 14 * DAY, weight: 98 },
    { measuredAt: NOW - 1 * DAY, weight: 96 },
  ];
  const trend = weeklyTrend(points, 28, NOW);
  assert.ok(trend != null);
  assert.ok(trend < 0);

  assert.equal(weeklyTrend([{ measuredAt: NOW - 2 * DAY, weight: 100 }], 28, NOW), null);
  assert.equal(
    weeklyTrend([
      { measuredAt: NOW - 3 * DAY, weight: 100 },
      { measuredAt: NOW - 1 * DAY, weight: 99 },
    ], 28, NOW),
    null
  );
});

test('previsão aponta data quando a tendência leva à meta', () => {
  const date = forecastGoalDate(100, 90, -0.5, NOW);
  assert.ok(date != null);
  assert.ok(date > NOW);

  // Ganho de peso com meta abaixo: não prever.
  assert.equal(forecastGoalDate(100, 90, 0.5, NOW), null);
  // Tendência praticamente zero.
  assert.equal(forecastGoalDate(100, 90, 0, NOW), null);
  // Já está na meta.
  assert.equal(forecastGoalDate(90, 90, -0.2, NOW), NOW);
});
