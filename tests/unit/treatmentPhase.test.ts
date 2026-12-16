import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTreatmentTimeline,
  daysSince,
  isFreePlanPhase,
  normalizePhase,
  postTreatmentWeightChange,
} from '../../src/utils/treatmentPhase';
import { scopeAdherenceByPhase, summarizeAdherence } from '../../src/utils/adherence';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 15, 12).getTime();

test('fases: normalização e plano livre em manutenção/redução', () => {
  assert.equal(normalizePhase('maintenance'), 'maintenance');
  assert.equal(normalizePhase('qualquer'), 'titration');
  assert.equal(isFreePlanPhase('reduction'), true);
  assert.equal(isFreePlanPhase('maintenance'), true);
  assert.equal(isFreePlanPhase('titration'), false);
  assert.equal(isFreePlanPhase('off'), false);
  assert.equal(daysSince(NOW - 5 * DAY, NOW), 5);
  assert.equal(daysSince(null), null);
});

test('linha do tempo: início, fases, mudanças de dose e última dose', () => {
  const timeline = buildTreatmentTimeline({
    startDate: NOW - 100 * DAY,
    administered: [
      { at: NOW - 90 * DAY, dose: 2.5, doseUnit: 'mg' },
      { at: NOW - 80 * DAY, dose: 2.5, doseUnit: 'mg' },
      { at: NOW - 50 * DAY, dose: 5, doseUnit: 'mg' },
    ],
    phaseHistory: [
      { phase: 'titration', startedAt: NOW - 100 * DAY },
      { phase: 'maintenance', startedAt: NOW - 40 * DAY, reason: 'conforme orientação médica' },
    ],
  });
  const titles = timeline.map((item) => item.title);
  assert.ok(titles.includes('Início do tratamento'));
  assert.ok(titles.some((t) => t.includes('Fase: Manutenção')));
  assert.ok(titles.some((t) => t.includes('Dose alterada para 5 mg')));
  assert.ok(titles.some((t) => t.includes('Última dose: 5 mg')));
  assert.equal(timeline[0].at, NOW - 100 * DAY);
});

test('variação pós-tratamento em janelas de 7, 30 e 90 dias', () => {
  const lastDose = NOW - 45 * DAY;
  const entries = [
    { measuredAt: lastDose - 2 * DAY, weight: 85 },
    { measuredAt: lastDose + 5 * DAY, weight: 84 },
    { measuredAt: lastDose + 20 * DAY, weight: 83 },
    { measuredAt: lastDose + 40 * DAY, weight: 82 },
    { measuredAt: lastDose + 60 * DAY, weight: 80 },
  ];
  assert.equal(postTreatmentWeightChange(entries, lastDose, 7, NOW)?.deltaKg, -1);
  assert.equal(postTreatmentWeightChange(entries, lastDose, 30, NOW)?.deltaKg, -2);
  assert.equal(postTreatmentWeightChange(entries, lastDose, 90, NOW)?.deltaKg, -3);
  assert.equal(postTreatmentWeightChange(entries, null, 30, NOW), null);
});

test('adesão ignora doses fora da fase atual e após o encerramento', () => {
  const phaseStart = NOW - 10 * DAY;
  const injections = [
    { scheduledAt: NOW - 30 * DAY, status: 'pending' }, // antes da fase atual
    { scheduledAt: NOW - 8 * DAY, status: 'skipped' }, // dentro da fase
    { scheduledAt: NOW - 6 * DAY, status: 'administered', administeredAt: NOW - 6 * DAY },
    { scheduledAt: NOW + 5 * DAY, status: 'pending' },
  ];
  const scopedActive = scopeAdherenceByPhase(injections, { phase: 'maintenance', phaseStartedAt: phaseStart });
  assert.equal(scopedActive.length, 3);
  assert.equal(summarizeAdherence(scopedActive, { now: NOW }).expected, 2);

  const scopedOff = scopeAdherenceByPhase(injections, { phase: 'off', phaseStartedAt: phaseStart });
  assert.ok(scopedOff.every((i) => i.status === 'administered' || i.scheduledAt < phaseStart));
  assert.equal(scopedOff.some((i) => i.scheduledAt === NOW + 5 * DAY), false);
  assert.equal(scopedOff.some((i) => i.scheduledAt === NOW - 30 * DAY), true);
});
