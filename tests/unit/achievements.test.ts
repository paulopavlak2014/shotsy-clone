import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENT_DEFINITIONS,
  buildAchievementStates,
  computeDerivedAchievements,
  sortAchievementStates,
} from '../../src/utils/achievements';
import { parseDateKey } from '../../src/utils/dailyLog';

const DAY = 24 * 60 * 60 * 1000;
const at = (year: number, month: number, day: number, hour = 9) =>
  new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
const NOW = at(2026, 6, 17, 12);

function mapByKey(list: { key: string; unlockedAt: number }[]) {
  return Object.fromEntries(list.map((item) => [item.key, item.unlockedAt]));
}

function weeklyDoses(weeks: number) {
  const doses: { scheduledAt: number; status: string; administeredAt: number }[] = [];
  for (let index = 0; index < weeks; index += 1) {
    const monday = new Date(2026, 2, 2, 12);
    monday.setDate(monday.getDate() + index * 7 + 6); // domingo
    monday.setHours(9, 0, 0, 0);
    const ts = monday.getTime();
    doses.push({ scheduledAt: ts, status: 'administered', administeredAt: ts });
  }
  return doses;
}

test('definições cobrem os marcos pedidos e usam linguagem neutra no peso', () => {
  const keys = ACHIEVEMENT_DEFINITIONS.map((definition) => definition.key);
  for (const expected of [
    'first_dose',
    'doses_4',
    'doses_12',
    'doses_24',
    'adherence_4_weeks',
    'adherence_12_weeks',
    'first_weight',
    'daily_tracking_7_days',
    'weight_change_2',
    'weight_change_5',
    'weight_change_10',
  ]) {
    assert.ok(keys.includes(expected as any), `marco ausente: ${expected}`);
  }
  assert.equal(ACHIEVEMENT_DEFINITIONS.length, 11);
  const weightDefinitions = ACHIEVEMENT_DEFINITIONS.filter((definition) => definition.group === 'weight');
  assert.equal(weightDefinitions.length, 3);
  for (const definition of ACHIEVEMENT_DEFINITIONS) {
    const text = `${definition.title} ${definition.description}`.toLowerCase();
    assert.ok(!/parab|elogio|orgulho|incr[ií]vel|conseguiu|ganh|perdeu|emagrec|acelera/.test(text), text);
  }
  for (const definition of weightDefinitions) {
    const text = `${definition.title} ${definition.description}`.toLowerCase();
    assert.ok(text.includes('varia'), 'marco de peso deve falar apenas em variação');
  }
});

test('sem registros, nenhuma conquista é desbloqueada', () => {
  assert.deepEqual(
    computeDerivedAchievements({ injections: [], weights: [], dailyLogs: [], now: NOW }),
    []
  );
});

test('marcos de 1, 4, 12 e 24 aplicações usam a data de cada aplicação registrada', () => {
  const times = Array.from({ length: 24 }, (_, index) => at(2026, 1, 1) + index * DAY);
  const injections = [
    ...times.map((ts) => ({ scheduledAt: ts, status: 'administered', administeredAt: ts })),
    { scheduledAt: at(2026, 6, 16), status: 'pending', administeredAt: null },
    { scheduledAt: at(2026, 6, 15), status: 'skipped', administeredAt: null },
  ];
  const unlocked = mapByKey(
    computeDerivedAchievements({ injections, weights: [], dailyLogs: [], now: NOW })
  );
  assert.equal(unlocked.first_dose, times[0]);
  assert.equal(unlocked.doses_4, times[3]);
  assert.equal(unlocked.doses_12, times[11]);
  assert.equal(unlocked.doses_24, times[23]);
});

test('4 e 12 semanas seguidas desbloqueiam na semana em que a sequência é atingida', () => {
  const four = computeDerivedAchievements({
    injections: weeklyDoses(4),
    weights: [],
    dailyLogs: [],
    toleranceDays: 2,
    now: NOW,
  });
  const fourMap = mapByKey(four);
  assert.ok(fourMap.adherence_4_weeks, 'deve desbloquear 4 semanas');
  assert.equal(fourMap.adherence_12_weeks, undefined);
  assert.equal(fourMap.adherence_4_weeks, weeklyDoses(4)[3].administeredAt);

  const twelveMap = mapByKey(
    computeDerivedAchievements({
      injections: weeklyDoses(12),
      weights: [],
      dailyLogs: [],
      toleranceDays: 2,
      now: NOW,
    })
  );
  assert.equal(twelveMap.adherence_4_weeks, weeklyDoses(12)[3].administeredAt);
  assert.equal(twelveMap.adherence_12_weeks, weeklyDoses(12)[11].administeredAt);
});

