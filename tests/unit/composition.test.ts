import test from 'node:test';
import assert from 'node:assert/strict';
import { cmToUnit, formatMeasure, unitToCm } from '../../src/utils/bodyMeasurements';
import {
  compositionChange,
  derivedFatMass,
  derivedLeanMass,
  devicesOf,
  filterByDevice,
  filterByPeriod,
  waistHeightRatio,
  waistHipRatio,
} from '../../src/utils/composition';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 15, 12).getTime();

test('unidades: converte cm <-> polegadas e formata', () => {
  assert.equal(unitToCm(10, 'in'), 25.4);
  assert.equal(cmToUnit(25.4, 'in'), 10);
  assert.equal(formatMeasure(82.5, 'cm'), '82,5 cm');
  assert.equal(formatMeasure(80, 'in'), '31,5 in');
  assert.equal(formatMeasure(null), '—');
});

test('relações cintura/quadril e cintura/altura são números neutros', () => {
  assert.equal(waistHipRatio(80, 100), 0.8);
  assert.equal(waistHeightRatio(80, 160), 0.5);
  assert.equal(waistHipRatio(null, 100), null);
  assert.equal(waistHeightRatio(80, 0), null);
});

test('massa gorda/magra: informada vs calculada', () => {
  const informed = derivedFatMass({ measuredAt: NOW, weight: 80, fatMassKg: 20, bodyFat: 30 });
  assert.deepEqual(informed, { value: 20, computed: false });
  const computed = derivedFatMass({ measuredAt: NOW, weight: 80, bodyFat: 25 });
  assert.deepEqual(computed, { value: 20, computed: true });
  assert.deepEqual(derivedLeanMass({ measuredAt: NOW, weight: 80, bodyFat: 25 }), { value: 60, computed: true });
  assert.deepEqual(derivedLeanMass({ measuredAt: NOW, weight: 80, leanMassKg: 62 }), { value: 62, computed: false });
});

test('filtro por período, aparelhos e comparação só no mesmo aparelho', () => {
  const entries = [
    { id: 'a', measuredAt: NOW - 200 * DAY, weight: 85, fatMassKg: 30, leanMassKg: 55, device: 'Balança X' },
    { id: 'b', measuredAt: NOW - 40 * DAY, weight: 80, fatMassKg: 25, leanMassKg: 55, device: 'balança x' },
    { id: 'c', measuredAt: NOW - 10 * DAY, weight: 78, fatMassKg: 22, leanMassKg: 56, device: 'Clínica Y' },
    { id: 'd', measuredAt: NOW - 5 * DAY, weight: 77, fatMassKg: 21, leanMassKg: 56, device: 'Balança X' },
  ];
  assert.equal(filterByPeriod(entries, 90, NOW).length, 3);
  assert.equal(filterByPeriod(entries, 0, NOW).length, 4);
  assert.deepEqual(devicesOf(entries), ['Balança X', 'Clínica Y']);
  assert.equal(filterByDevice(entries, 'balança x').length, 3);

  const change = compositionChange(entries[0], entries[3]);
  assert.ok(change);
  assert.equal(change?.fatDelta, -9);
  assert.equal(change?.leanDelta, 1);
  assert.equal(change?.fatComputed, false);
  assert.equal(compositionChange(entries[1], entries[2]), null, 'aparelhos diferentes não comparam');
  assert.equal(compositionChange(entries[3], entries[0]), null, 'ordem invertida');
});
