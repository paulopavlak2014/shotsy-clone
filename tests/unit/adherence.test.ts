import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ADHERENCE_TOLERANCE_DAYS,
  isAppliedLate,
  isAppliedOnTime,
  normalizeToleranceDays,
  summarizeAdherence,
  toleranceWindowEnd,
} from '../../src/utils/adherence';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 15, 12).getTime();
const day = (offset: number) => NOW + offset * DAY;

test('tolerância padrão é 2 dias e é normalizada', () => {
  assert.equal(DEFAULT_ADHERENCE_TOLERANCE_DAYS, 2);
  assert.equal(normalizeToleranceDays(undefined), 2);
  assert.equal(normalizeToleranceDays(-3), 0);
  assert.equal(normalizeToleranceDays(99), 14);
  assert.ok(toleranceWindowEnd(day(0), 2) > day(2));
});

test('aplicação dentro da janela é no prazo; depois é com atraso', () => {
  const onTime = { scheduledAt: day(-5), status: 'administered', administeredAt: day(-5) + 3600000 };
  const late = { scheduledAt: day(-10), status: 'administered', administeredAt: day(-2) };
  assert.equal(isAppliedOnTime(onTime, 2), true);
  assert.equal(isAppliedLate(onTime, 2), false);
  assert.equal(isAppliedOnTime(late, 2), false);
  assert.equal(isAppliedLate(late, 2), true);
});

test('previstas ignoram doses cuja janela de tolerância ainda não terminou', () => {
  const summary = summarizeAdherence(
    [
      // Prevista: agendada há 5 dias e não aplicada (janela fechou)
      { scheduledAt: day(-5), status: 'pending' },
      // Aguardando: agendada ontem, ainda dentro dos +2 dias
      { scheduledAt: day(-1), status: 'pending' },
      // Aplicada no prazo
      { scheduledAt: day(-12), status: 'administered', administeredAt: day(-12) },
      // Aplicada com atraso
      { scheduledAt: day(-20), status: 'administered', administeredAt: day(-15) },
      // Futura
      { scheduledAt: day(7), status: 'pending' },
    ],
    { now: NOW, toleranceDays: 2 }
  );

  assert.equal(summary.expected, 3);
  assert.equal(summary.applied, 2);
  assert.equal(summary.onTime, 1);
  assert.equal(summary.late, 1);
  assert.equal(summary.waiting, 1);
  assert.equal(summary.upcoming, 1);
  assert.equal(summary.percent, 67);
});

test('sem doses previstas a adesão é null (estado vazio explicativo)', () => {
  const summary = summarizeAdherence([{ scheduledAt: day(3), status: 'pending' }], { now: NOW });
  assert.equal(summary.expected, 0);
  assert.equal(summary.percent, null);
});

test('dose pulada entra como prevista e não aplicada', () => {
  const summary = summarizeAdherence([{ scheduledAt: day(-6), status: 'skipped' }], { now: NOW, toleranceDays: 2 });
  assert.equal(summary.expected, 1);
  assert.equal(summary.applied, 0);
  assert.equal(summary.percent, 0);
});