test('primeiro peso e variações de 2, 5 e 10 kg usam o primeiro registro como referência', () => {
  const weights = [
    { weight: 84, measuredAt: at(2026, 3, 10) },
    { weight: 80, measuredAt: at(2026, 1, 1) }, // primeiro registro (fora de ordem)
    { weight: 82, measuredAt: at(2026, 2, 1) }, // +2 kg
    { weight: 85, measuredAt: at(2026, 4, 1) }, // +5 kg
    { weight: 70, measuredAt: at(2026, 5, 1) }, // -10 kg
  ];
  const unlocked = mapByKey(
    computeDerivedAchievements({ injections: [], weights, dailyLogs: [], now: NOW })
  );
  assert.equal(unlocked.first_weight, at(2026, 1, 1));
  assert.equal(unlocked.weight_change_2, at(2026, 2, 1));
  assert.equal(unlocked.weight_change_5, at(2026, 4, 1));
  assert.equal(unlocked.weight_change_10, at(2026, 5, 1));
});

test('variação de peso para baixo também conta, sem direção no texto', () => {
  const weights = [
    { weight: 80, measuredAt: at(2026, 1, 1) },
    { weight: 74, measuredAt: at(2026, 2, 1) }, // -6 kg -> 2 e 5
  ];
  const unlocked = mapByKey(
    computeDerivedAchievements({ injections: [], weights, dailyLogs: [], now: NOW })
  );
  assert.equal(unlocked.weight_change_2, at(2026, 2, 1));
  assert.equal(unlocked.weight_change_5, at(2026, 2, 1));
  assert.equal(unlocked.weight_change_10, undefined);
});

test('7 dias seguidos contam apenas dias com água ou proteína registradas', () => {
  const dailyLogs = [
    { logDate: '2026-06-01', waterMl: 1500, proteinG: null },
    { logDate: '2026-06-02', waterMl: 0, proteinG: 120 },
    { logDate: '2026-06-03', waterMl: 1800, proteinG: null },
    { logDate: '2026-06-04', waterMl: 0, proteinG: 90 },
    { logDate: '2026-06-05', waterMl: 2000, proteinG: 0 },
    { logDate: '2026-06-06', waterMl: 0, proteinG: 110 },
    { logDate: '2026-06-07', waterMl: 1200, proteinG: 100 },
    // dia sem água/proteína não entra
    { logDate: '2026-06-08', waterMl: 0, proteinG: 0 },
    { logDate: '2026-06-09', waterMl: 2000, proteinG: null },
  ];
  const unlocked = mapByKey(
    computeDerivedAchievements({ injections: [], weights: [], dailyLogs, now: NOW })
  );
  assert.equal(unlocked.daily_tracking_7_days, parseDateKey('2026-06-07'));

  // Com um buraco no meio, os 7 dias não são seguidos.
  const withGap = dailyLogs.filter((entry) => entry.logDate !== '2026-06-04');
  const gapMap = mapByKey(
    computeDerivedAchievements({ injections: [], weights: [], dailyLogs: withGap, now: NOW })
  );
  assert.equal(gapMap.daily_tracking_7_days, undefined);
});

test('estado da tela: definições pendentes e desbloqueadas com data', () => {
  const states = buildAchievementStates([
    { key: 'first_dose', unlockedAt: 123 },
    { key: 'weight_change_2', unlockedAt: 456 },
    { key: 'chave_desconhecida', unlockedAt: 999 },
  ]);
  assert.equal(states.length, 11);
  assert.equal(states.find((state) => state.key === 'first_dose')?.unlocked, true);
  assert.equal(states.find((state) => state.key === 'first_dose')?.unlockedAt, 123);
  assert.equal(states.find((state) => state.key === 'doses_4')?.unlocked, false);
  assert.equal(states.find((state) => state.key === 'doses_4')?.unlockedAt, null);

  const sorted = sortAchievementStates(states);
  assert.equal(sorted[0].unlocked, true);
  assert.equal(sorted[sorted.length - 1].unlocked, false);
});
