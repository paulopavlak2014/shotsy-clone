import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConsultationReport } from '../../src/utils/consultationReport';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 0, 15, 12).getTime();

const base = {
  periodDays: 90,
  now: NOW,
  medicationName: 'Tratamento A',
  weights: [
    { measuredAt: NOW - 80 * DAY, weight: 95 },
    { measuredAt: NOW - 40 * DAY, weight: 93.5 },
    { measuredAt: NOW - 2 * DAY, weight: 92 },
  ],
  injections: [
    { scheduledAt: NOW - 70 * DAY, administeredAt: NOW - 70 * DAY, dose: 5, doseUnit: 'mg', status: 'administered' },
    { scheduledAt: NOW - 60 * DAY, administeredAt: NOW - 60 * DAY, dose: 5, doseUnit: 'mg', status: 'administered' },
    { scheduledAt: NOW - 50 * DAY, administeredAt: NOW - 50 * DAY, dose: 5, doseUnit: 'mg', status: 'administered' },
    { scheduledAt: NOW - 40 * DAY, administeredAt: null, dose: 5, doseUnit: 'mg', status: 'skipped' },
  ],
  sideEffects: [
    { startedAt: NOW - 60 * DAY, name: 'Enjoo', severity: 'mild' as const },
    { startedAt: NOW - 20 * DAY, name: 'Enjoo', severity: 'moderate' as const },
    { startedAt: NOW - 10 * DAY, name: 'Tontura', severity: 'severe' as const },
  ],
  notes: [{ logDate: '2026-01-10', notes: 'Dia tranquilo.' }],
};

function section(report: ReturnType<typeof buildConsultationReport>, title: string) {
  const found = report.sections.find((item) => item.title === title);
  assert.ok(found, `seção ${title} deveria existir`);
  return found;
}

test('resumo traz pesos, adesão e efeitos', () => {
  const report = buildConsultationReport(base);
  const summary = section(report, 'Resumo');
  const rows = new Map(summary.rows.map((row) => [String(row[0]), row[1]]));

  assert.equal(rows.get('Peso inicial no período'), '95 kg');
  assert.equal(rows.get('Peso atual'), '92 kg');
  assert.equal(rows.get('Variação de peso'), '-3 kg');
  assert.equal(rows.get('Aplicações registradas'), 3);
  assert.equal(rows.get('Doses puladas/perdidas'), 1);
  assert.equal(rows.get('Adesão'), '75%');
  assert.equal(rows.get('Efeitos registrados'), 3);
});

test('tabelas listam peso, aplicações e efeitos por gravidade', () => {
  const report = buildConsultationReport(base);
  assert.equal(section(report, 'Peso').rows.length, 3);
  assert.equal(section(report, 'Aplicações').rows.length, 4);

  const effects = section(report, 'Efeitos por gravidade').rows;
  const bySeverity = new Map(effects.map((row) => [String(row[0]), row[1]]));
  assert.equal(bySeverity.get('Leve'), 1);
  assert.equal(bySeverity.get('Moderado'), 1);
  assert.equal(bySeverity.get('Severo'), 1);
});

test('filtra pelo período e ignora registros antigos', () => {
  const report = buildConsultationReport({
    ...base,
    periodDays: 30,
  });
  const summary = section(report, 'Resumo');
  const rows = new Map(summary.rows.map((row) => [String(row[0]), row[1]]));
  // Só o peso de 2 dias atrás entra.
  assert.equal(rows.get('Peso inicial no período'), '92 kg');
  assert.equal(rows.get('Peso atual'), '92 kg');
});

test('sem dados não inventa valores', () => {
  const report = buildConsultationReport({
    periodDays: 30,
    now: NOW,
    weights: [],
    injections: [],
    sideEffects: [],
    notes: [],
  });
  const rows = new Map(section(report, 'Resumo').rows.map((row) => [String(row[0]), row[1]]));
  assert.equal(rows.get('Peso atual'), '—');
  assert.equal(rows.get('Adesão'), '—');
  assert.equal(rows.get('Efeitos registrados'), 0);
});
