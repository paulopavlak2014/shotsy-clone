import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertGlucose,
  formatGlucose,
  formatPressure,
  DEFAULT_VITAL_RANGES,
  glucoseStatus,
  normalizeVitalRanges,
  pressureStatus,
  MG_DL_PER_MMOL_L,
  parseDecimal,
  validateGlucose,
  validatePressure,
} from '../../src/utils/vitals';

test('lê números com vírgula ou ponto', () => {
  assert.equal(parseDecimal('120'), 120);
  assert.equal(parseDecimal('5,4'), 5.4);
  assert.equal(parseDecimal(' 98.5 '), 98.5);
  assert.equal(parseDecimal(''), null);
  assert.equal(parseDecimal('abc'), null);
});

test('formata pressão e glicemia', () => {
  assert.equal(formatPressure(120, 80), '120/80 mmHg');
  assert.equal(formatPressure(120.4, 79.6), '120/80 mmHg');
  assert.equal(formatPressure(120, null), null);
  assert.equal(formatGlucose(98, 'mg/dL'), '98 mg/dL');
  assert.equal(formatGlucose(5.44, 'mmol/L'), '5,4 mmol/L');
  assert.equal(formatGlucose(null, 'mg/dL'), null);
});

test('converte glicemia entre mg/dL e mmol/L', () => {
  assert.equal(convertGlucose(180, 'mg/dL', 'mmol/L'), 180 / MG_DL_PER_MMOL_L);
  assert.equal(Math.round(convertGlucose(5.5, 'mmol/L', 'mg/dL')), 99);
  assert.equal(convertGlucose(90, 'mg/dL', 'mg/dL'), 90);
});

test('valida pressão digitada', () => {
  assert.equal(validatePressure(120, 80), null);
  assert.match(validatePressure(null, 80) ?? '', /Informe/);
  assert.match(validatePressure(120, 130) ?? '', /maior que a diastólica/);
  assert.match(validatePressure(500, 80) ?? '', /Sistólica/);
  assert.match(validatePressure(120, 5) ?? '', /Diastólica/);
});

test('valida glicemia nas duas unidades', () => {
  assert.equal(validateGlucose(98, 'mg/dL'), null);
  assert.equal(validateGlucose(5.4, 'mmol/L'), null);
  assert.match(validateGlucose(null, 'mg/dL') ?? '', /Informe/);
  assert.match(validateGlucose(5, 'mg/dL') ?? '', /entre 10 e 900/);
  assert.match(validateGlucose(80, 'mmol/L') ?? '', /entre 0.6 e 50/);
});

test('faixas de referencia classificam pressao e glicemia', () => {
  assert.equal(pressureStatus(120, 80, DEFAULT_VITAL_RANGES), 'ok');
  assert.equal(pressureStatus(90, 80, DEFAULT_VITAL_RANGES), 'low');
  assert.equal(pressureStatus(150, 80, DEFAULT_VITAL_RANGES), 'high');
  assert.equal(pressureStatus(null, 80, DEFAULT_VITAL_RANGES), null);
  assert.equal(glucoseStatus(98, 'mg/dL', DEFAULT_VITAL_RANGES), 'ok');
  assert.equal(glucoseStatus(5.4, 'mmol/L', DEFAULT_VITAL_RANGES), 'ok');
  assert.equal(glucoseStatus(60, 'mg/dL', DEFAULT_VITAL_RANGES), 'low');
  assert.equal(glucoseStatus(250, 'mg/dL', DEFAULT_VITAL_RANGES), 'high');
  const custom = normalizeVitalRanges({ glucoseMax: 200, pressureSystolicMax: 160 });
  assert.equal(custom.glucoseMax, 200);
  assert.equal(custom.glucoseMin, DEFAULT_VITAL_RANGES.glucoseMin);
});
