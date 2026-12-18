import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumberSetting } from '../../src/utils/settingsInput';

test('parseNumberSetting aceita inteiros e vírgula decimal', () => {
  assert.equal(parseNumberSetting('135'), 135);
  assert.equal(parseNumberSetting('70,5'), 70.5);
  assert.equal(parseNumberSetting(' 82 '), 82);
});

test('parseNumberSetting ignora texto vazio ou inválido (não grava valor parcial)', () => {
  assert.equal(parseNumberSetting(''), null);
  assert.equal(parseNumberSetting('   '), null);
  assert.equal(parseNumberSetting('abc'), null);
  assert.equal(parseNumberSetting('1,2,3'), null);
  assert.equal(parseNumberSetting('-5'), null);
});

test('parseNumberSetting respeita zero opcional e limite máximo', () => {
  assert.equal(parseNumberSetting('0'), null);
  assert.equal(parseNumberSetting('0', { allowZero: true }), 0);
  assert.equal(parseNumberSetting('1800', { max: 1000 }), 1000);
  assert.equal(parseNumberSetting('140', { max: 365 }), 140);
});
