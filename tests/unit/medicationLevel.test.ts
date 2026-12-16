import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLevelSeries,
  decayFactor,
  isValidHalfLife,
  levelAt,
  peakLevel,
  CATALOG_HALF_LIFE_HOURS,
  resolveHalfLifeHours,
  type DoseEvent,
} from '../../src/utils/medicationLevel';

const HOUR = 60 * 60 * 1000;
const T0 = new Date(2026, 0, 1, 9, 0, 0, 0).getTime();
const HALF_LIFE = 24; // horas

function close(actual: number, expected: number, epsilon = 0.001) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `esperado ~${expected}, recebido ${actual}`
  );
}

test('dose única decai pela metade a cada meia-vida', () => {
  const doses: DoseEvent[] = [{ at: T0, amount: 10 }];
  close(levelAt(doses, HALF_LIFE, T0), 10);
  close(levelAt(doses, HALF_LIFE, T0 + 24 * HOUR), 5);
  close(levelAt(doses, HALF_LIFE, T0 + 48 * HOUR), 2.5);
  close(decayFactor(HALF_LIFE, 12), Math.SQRT1_2);
});

test('várias doses se acumulam', () => {
  const doses: DoseEvent[] = [
    { at: T0, amount: 10 },
    { at: T0 + 24 * HOUR, amount: 10 },
  ];
  // Na segunda aplicação: 10 restantes da primeira (meia-vida) + 10 nova.
  close(levelAt(doses, HALF_LIFE, T0 + 24 * HOUR), 15);
  // 12h depois: 10*0,5^1,5 + 10*0,5^0,5
  close(levelAt(doses, HALF_LIFE, T0 + 36 * HOUR), 10 * Math.pow(0.5, 1.5) + 10 * Math.pow(0.5, 0.5));
});

test('dose pulada não entra no cálculo', () => {
  const doses: DoseEvent[] = [
    { at: T0, amount: 10 },
    { at: T0 + 24 * HOUR, amount: 10, applied: false },
  ];
  close(levelAt(doses, HALF_LIFE, T0 + 24 * HOUR), 5);
});

test('histórico vazio retorna zero e série vazia se não houver meia-vida', () => {
  assert.equal(levelAt([], HALF_LIFE, T0), 0);

  const emptySeries = buildLevelSeries([], HALF_LIFE, T0, T0 + 24 * HOUR);
  assert.equal(emptySeries.length, 40);
  assert.ok(emptySeries.every((point) => point.level === 0));

  assert.deepEqual(buildLevelSeries([], null, T0, T0 + 24 * HOUR), []);
});

test('meia-vida inválida desliga a curva', () => {
  const doses: DoseEvent[] = [{ at: T0, amount: 10 }];
  assert.equal(isValidHalfLife(null), false);
  assert.equal(isValidHalfLife(0), false);
  assert.equal(isValidHalfLife(Number.NaN), false);
  assert.equal(isValidHalfLife(168), true);
  assert.equal(levelAt(doses, null, T0), 0);
  assert.deepEqual(buildLevelSeries(doses, 0, T0, T0 + 24 * HOUR), []);
});

test('série é amostrada e o pico corresponde à maior dose', () => {
  const doses: DoseEvent[] = [
    { at: T0, amount: 10 },
    { at: T0 + 24 * HOUR, amount: 10 },
  ];
  const series = buildLevelSeries(doses, HALF_LIFE, T0, T0 + 48 * HOUR, 25);
  assert.equal(series.length, 25);
  assert.equal(series[0].at, T0);
  assert.equal(series[series.length - 1].at, T0 + 48 * HOUR);
  close(peakLevel(series), 15, 0.01);
});

test('dose futura não conta antes da hora', () => {
  const doses: DoseEvent[] = [{ at: T0 + 10 * HOUR, amount: 10 }];
  close(levelAt(doses, HALF_LIFE, T0), 0);
  close(levelAt(doses, HALF_LIFE, T0 + 10 * HOUR), 10);
});

test('meia-vida: override > cadastro > catalogo', () => {
  assert.equal(resolveHalfLifeHours({ override: 48, medicationHalfLife: 72, catalogId: 'ozempic' }), 48);
  assert.equal(resolveHalfLifeHours({ medicationHalfLife: 72, catalogId: 'ozempic' }), 72);
  assert.equal(resolveHalfLifeHours({ catalogId: 'ozempic' }), 168);
  assert.equal(resolveHalfLifeHours({ catalogId: 'trulicity' }), 96);
  assert.equal(resolveHalfLifeHours({ catalogId: 'desconhecido' }), null);
  assert.ok(CATALOG_HALF_LIFE_HOURS.mounjaro > 0);
});
