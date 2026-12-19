import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAdherenceStreak, startOfWeek } from '../../src/utils/adherence';

const DAY = 24 * 60 * 60 * 1000;
const at = (year: number, month: number, day: number, hour = 9, minute = 0) =>
  new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
const NOW = at(2026, 6, 17, 12); // quarta-feira, 17/06/2026

function done(scheduledAt: number, administeredAt = scheduledAt) {
  return { scheduledAt, status: 'administered', administeredAt };
}

test('startOfWeek devolve segunda-feira 00:00 local, inclusive a partir de domingo', () => {
  assert.equal(startOfWeek(at(2026, 6, 17, 15)), at(2026, 6, 15, 0));
  assert.equal(startOfWeek(at(2026, 6, 21, 23)), at(2026, 6, 15, 0));
  assert.equal(startOfWeek(at(2026, 6, 22, 1)), at(2026, 6, 22, 0));
});

test('conta semanas consecutivas com aplicação no prazo, incluindo a semana atual', () => {
  const doses = [
    done(at(2026, 6, 14, 9)), // semana 08/06
    done(at(2026, 6, 7, 9)), // semana 01/06
    done(at(2026, 5, 31, 9)), // semana 25/05
    done(at(2026, 5, 24, 9)), // semana 18/05
    done(at(2026, 6, 15, 10)), // semana atual (15/06)
  ];
  const result = computeAdherenceStreak(doses, { now: NOW, toleranceDays: 2 });
  assert.equal(result.current, 5);
  assert.equal(result.best, 5);
  assert.equal(result.milestones.length, 1);
  assert.equal(result.milestones[0].weeks, 4);
  // A 4ª semana consecutiva é a de 08/06, completada pela dose de 14/06.
  assert.equal(result.milestones[0].at, at(2026, 6, 14, 9));
});

test('aplicação depois da tolerância quebra a sequência', () => {
  const doses = [
    done(at(2026, 6, 14, 9), at(2026, 6, 17, 10)), // janela terminou em 16/06 23:59
    done(at(2026, 6, 7, 9)),
    done(at(2026, 5, 31, 9)),
  ];
  const result = computeAdherenceStreak(doses, { now: NOW, toleranceDays: 2 });
  assert.equal(result.current, 0);
  assert.equal(result.best, 2);
});

test('dose aplicada com atraso, mas dentro da tolerância, continua contando', () => {
  const doses = [
    done(at(2026, 6, 14, 9), at(2026, 6, 16, 20)), // 2 dias depois, ainda dentro
    done(at(2026, 6, 7, 9)),
    done(at(2026, 5, 31, 9)),
    done(at(2026, 5, 24, 9)),
  ];
  const result = computeAdherenceStreak(doses, { now: NOW, toleranceDays: 2 });
  assert.equal(result.current, 4);
  assert.equal(result.best, 4);
});

test('dose pulada ou perdida quebra a semana', () => {
  const doses = [
    done(at(2026, 6, 14, 9)),
    { scheduledAt: at(2026, 6, 10, 9), status: 'skipped', administeredAt: null },
    done(at(2026, 6, 7, 9)),
  ];
  const result = computeAdherenceStreak(doses, { now: NOW, toleranceDays: 2 });
  assert.equal(result.current, 0);
  assert.equal(result.best, 1);
});

test('pendente dentro da tolerância não quebra a sequência; ao vencer, quebra', () => {
  const doses = [
    { scheduledAt: at(2026, 6, 14, 9), status: 'pending', administeredAt: null },
    done(at(2026, 6, 7, 9)),
    done(at(2026, 5, 31, 9)),
  ];
  // Segunda 15/06: a dose de domingo ainda está dentro dos 2 dias de tolerância.
  const during = computeAdherenceStreak(doses, { now: at(2026, 6, 15, 12), toleranceDays: 2 });
  assert.equal(during.current, 2);
  assert.equal(during.best, 2);
  // Quarta 17/06: a janela fechou em 16/06 23:59 e a dose venceu.
  const after = computeAdherenceStreak(doses, { now: NOW, toleranceDays: 2 });
  assert.equal(after.current, 0);
  assert.equal(after.best, 2);
});

test('semana sem nenhuma dose no meio do histórico encerra a sequência', () => {
  const doses = [
    done(at(2026, 6, 14, 9)), // semana 08/06
    // semana 01/06 sem dose
    done(at(2026, 5, 31, 9)), // semana 25/05
    done(at(2026, 5, 24, 9)), // semana 18/05
  ];
  const result = computeAdherenceStreak(doses, { now: NOW, toleranceDays: 2 });
  assert.equal(result.current, 1);
  // As duas semanas anteriores ao buraco (25/05 e 18/05) formam a maior sequência.
  assert.equal(result.best, 2);
});

test('semana com uma dose no prazo e outra vencida não conta', () => {
  const doses = [
    done(at(2026, 6, 14, 9)),
    done(at(2026, 6, 8, 9)),
    { scheduledAt: at(2026, 6, 10, 9), status: 'pending', administeredAt: null },
  ];
  const result = computeAdherenceStreak(doses, { now: NOW, toleranceDays: 2 });
  assert.equal(result.current, 0);
});

test('marcos de 4 e 12 semanas guardam a data da dose que completou a sequência', () => {
  const doses = [];
  for (let week = 0; week < 12; week += 1) {
    const monday = at(2026, 3, 2, 12) + week * 7 * DAY; // 12 semanas seguidas
    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);
    sunday.setHours(9, 0, 0, 0);
    doses.push(done(sunday.getTime()));
  }
  const result = computeAdherenceStreak(doses, {
    now: at(2026, 6, 17, 12),
    toleranceDays: 2,
  });
  assert.equal(result.best, 12);
  assert.deepEqual(
    result.milestones.map((m) => m.weeks),
    [4, 12]
  );
  assert.equal(result.milestones[0].at, doses[3].scheduledAt);
  assert.equal(result.milestones[1].at, doses[11].scheduledAt);
});
