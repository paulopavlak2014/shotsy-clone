import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDateInput,
  maskDateInput,
  formatDateOnly,
  formatDose,
  formatTimeAgo,
  formatPercentage,
  frequencyLabel,
  parseJson,
} from '../../src/utils/format';

test('parseDateInput aceita data válida e rejeita impossível', () => {
  assert.equal(formatDateOnly(parseDateInput('13/12/2026')), '13/12/2026');
  assert.equal(parseDateInput('31/02/2026'), null, '31/02 não existe');
  assert.equal(parseDateInput('99/99/9999'), null);
  assert.equal(parseDateInput(''), null);
  assert.equal(parseDateInput('2026-12-13'), null, 'formato brasileiro é obrigatório');
});

test('parseDateInput trata ano bissexto', () => {
  assert.notEqual(parseDateInput('29/02/2024'), null);
  assert.equal(parseDateInput('29/02/2026'), null);
});

test('maskDateInput formata enquanto digita', () => {
  assert.equal(maskDateInput('1'), '1');
  assert.equal(maskDateInput('13'), '13');
  assert.equal(maskDateInput('131'), '13/1');
  assert.equal(maskDateInput('13122026'), '13/12/2026');
  assert.equal(maskDateInput('13/12/2026'), '13/12/2026');
  assert.equal(maskDateInput('13/12/20261'), '13/12/2026');
});

test('formatação brasileira de dose e porcentagem', () => {
  assert.equal(formatDose(2.5, 'mg'), '2,5 mg');
  assert.equal(formatDose(null, 'mg'), '—');
  assert.equal(formatPercentage(9.25), '9,3%');
});

test('frequencyLabel traduz e não inventa valor', () => {
  assert.equal(frequencyLabel('weekly'), 'Semanal');
  assert.equal(frequencyLabel('daily'), 'Diária');
  assert.equal(frequencyLabel(null), '—');
});

test('parseJson nunca lança em dado corrompido', () => {
  assert.deepEqual(parseJson('[1,2]', []), [1, 2]);
  assert.deepEqual(parseJson('{quebrado', []), []);
  assert.deepEqual(parseJson(null, { a: 1 }), { a: 1 });
});

test('formatTimeAgo mostra tempo relativo legivel', () => {
  const now = new Date(2026, 11, 15, 12).getTime();
  assert.equal(formatTimeAgo(now - 20 * 1000, now), 'agora');
  assert.equal(formatTimeAgo(now - 16 * 60000, now), 'h? 16 min');
  assert.equal(formatTimeAgo(now - 12 * 3600000, now), 'h? 12 h');
  assert.equal(formatTimeAgo(now - 3 * 86400000, now), 'h? 3 dias');
});
