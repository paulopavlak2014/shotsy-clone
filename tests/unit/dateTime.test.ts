import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApplicationTimestamp,
  combineDateAndTime,
  isFutureLocalDate,
  startOfLocalDay,
  timeValueFor,
} from '../../src/utils/dateTime';

test('combineDateAndTime aplica o horario escolhido na data local', () => {
  const dateNoon = new Date(2026, 11, 20, 12, 0, 0, 0).getTime();
  const expected = new Date(2026, 11, 20, 8, 30, 0, 0).getTime();
  assert.equal(combineDateAndTime(dateNoon, '08:30'), expected);
  // Horário inválido cai no padrão 09:00.
  assert.equal(combineDateAndTime(dateNoon, 'xx'), new Date(2026, 11, 20, 9, 0, 0, 0).getTime());
  // Mantém a data ao atravessar horários.
  assert.equal(
    combineDateAndTime(new Date(2026, 0, 31, 12).getTime(), '23:45'),
    new Date(2026, 0, 31, 23, 45, 0, 0).getTime()
  );
});

test('timeValueFor arredonda para baixo no passo do seletor', () => {
  const at = (h: number, m: number) => new Date(2026, 0, 10, h, m, 0, 0).getTime();
  assert.equal(timeValueFor(at(8, 59), 15), '08:45');
  assert.equal(timeValueFor(at(8, 45), 15), '08:45');
  assert.equal(timeValueFor(at(0, 7), 15), '00:00');
  assert.equal(timeValueFor(at(23, 59), 15), '23:45');
  assert.equal(timeValueFor(at(10, 34), 30), '10:30');
  assert.equal(timeValueFor(at(10, 12), 0), '10:00');
});

test('buildApplicationTimestamp sinaliza data/hora no futuro e aceita passado', () => {
  const now = new Date(2026, 11, 29, 15, 0, 0, 0).getTime();
  const today = new Date(2026, 11, 29, 12, 0, 0, 0).getTime();
  const yesterday = new Date(2026, 11, 28, 12, 0, 0, 0).getTime();

  const past = buildApplicationTimestamp(yesterday, '08:00', now);
  assert.equal(past.isFuture, false);
  assert.equal(past.timestamp, new Date(2026, 11, 28, 8, 0, 0, 0).getTime());

  const todayPast = buildApplicationTimestamp(today, '14:45', now);
  assert.equal(todayPast.isFuture, false);

  const futureTime = buildApplicationTimestamp(today, '15:30', now);
  assert.equal(futureTime.isFuture, true);

  const tomorrow = new Date(2026, 11, 30, 12, 0, 0, 0).getTime();
  assert.equal(buildApplicationTimestamp(tomorrow, '08:00', now).isFuture, true);
});

test('isFutureLocalDate compara dias locais', () => {
  const now = new Date(2026, 11, 29, 0, 5, 0, 0).getTime();
  assert.equal(isFutureLocalDate(new Date(2026, 11, 29, 23, 59).getTime(), now), false);
  assert.equal(isFutureLocalDate(new Date(2026, 11, 30, 0, 1).getTime(), now), true);
  assert.equal(startOfLocalDay(now), new Date(2026, 11, 29, 0, 0, 0, 0).getTime());
});
