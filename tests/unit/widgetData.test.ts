import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVEL_WIDGET_LEGEND,
  NEXT_DOSE_EMPTY_LABEL,
  NEXT_DOSE_HIDDEN_LABEL,
  computeLevelWidgetModel,
  computeNextDoseWidgetModel,
  createEmptyWidgetSnapshot,
  formatWidgetDose,
  formatWidgetLevelValue,
  formatWidgetWhen,
  resolveWidgetTheme,
  type WidgetSnapshot,
} from '../../src/utils/widgetData';

const NOW = new Date(2026, 11, 18, 8, 30, 0, 0).getTime();

function snapshot(overrides: Partial<WidgetSnapshot> = {}): WidgetSnapshot {
  return {
    nextDose: {
      injectionId: 'inj_abc',
      medicationName: 'Ozempic',
      scheduledAt: new Date(2026, 11, 19, 9, 0, 0, 0).getTime(),
      dose: 2.5,
      doseUnit: 'mg',
    },
    level: { hasApplications: true, hasHalfLife: true, value: 3.44, unit: 'mg' },
    hideMedicationName: false,
    themeMode: 'light',
    generatedAt: NOW,
    ...overrides,
  };
}

test('tema do widget segue a escolha do app e cai no tema do sistema', () => {
  assert.equal(resolveWidgetTheme('dark', 'light'), 'dark');
  assert.equal(resolveWidgetTheme('light', 'dark'), 'light');
  assert.equal(resolveWidgetTheme('system', 'dark'), 'dark');
  assert.equal(resolveWidgetTheme('system', 'light'), 'light');
  assert.equal(resolveWidgetTheme(undefined, null), 'light');
});

test('data/hora do widget usa dia, mês, dia da semana e hora local', () => {
  assert.equal(formatWidgetWhen(new Date(2026, 11, 19, 9, 5).getTime(), NOW), 'Sáb, 19/12 · 09:05');
  assert.equal(formatWidgetWhen(new Date(2027, 0, 5, 14, 0).getTime(), NOW), 'Ter, 05/01/2027 · 14:00');
});

test('formatação de dose e nível usa vírgula decimal', () => {
  assert.equal(formatWidgetDose(2.5, 'mg'), '2,5 mg');
  assert.equal(formatWidgetDose(10, 'un'), '10 un');
  assert.equal(formatWidgetLevelValue(3.44), '3,4');
  assert.equal(formatWidgetLevelValue(0.256), '0,26');
  assert.equal(formatWidgetLevelValue(0), '0,0');
});

test('widget Próxima dose mostra medicamento, dia/hora e dose e abre a dose', () => {
  const model = computeNextDoseWidgetModel(snapshot(), NOW);
  assert.equal(model.empty, false);
  assert.equal(model.headline, 'Ozempic');
  assert.equal(model.whenText, 'Sáb, 19/12 · 09:00');
  assert.equal(model.doseText, 'Dose 2,5 mg');
  assert.equal(model.uri, 'shotsy://injection/inj_abc');
});

test('privacidade: com ocultar ligado, mostra só "Próxima aplicação"', () => {
  const model = computeNextDoseWidgetModel(snapshot({ hideMedicationName: true }), NOW);
  assert.equal(model.headline, NEXT_DOSE_HIDDEN_LABEL);
  assert.ok(!JSON.stringify(model).includes('Ozempic'));
  assert.equal(model.whenText, 'Sáb, 19/12 · 09:00');
  assert.equal(model.doseText, 'Dose 2,5 mg');
});

test('sem agenda, widget mostra "Sem próxima aplicação" e abre o planejador', () => {
  const model = computeNextDoseWidgetModel(snapshot({ nextDose: null }), NOW);
  assert.equal(model.empty, true);
  assert.equal(model.headline, NEXT_DOSE_EMPTY_LABEL);
  assert.equal(model.uri, 'shotsy://dose-planner');
});

test('widget Nível estimado mostra valor e legenda, ou estados vazios', () => {
  const value = computeLevelWidgetModel(snapshot());
  assert.equal(value.status, 'value');
  assert.equal(value.valueText, '3,4');
  assert.equal(value.unitText, 'mg');
  assert.equal(value.legend, LEVEL_WIDGET_LEGEND);
  assert.equal(value.legend, 'estimado, não é medição');
  assert.equal(value.uri, 'shotsy://progress');

  const empty = computeLevelWidgetModel(
    snapshot({ level: { hasApplications: false, hasHalfLife: false, value: null, unit: 'mg' } })
  );
  assert.equal(empty.status, 'empty');
  assert.equal(empty.headline, 'Sem aplicação registrada');
  assert.equal(empty.legend, LEVEL_WIDGET_LEGEND);
  assert.equal(empty.valueText, '');

  const noHalfLife = computeLevelWidgetModel(
    snapshot({ level: { hasApplications: true, hasHalfLife: false, value: null, unit: 'mg' } })
  );
  assert.equal(noHalfLife.status, 'no-half-life');
  assert.equal(noHalfLife.headline, 'Meia-vida não cadastrada');
});

test('snapshot vazio mantém privacidade ligada e estados vazios', () => {
  const empty = createEmptyWidgetSnapshot('dark', NOW);
  assert.equal(empty.themeMode, 'dark');
  assert.equal(empty.hideMedicationName, true);
  assert.equal(empty.nextDose, null);
  assert.equal(empty.level.hasApplications, false);
});
