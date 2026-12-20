import test from 'node:test';
import assert from 'node:assert/strict';
import {
  intervalDaysFor,
  normalizeSteps,
  doseAtTime,
  stepStartDays,
  isIntervalBelowMinimum,
  pendingHoldDoseUpdates,
  normalizeCustomDoseHold,
  resumedTitrationDose,
  customHoldDoseSequence,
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

test('dose personalizada valida dose e quantidade de aplicacoes', () => {
  assert.deepEqual(normalizeCustomDoseHold('0,5', '4'), { dose: 0.5, count: 4 });
  assert.deepEqual(normalizeCustomDoseHold(2.5, 3.9), { dose: 2.5, count: 3 });
  assert.equal(normalizeCustomDoseHold('', 4), null);
  assert.equal(normalizeCustomDoseHold(0.5, ''), null);
  assert.equal(normalizeCustomDoseHold(0, 4), null);
  assert.equal(normalizeCustomDoseHold(-1, 4), null);
  assert.equal(normalizeCustomDoseHold(0.5, 0), null);
  assert.equal(normalizeCustomDoseHold('x', 4), null);
});

test('dose personalizada por N aplicacoes retoma a titulacao na proxima etapa maior', () => {
  const steps = [
    { week: 1, dose: 0.25 },
    { week: 5, dose: 0.5 },
    { week: 9, dose: 1 },
  ];
  // 4 aplicacoes em 0,5 mg e depois segue em 1 mg
  assert.deepEqual(
    customHoldDoseSequence({ dose: 0.5, count: 4, totalApplications: 12, intervalDays: 7, steps }),
    [0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1, 1, 1, 1, 1]
  );
  // 2 aplicacoes em 0,25 mg e depois retoma em 0,5 mg pelas 4 aplicacoes da etapa
  assert.deepEqual(
    customHoldDoseSequence({ dose: 0.25, count: 2, totalApplications: 10, intervalDays: 7, steps }),
    [0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1]
  );
  // dose fora do plano: retoma na primeira etapa maior (1 mg)
  assert.deepEqual(
    customHoldDoseSequence({ dose: 0.75, count: 3, totalApplications: 8, intervalDays: 7, steps }),
    [0.75, 0.75, 0.75, 1, 1, 1, 1, 1]
  );
  // etapa efetiva ja deslocada para 0,5 mg
  const effective = [
    { week: 1, dose: 0.5 },
    { week: 5, dose: 1 },
  ];
  assert.deepEqual(
    customHoldDoseSequence({ dose: 0.5, count: 2, totalApplications: 5, intervalDays: 7, steps: effective }),
    [0.5, 0.5, 1, 1, 1]
  );
});

test('dose personalizada lida com ultima etapa, dose acima do plano e plano ausente', () => {
  const steps = [
    { week: 1, dose: 0.25 },
    { week: 5, dose: 0.5 },
  ];
  // ultima etapa: permanece nela
  assert.deepEqual(
    customHoldDoseSequence({ dose: 0.5, count: 2, totalApplications: 4, intervalDays: 7, steps }),
    [0.5, 0.5, 0.5, 0.5]
  );
  // dose acima do plano: depois volta para a ultima etapa da titulacao
  assert.deepEqual(
    customHoldDoseSequence({ dose: 2, count: 2, totalApplications: 5, intervalDays: 7, steps }),
    [2, 2, 0.5, 0.5, 0.5]
  );
  // sem plano: depois usa a dose base
  assert.deepEqual(
    customHoldDoseSequence({ dose: 1, count: 2, totalApplications: 4, intervalDays: 7, steps: [], fallbackDose: 0.4 }),
    [1, 1, 0.4, 0.4]
  );
  assert.deepEqual(
    customHoldDoseSequence({ dose: 1, count: 5, totalApplications: 3, intervalDays: 7, steps, fallbackDose: 0.4 }),
    [1, 1, 1]
  );
});

test('resumedTitrationDose aponta a proxima dose da titulacao', () => {
  const steps = [
    { week: 1, dose: 0.25 },
    { week: 5, dose: 0.5 },
    { week: 9, dose: 1 },
  ];
  assert.equal(resumedTitrationDose(steps, 0.25), 0.5);
  assert.equal(resumedTitrationDose(steps, 0.5), 1);
  assert.equal(resumedTitrationDose(steps, 0.75), 1);
  assert.equal(resumedTitrationDose(steps, 1), 1);
  assert.equal(resumedTitrationDose([], 0.5), null);
});
