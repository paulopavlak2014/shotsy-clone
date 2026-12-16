import test from 'node:test';
import assert from 'node:assert/strict';
import {
  averageNonNull,
  nutritionForGrams,
  per100FromPortion,
  proteinByDayAfterInjection,
  proteinWeekSeries,
  resolveDailyProtein,
  searchFoods,
  sumFoodEntries,
  totalsByMeal,
} from '../../src/utils/food';

const foods = [
  { id: 'a', name: 'Arroz, integral, cozido', category: 'Cereais', kcal: 123.5, protein: 2.6, carbs: 25.8, fat: 1, fiber: 2.7 },
  { id: 'b', name: 'Peito de frango, grelhado', category: 'Carnes', kcal: 165, protein: 31, carbs: 0, fat: 3.6, fiber: 0 },
  { id: 'c', name: 'Ovo, de galinha, inteiro, cozido', category: 'Ovos', kcal: 146, protein: 13.3, carbs: 0.6, fat: 9.5, fiber: 0 },
];

test('porção calcula kcal e proteína proporcionais a 100 g', () => {
  const totals = nutritionForGrams(foods[1], 150);
  assert.equal(totals.kcal, 247.5);
  assert.equal(totals.protein, 46.5);
  assert.equal(nutritionForGrams(foods[1], 0).protein, 0);
  const per100 = per100FromPortion({ kcal: 120, protein: 20, carbs: 5, fat: 3, fiber: 1 }, 60);
  assert.deepEqual(per100, { kcal: 200, protein: 33.3, carbs: 8.3, fat: 5, fiber: 1.7 });
  assert.equal(per100FromPortion({ kcal: 1, protein: 1, carbs: 1, fat: 1, fiber: 1 }, 0), null);
});

test('busca normaliza acentos/caixa e prioriza favoritos', () => {
  assert.equal(searchFoods(foods, 'arroz')[0].id, 'a');
  assert.equal(searchFoods(foods, 'FRANGO')[0].id, 'b');
  assert.equal(searchFoods(foods, 'ovo')[0].id, 'c');
  assert.equal(searchFoods(foods, '', { pinnedFirst: ['c'] })[0].id, 'c');
  assert.equal(searchFoods(foods, 'xyz').length, 0);
});

test('soma por refeição e dia', () => {
  const entries = [
    { logDate: '2026-12-15', meal: 'breakfast', foodName: 'Ovo', kcal: 146, protein: 13.3, carbs: 0.6, fat: 9.5, fiber: 0 },
    { logDate: '2026-12-15', meal: 'lunch', foodName: 'Frango', kcal: 247.5, protein: 46.5, carbs: 0, fat: 5.4, fiber: 0 },
    { logDate: '2026-12-15', meal: 'lunch', foodName: 'Arroz', kcal: 123.5, protein: 2.6, carbs: 25.8, fat: 1, fiber: 2.7 },
  ];
  const day = sumFoodEntries(entries);
  assert.equal(day.kcal, 517);
  assert.equal(day.protein, 62.4);
  const meals = totalsByMeal(entries);
  assert.equal(meals.lunch.protein, 49.1);
  assert.equal(meals.dinner.kcal, 0);
});

test('sincronia com o diário: automático recalcula; override preserva', () => {
  assert.equal(resolveDailyProtein(62.44), 62.4);
  const logs = [
    { logDate: '2026-12-13', proteinG: 80 },
    { logDate: '2026-12-14', proteinG: null },
    { logDate: '2026-12-15', proteinG: 60 },
  ];
  const now = new Date(2026, 11, 15, 12).getTime();
  const week = proteinWeekSeries(logs, 7, now);
  assert.equal(week.length, 7);
  assert.equal(week[6].value, 60);
  assert.equal(week[5].value, null);
  assert.equal(averageNonNull(week.map((p) => p.value)), 70);
});

test('proteína média por dia após a injeção', () => {
  const dose = new Date(2026, 11, 13, 9).getTime();
  const logs = [
    { logDate: '2026-12-13', proteinG: 60 },
    { logDate: '2026-12-14', proteinG: 100 },
    { logDate: '2026-12-15', proteinG: 80 },
  ];
  const series = proteinByDayAfterInjection(logs, [dose], 6);
  assert.equal(series[0].value, 60);
  assert.equal(series[1].value, 100);
  assert.equal(series[2].value, 80);
  assert.equal(series[3].count, 0);
});
