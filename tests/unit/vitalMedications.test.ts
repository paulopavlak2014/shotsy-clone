import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatMedicationTimes,
  nextReminderAt,
  normalizeMedKind,
  normalizeTime,
  parseMedTimes,
  serializeMedTimes,
  vitalMedicationKindInfo,
} from '../../src/utils/vitalMedications';

test('horários de remédios: validação, normalização e ordenação', () => {
  assert.equal(normalizeTime('08:30'), '08:30');
  assert.equal(normalizeTime('8:30'), null);
  assert.equal(normalizeTime('24:00'), null);
  assert.equal(normalizeTime('12:60'), null);
  assert.equal(normalizeTime(null), null);

  assert.deepEqual(parseMedTimes('["20:00","08:00","08:00","25:00"]'), ['08:00', '20:00']);
  assert.deepEqual(parseMedTimes(['12:15', 'bad']), ['12:15']);
  assert.deepEqual(parseMedTimes('08:00, 14:00'), ['08:00', '14:00']);
  assert.deepEqual(parseMedTimes(''), []);
  assert.deepEqual(JSON.parse(serializeMedTimes(['20:00', '08:00', '20:00'])), ['08:00', '20:00']);
  assert.equal(formatMedicationTimes(['08:00', '20:00']), '08:00 · 20:00');
});

test('tipo do remédio e próximo lembrete diário', () => {
  assert.equal(normalizeMedKind('glucose'), 'glucose');
  assert.equal(normalizeMedKind('inventado'), 'pressure');
  assert.equal(vitalMedicationKindInfo('other').label, 'Outro');
  assert.equal(vitalMedicationKindInfo('glucose').tone, 'glucose');

  const morning = new Date(2026, 11, 16, 7, 0, 0);
  const nextMorning = nextReminderAt(['08:00', '20:00'], morning);
  assert.equal(nextMorning?.time, '08:00');
  assert.equal(nextMorning?.tomorrow, false);

  const noon = new Date(2026, 11, 16, 12, 30, 0);
  const nextEvening = nextReminderAt(['08:00', '20:00'], noon);
  assert.equal(nextEvening?.time, '20:00');
  assert.equal(nextEvening?.tomorrow, false);

  const lateNight = new Date(2026, 11, 16, 22, 0, 0);
  const nextDay = nextReminderAt(['08:00', '20:00'], lateNight);
  assert.equal(nextDay?.time, '08:00');
  assert.equal(nextDay?.tomorrow, true);

  const exact = nextReminderAt(['08:00'], new Date(2026, 11, 16, 8, 0, 0));
  assert.equal(exact?.tomorrow, true);
  assert.equal(nextReminderAt([], morning), null);
});
