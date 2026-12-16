import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dateKey,
  isValidScale,
  monthMatrix,
  monthLabel,
  normalizeAmount,
  normalizeScale,
  parseDateKey,
  scaleLabel,
  shiftDateKey,
  weeklySeries,
  averageByDayAfterInjection,
} from '../../src/utils/dailyLog';

test('dateKey usa a data local, inclusive perto da meia-noite', () => {
  assert.equal(dateKey(new Date(2026, 0, 5, 23, 30).getTime()), '2026-01-05');
  assert.equal(dateKey(new Date(2026, 11, 31, 0, 10).getTime()), '2026-12-31');
});

test('parseDateKey aceita data válida e rejeita inválida', () => {
  assert.equal(dateKey(parseDateKey('2026-12-13') as number), '2026-12-13');
  assert.equal(parseDateKey('2026-02-30'), null);
  assert.equal(parseDateKey('13/12/2026'), null);
  assert.equal(parseDateKey(''), null);
});

test('shiftDateKey atravessa mês e ano', () => {
  assert.equal(shiftDateKey('2026-01-31', 1), '2026-02-01');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDateKey('2026-03-01', -1), '2026-02-28');
});

test('monthMatrix monta 6 semanas com domingo primeiro', () => {
  // Fevereiro de 2026 começa no domingo e tem 28 dias.
  const weeks = monthMatrix(2026, 1);
  assert.equal(weeks.length, 6);
  assert.ok(weeks.every((week) => week.length === 7));
  assert.equal(weeks[0][0], '2026-02-01');
  assert.equal(weeks[0][1], '2026-02-02');
  assert.equal(weeks[3][6], '2026-02-28');
  assert.equal(weeks[4][0], null);
  assert.equal(monthLabel(2026, 1), 'fevereiro de 2026');
});

test('escalas aceitam apenas inteiros de 1 a 5', () => {
  assert.equal(isValidScale(1), true);
  assert.equal(isValidScale(5), true);
  assert.equal(isValidScale(0), false);
  assert.equal(isValidScale(6), false);
  assert.equal(isValidScale(3.5), false);
  assert.equal(normalizeScale('4'), 4);
  assert.equal(normalizeScale('x'), null);
  assert.equal(scaleLabel(4), 'Bom');
  assert.equal(scaleLabel(null), 'Não informado');
});

test('quantidades são arredondadas e limitadas', () => {
  assert.equal(normalizeAmount('250'), 250);
  assert.equal(normalizeAmount(249.6), 250);
  assert.equal(normalizeAmount(''), null);
  assert.equal(normalizeAmount(-1), null);
  assert.equal(normalizeAmount('99999999'), null);
});

test('serie semanal fixa os ultimos 7 dias e media por dia apos a injecao', () => {
  const now = parseDateKey('2026-12-15') as number;
  const logs = [
    { logDate: '2026-12-13', appetite: 2, mood: 4 },
    { logDate: '2026-12-14', appetite: 4 },
    { logDate: '2026-12-15', appetite: 3, mood: 5 },
  ];
  const series = weeklySeries(logs, 'mood', 7, now);
  assert.equal(series.length, 7);
  assert.equal(series[6].key, '2026-12-15');
  assert.equal(series[6].value, 5);
  assert.equal(series[5].value, null);
  assert.equal(series[4].value, 4);

  const doseAt = parseDateKey('2026-12-13') as number + 9 * 3600000;
  const byDay = averageByDayAfterInjection(logs, 'appetite', [doseAt], 6);
  assert.equal(byDay[0].value, 2);
  assert.equal(byDay[1].value, 4);
  assert.equal(byDay[2].value, 3);
  assert.equal(byDay[2].count, 1);
  assert.equal(byDay[3].count, 0);
  assert.equal(averageByDayAfterInjection(logs, 'appetite', [], 6)[0].count, 0);
});
