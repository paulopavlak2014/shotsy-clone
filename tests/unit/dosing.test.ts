import test from 'node:test';
import assert from 'node:assert/strict';
import {
  intervalDaysFor,
  normalizeSteps,
  doseAtTime,
  stepStartDays,
  isIntervalBelowMinimum,
  pendingHoldDoseUpdates,
} from '../../src/utils/dosing';

const DAY = 24 * 60 * 60 * 1000;
const start = new Date(2026, 0, 1, 9, 0, 0, 0).getTime();

test('intervalDaysFor usa o intervalo escolhido e cai na frequência', () => {
  assert.equal(intervalDaysFor('weekly', null), 7);
  assert.equal(intervalDaysFor('daily', null), 1);
  assert.equal(intervalDaysFor('weekly', 15), 15);
  assert.equal(intervalDaysFor('daily', 15), 15);
  assert.equal(intervalDaysFor(null, null), 7);
});

test('normalizeSteps ordena por dia/semana e descarta inválidos', () => {
  const steps = normalizeSteps([
    { week: 5, dose: 5 },
    { week: 1, dose: 2.5 },
    { day: 3, dose: 1 },
    null as any,
    { dose: 'x' as any },
  ]);
  assert.deepEqual(steps.map((s) => s.dose), [2.5, 1, 5]);
  assert.equal(stepStartDays({ day: 3, dose: 1 }), 2);
  assert.equal(stepStartDays({ week: 1, dose: 1 }), 0);
});

test('doseAtTime respeita a etapa vigente', () => {
  const steps = [
    { week: 1, dose: 2.5 },
    { week: 5, dose: 5 },
    { week: 9, dose: 7.5 },
  ];
  assert.equal(doseAtTime(steps, start, start, 0), 2.5);
  assert.equal(doseAtTime(steps, start, start + 7 * DAY, 0), 2.5);
  assert.equal(doseAtTime(steps, start, start + 28 * DAY, 0), 5);
  assert.equal(doseAtTime(steps, start, start + 56 * DAY, 0), 7.5);
  assert.equal(doseAtTime(steps, start, start + 365 * DAY, 0), 7.5);
});

test('sem plano de titulação usa a dose base', () => {
  assert.equal(doseAtTime([], start, start + 100 * DAY, 1.25), 1.25);
  assert.equal(doseAtTime(null, start, start, 3), 3);
});

test('intervalo menor que o minimo do catalogo exige aviso', () => {
  assert.equal(isIntervalBelowMinimum(5, 7), true);
  assert.equal(isIntervalBelowMinimum(7, 7), false);
  assert.equal(isIntervalBelowMinimum(5, null), false);
  assert.equal(isIntervalBelowMinimum(0, 7), false);
});

test('manter dose atualiza somente doses pendentes com dose ou unidade diferente', () => {
  const rows = [
    { id: 'a', dose: 2, doseUnit: 'mg', status: 'pending' }, // já igual: não muda
    { id: 'b', dose: 5, doseUnit: 'mg', status: 'pending' }, // titulação antiga: atualiza
    { id: 'c', dose: 2, doseUnit: 'mg', status: 'administered' }, // registrada: nunca muda
    { id: 'd', dose: 2, doseUnit: 'un', status: 'pending' }, // unidade diferente: atualiza
  ];
  assert.deepEqual(
    pendingHoldDoseUpdates(rows, 2, 'mg').map((row) => row.id),
    ['b', 'd']
  );
  assert.deepEqual(pendingHoldDoseUpdates(rows, 0, 'mg'), []);
  assert.deepEqual(pendingHoldDoseUpdates(rows, Number.NaN, 'mg'), []);
});
