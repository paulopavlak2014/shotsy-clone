import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInsights, MIN_DAILY_LOGS, type DailyLogPoint, type InjectionPoint } from '../../src/utils/insights';
import { dateKey } from '../../src/utils/dailyLog';

const at = (year: number, month: number, day: number, hour = 9) =>
  new Date(year, month - 1, day, hour, 0, 0, 0).getTime();

function log(day: number, appetite: number, energy: number, waterMl: number): DailyLogPoint {
  return {
    logDate: dateKey(at(2026, 1, day)),
    appetite,
    energy,
    waterMl,
    foodNoise: null,
    mood: null,
    proteinG: null,
  };
}

function injection(day: number): InjectionPoint {
  return { at: at(2026, 1, day), dose: 5, status: 'administered' };
}

test('sem dados não inventa insight', () => {
  assert.deepEqual(buildInsights({ injections: [], sideEffects: [], weights: [], dailyLogs: [] }), []);
});

test('apetite tende a ser menor no início do ciclo', () => {
  const injections = [injection(1), injection(8), injection(15)];
  const logs: DailyLogPoint[] = [];
  for (const start of [1, 8, 15]) {
    // dias 0–2 do ciclo: apetite 2; dias 5–6: apetite 4
    for (const offset of [0, 1, 2]) logs.push(log(start + offset, 2, 3, 1000));
    for (const offset of [5, 6]) logs.push(log(start + offset, 4, 3, 1000));
  }

  const insights = buildInsights({ injections, sideEffects: [], weights: [], dailyLogs: logs });
  const appetite = insights.find((item) => item.id === 'appetite-cycle');
  assert.ok(appetite, 'deveria existir insight de apetite');
  assert.match(appetite.detail, /tende a ser menor/);
  assert.match(appetite.basis, /\d+ registro/);
});

test('exige mínimo de registros para correlações', () => {
  const injections = [injection(1)];
  const logs = [log(1, 2, 3, 1000), log(2, 2, 3, 1000)];
  const insights = buildInsights({ injections, sideEffects: [], weights: [], dailyLogs: logs });
  assert.equal(insights.some((item) => item.id === 'appetite-cycle'), false);
  assert.equal(insights.some((item) => item.id === 'water-energy'), false);
});

test('tendência de peso com pelo menos 3 medições', () => {
  const weights = [
    { measuredAt: at(2026, 1, 1), weight: 80 },
    { measuredAt: at(2026, 1, 15), weight: 79 },
    { measuredAt: at(2026, 1, 29), weight: 78 },
  ];
  const insights = buildInsights({ injections: [], sideEffects: [], weights, dailyLogs: [] });
  const trend = insights.find((item) => item.id === 'weight-trend');
  assert.ok(trend);
  assert.match(trend.title, /cair/);
  assert.match(trend.basis, /3 medições/);

  const upward = buildInsights({
    injections: [],
    sideEffects: [],
    weights: [
      { measuredAt: at(2026, 1, 1), weight: 78 },
      { measuredAt: at(2026, 1, 15), weight: 79 },
      { measuredAt: at(2026, 1, 29), weight: 80 },
    ],
    dailyLogs: [],
  }).find((item) => item.id === 'weight-trend');
  assert.ok(upward);
  assert.match(upward.title, /subir/);
});

test('água x energia usa mediana e mostra a base', () => {
  const logs = [
    log(1, 3, 4, 2500),
    log(2, 3, 4, 2600),
    log(3, 3, 4, 2400),
    log(4, 3, 2, 500),
    log(5, 3, 2, 400),
    log(6, 3, 2, 300),
  ];
  const insights = buildInsights({ injections: [], sideEffects: [], weights: [], dailyLogs: logs });
  const water = insights.find((item) => item.id === 'water-energy');
  assert.ok(water);
  assert.match(water.title, /mais água.*mais energia/);
  assert.match(water.basis, /6 dia/);
});

test('efeito mais registrado é descritivo, sem causalidade', () => {
  const sideEffects = [
    { startedAt: at(2026, 1, 2), name: 'Enjoo', severity: 'mild' as const },
    { startedAt: at(2026, 1, 9), name: 'Enjoo', severity: 'moderate' as const },
    { startedAt: at(2026, 1, 10), name: 'Cansaço', severity: 'mild' as const },
  ];
  const insights = buildInsights({ injections: [], sideEffects, weights: [], dailyLogs: [] });
  const frequent = insights.find((item) => item.id === 'frequent-effect');
  assert.ok(frequent);
  assert.match(frequent.detail, /não indica causa/);
  assert.match(frequent.basis, /3 registro/);
});

test('aderência é calculada com doses passadas', () => {
  const injections: InjectionPoint[] = [
    { at: at(2025, 12, 1), dose: 5, status: 'administered' },
    { at: at(2025, 12, 8), dose: 5, status: 'administered' },
    { at: at(2025, 12, 15), dose: 5, status: 'administered' },
    { at: at(2025, 12, 22), dose: 5, status: 'administered' },
    { at: at(2025, 12, 29), dose: 5, status: 'administered' },
    { at: at(2026, 1, 5), dose: 5, status: 'skipped' },
  ];
  const insights = buildInsights({ injections, sideEffects: [], weights: [], dailyLogs: [] });
  const adherence = insights.find((item) => item.id === 'adherence');
  assert.ok(adherence);
  assert.match(adherence.title, /83%/);
});

test('MIN_DAILY_LOGS é uma constante exportada e usada', () => {
  assert.equal(typeof MIN_DAILY_LOGS, 'number');
  assert.ok(MIN_DAILY_LOGS >= 3);
});
