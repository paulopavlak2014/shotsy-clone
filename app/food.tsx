'use client';

import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppAlert,
  Badge,
  BarChart,
  Button,
  Card,
  Input,
  ProgressBar,
  ScreenHeader,
  ToneIcon,
  type AppIconName,
} from '@/components/ui';
import {
  useAddFoodEntry,
  useCustomFoods,
  useDailyLog,
  useDailyLogs,
  useDeleteFoodEntry,
  useDeleteSavedMeal,
  useFoodEntries,
  useFoodFavorites,
  useFoodPortions,
  useInjections,
  useRestoreFoodEntry,
  useSaveCustomFood,
  useSaveFoodPortion,
  useSaveSavedMeal,
  useSavedMeals,
  useSettings,
  useToggleFoodFavorite,
  useActiveMedication,
} from '@/hooks';
import {
  MEALS,
  averageNonNull,
  nutritionForGrams,
  per100FromPortion,
  proteinByDayAfterInjection,
  proteinWeekSeries,
  searchFoods,
  sumFoodEntries,
  totalsByMeal,
  type FoodItem,
  type MealId,
} from '@/utils/food';
import { dateKey, parseDateKey, shiftDateKey } from '@/utils/dailyLog';
import { formatDose, generateId, parseJson } from '@/utils/format';
import { themed, useTheme } from '@/theme';
import { category, categoryInk, type CategoryTone } from '@/theme/tokens';

interface TacoFile {
  items: FoodItem[];
  citation?: string;
}

type Tab = 'search' | 'custom' | 'saved' | 'quick';

function loadTaco(): FoodItem[] {
  try {
    // Carregado sob demanda: o JSON só é lido quando a tela de Alimentação abre.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const data = require('@/data/taco.json') as TacoFile;
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}

function prettyDate(key: string): string {
  const ms = parseDateKey(key);
  if (ms == null) return key;
  const text = new Date(ms).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function FoodScreen() {
  const { colors, isDark } = useTheme();
  const softTrack = isDark ? colors.cardPressed : '#ffffff';
  const mealTones: Record<string, CategoryTone> = {
    breakfast: 'glucose',
    lunch: 'effect',
    snack: 'mood',
    dinner: 'pressure',
    other: 'calendar',
  };
  const mealIcons: Record<string, AppIconName> = {
    breakfast: 'cafe',
    lunch: 'restaurant',
    snack: 'nutrition',
    dinner: 'moon',
    other: 'fast-food',
  };
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const today = dateKey(Date.now());
  const [selected, setSelected] = useState(today);
  const [undoEntry, setUndoEntry] = useState<any | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [tab, setTab] = useState<Tab>('search');
  const [mealTarget, setMealTarget] = useState<MealId>('breakfast');
  const [query, setQuery] = useState('');
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [grams, setGrams] = useState('100');
  const [portionLabel, setPortionLabel] = useState('');
  const [portionGrams, setPortionGrams] = useState('');
  const [customName, setCustomName] = useState('');
  const [customBasis, setCustomBasis] = useState<'100g' | 'portion'>('100g');
  const [customFields, setCustomFields] = useState({ kcal: '', protein: '', carbs: '', fat: '', fiber: '' });
  const [customServingGrams, setCustomServingGrams] = useState('100');
  const [quickProtein, setQuickProtein] = useState('');
  const [comboMeal, setComboMeal] = useState<MealId | null>(null);
  const [comboName, setComboName] = useState('');
  const [weekMode, setWeekMode] = useState<'week' | 'after'>('week');

  const [tacoFoods, setTacoFoods] = useState<FoodItem[]>([]);
  useEffect(() => {
    setTacoFoods(loadTaco());
  }, []);

  const { data: entries = [] } = useFoodEntries();
  const { data: customFoods = [] } = useCustomFoods();
  const { data: savedMeals = [] } = useSavedMeals();
  const { data: favorites = [] } = useFoodFavorites();
  const { data: portions = [] } = useFoodPortions();
  const { data: dailyLogs = [] } = useDailyLogs(90);
  const { data: log } = useDailyLog(selected);
  const { data: settings } = useSettings();
  const { data: activeMed } = useActiveMedication();
  const { data: injections = [] } = useInjections(activeMed?.id);

  const addEntry = useAddFoodEntry();
  const deleteEntry = useDeleteFoodEntry();
  const restoreEntry = useRestoreFoodEntry();
  const saveCustom = useSaveCustomFood();
  const toggleFavorite = useToggleFoodFavorite();
  const savePortion = useSaveFoodPortion();
  const saveSavedMeal = useSaveSavedMeal();
  const deleteSavedMeal = useDeleteSavedMeal();

  const proteinGoal = Number(settings?.dailyProteinGoalG) > 0 ? Number(settings?.dailyProteinGoalG) : 0;
  const calorieGoal = Number(settings?.dailyCalorieGoalKcal) > 0 ? Number(settings?.dailyCalorieGoalKcal) : 0;

  const allFoods = useMemo<FoodItem[]>(
    () => [
      ...customFoods.map((food) => ({
        id: `custom:${food.id}`,
        name: food.name,
        category: 'Personalizado',
        kcal: food.kcal,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        fiber: food.fiber,
      })),
      ...tacoFoods,
    ],
    [customFoods, tacoFoods]
  );
  const foodById = useMemo(() => new Map(allFoods.map((food) => [food.id, food])), [allFoods]);

  const dayEntries = useMemo(() => entries.filter((entry) => entry.logDate === selected), [entries, selected]);
  const dayTotals = useMemo(() => sumFoodEntries(dayEntries), [dayEntries]);
  const meals = useMemo(() => totalsByMeal(dayEntries), [dayEntries]);
  const favoritesSet = useMemo(() => new Set(favorites.map((fav) => fav.foodId)), [favorites]);

  const recentIds = useMemo(() => {
    const ids: string[] = [];
    for (const entry of [...entries].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))) {
      if (entry.foodId && !ids.includes(entry.foodId) && foodById.has(entry.foodId)) ids.push(entry.foodId);
      if (ids.length >= 8) break;
    }
    return ids;
  }, [entries, foodById]);

  const pinnedIds = useMemo(() => {
    const favIds = allFoods.filter((food) => favoritesSet.has(food.id)).map((food) => food.id);
    return [...favIds, ...recentIds.filter((id) => !favIds.includes(id))];
  }, [allFoods, favoritesSet, recentIds]);

  const searchResults = useMemo(() => searchFoods(allFoods, query, { limit: 40, pinnedFirst: pinnedIds }), [allFoods, query, pinnedIds]);

  const foodPortions = useMemo(
    () => (selectedFood ? portions.filter((portion) => portion.foodId === selectedFood.id) : []),
    [portions, selectedFood]
  );

  const portionPreview = selectedFood ? nutritionForGrams(selectedFood, parseFloat(grams.replace(',', '.')) || 0) : null;

  const doseTimes = useMemo(
    () =>
      injections
        .filter((injection) => injection.status === 'administered')
        .map((injection) => injection.administeredAt ?? injection.scheduledAt),
    [injections]
  );
  const weekSeries = useMemo(() => proteinWeekSeries(dailyLogs, 7), [dailyLogs]);
  const weekChart = weekSeries.map((point) => ({ label: point.label, value: point.value ?? 0 }));
  const weekAverage = averageNonNull(weekSeries.map((point) => point.value));
  const afterSeries = useMemo(() => proteinByDayAfterInjection(dailyLogs, doseTimes, 6), [dailyLogs, doseTimes]);

  const openAdd = (meal: MealId) => {
    setMealTarget(meal);
    setTab('search');
    setQuery('');
    setSelectedFood(null);
    setGrams('100');
    setPortionLabel('');
    setPortionGrams('');
    setQuickProtein('');
    setModalVisible(true);
  };

  const addFromFood = async () => {
    if (!selectedFood) return;
    const amount = parseFloat(grams.replace(',', '.')) || 0;
    if (amount <= 0) {
      AppAlert.alert('Porção inválida', 'Informe a quantidade em gramas (maior que zero).');
      return;
    }
    const totals = nutritionForGrams(selectedFood, amount);
    try {
      await addEntry.mutateAsync({
        id: generateId(),
        logDate: selected,
        meal: mealTarget,
        foodId: selectedFood.id,
        foodName: selectedFood.name,
        grams: amount,
        kcal: totals.kcal,
        protein: totals.protein,
        carbs: totals.carbs,
        fat: totals.fat,
        fiber: totals.fiber,
        source: selectedFood.id.startsWith('custom:') ? 'custom' : 'taco',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      setSelectedFood(null);
      setQuery('');
    } catch (error) {
      AppAlert.alert('Erro ao adicionar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const addQuickProtein = async () => {
    const amount = parseFloat(quickProtein.replace(',', '.')) || 0;
    if (amount <= 0) {
      AppAlert.alert('Valor inválido', 'Informe a quantidade de proteína em gramas.');
      return;
    }
    try {
      await addEntry.mutateAsync({
        id: generateId(),
        logDate: selected,
        meal: mealTarget,
        foodId: null,
        foodName: 'Proteína rápida',
        grams: null,
        kcal: 0,
        protein: amount,
        carbs: 0,
        fat: 0,
        fiber: 0,
        source: 'quick',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      setQuickProtein('');
      setModalVisible(false);
    } catch (error) {
      AppAlert.alert('Erro ao adicionar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const saveNewCustomFood = async () => {
    const name = customName.trim();
    if (!name) {
      AppAlert.alert('Nome obrigatório', 'Informe o nome do alimento.');
      return;
    }
    const parse = (text: string) => parseFloat(text.replace(',', '.')) || 0;
    let values = {
      kcal: parse(customFields.kcal),
      protein: parse(customFields.protein),
      carbs: parse(customFields.carbs),
      fat: parse(customFields.fat),
      fiber: parse(customFields.fiber),
    };
    const servingGrams = parse(customServingGrams) || 100;
    if (customBasis === 'portion') {
      const per100 = per100FromPortion(values, servingGrams);
      if (per100) values = per100;
    }
    if (values.kcal <= 0 && values.protein <= 0) {
      AppAlert.alert('Valores vazios', 'Informe ao menos calorias ou proteína.');
      return;
    }
    try {
      const id = generateId();
      await saveCustom.mutateAsync({
        id,
        name,
        kcal: values.kcal,
        protein: values.protein,
        carbs: values.carbs,
        fat: values.fat,
        fiber: values.fiber,
        servingLabel: 'porção',
        servingGrams: servingGrams,
        createdAt: Date.now(),
      });
      setCustomName('');
      setCustomFields({ kcal: '', protein: '', carbs: '', fat: '', fiber: '' });
      setSelectedFood({
        id: `custom:${id}`,
        name,
        category: 'Personalizado',
        kcal: values.kcal,
        protein: values.protein,
        carbs: values.carbs,
        fat: values.fat,
        fiber: values.fiber,
      });
      setGrams(String(servingGrams || 100));
      setTab('search');
      setQuery(name);
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const addSavedMealToMeal = async (savedMeal: (typeof savedMeals)[number]) => {
    const items = parseJson<any[]>(savedMeal.itemsJson, []);
    if (items.length === 0) return;
    try {
      for (const item of items) {
        await addEntry.mutateAsync({
          id: generateId(),
          logDate: selected,
          meal: mealTarget,
          foodId: item.foodId ?? null,
          foodName: item.foodName ?? savedMeal.name,
          grams: item.grams ?? null,
          portionLabel: item.portionLabel ?? null,
          kcal: Number(item.kcal) || 0,
          protein: Number(item.protein) || 0,
          carbs: Number(item.carbs) || 0,
          fat: Number(item.fat) || 0,
          fiber: Number(item.fiber) || 0,
          source: 'saved',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
      setModalVisible(false);
    } catch (error) {
      AppAlert.alert('Erro ao adicionar refeição', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const saveCombo = async () => {
    if (!comboMeal) return;
    const name = comboName.trim();
    if (!name) {
      AppAlert.alert('Nome obrigatório', 'Dê um nome para a refeição salva.');
      return;
    }
    const items = dayEntries
      .filter((entry) => entry.meal === comboMeal)
      .map((entry) => ({
        foodId: entry.foodId,
        foodName: entry.foodName,
        grams: entry.grams,
        portionLabel: entry.portionLabel,
        kcal: entry.kcal,
        protein: entry.protein,
        carbs: entry.carbs,
        fat: entry.fat,
        fiber: entry.fiber,
      }));
    if (items.length === 0) {
      AppAlert.alert('Refeição vazia', 'Adicione itens antes de salvar a refeição.');
      return;
    }
    try {
      await saveSavedMeal.mutateAsync({
        id: generateId(),
        name,
        itemsJson: JSON.stringify(items),
        createdAt: Date.now(),
      });
      setComboMeal(null);
      setComboName('');
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const handleDeleteEntry = async (id: string) => {
    const removed = await deleteEntry.mutateAsync(id);
    if (removed) setUndoEntry(removed);
  };

  const handleUndo = async () => {
    if (!undoEntry) return;
    const { id, ...rest } = undoEntry;
    await restoreEntry.mutateAsync({ id, ...rest });
    setUndoEntry(null);
  };

  const addPortion = async () => {
    if (!selectedFood) return;
    const amount = parseFloat(portionGrams.replace(',', '.')) || 0;
    if (!portionLabel.trim() || amount <= 0) {
      AppAlert.alert('Porção inválida', 'Informe o nome e a gramagem da porção.');
      return;
    }
    try {
      await savePortion.mutateAsync({
        id: generateId(),
        foodId: selectedFood.id,
        label: portionLabel.trim(),
        grams: amount,
        createdAt: Date.now(),
      });
      setGrams(String(amount));
      setPortionLabel('');
      setPortionGrams('');
    } catch (error) {
      AppAlert.alert('Erro ao salvar porção', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const proteinShown = log?.proteinOverride ? log.proteinG ?? 0 : dayTotals.protein;
  const selectedMealLabel = MEALS.find((meal) => meal.id === mealTarget)?.label ?? '';

  return (
    <View style={styles.root}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <ScreenHeader
          title="Alimentação"
          subtitle="Registro rápido de refeições, com foco em proteína"
          action={
            <Button variant="primary" size="small" onPress={() => openAdd('lunch')}>
              Adicionar
            </Button>
          }
        />

        {/* Navegação de data */}
        <Card style={styles.dateCard} padding={10} tone="calendar">
          <TouchableOpacity style={styles.arrow} onPress={() => setSelected(shiftDateKey(selected, -1))} accessibilityRole="button" accessibilityLabel="Dia anterior">
            <Ionicons name="chevron-back" size={20} color="#3f3f46" />
          </TouchableOpacity>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={styles.dateLabel}>{prettyDate(selected)}</Text>
            <Text style={styles.dateSub}>{selected === today ? 'Hoje' : 'Dia selecionado'}</Text>
          </View>
          {selected !== today && (
            <TouchableOpacity style={styles.todayChip} onPress={() => setSelected(today)} accessibilityRole="button">
              <Text style={styles.todayChipText}>Hoje</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.arrow} onPress={() => setSelected(shiftDateKey(selected, 1))} accessibilityRole="button" accessibilityLabel="Próximo dia">
            <Ionicons name="chevron-forward" size={20} color="#3f3f46" />
          </TouchableOpacity>
        </Card>

        {undoEntry && (
          <Card style={styles.undoCard} padding={12}>
            <Text style={styles.undoText}>Item removido: {undoEntry.foodName}</Text>
            <Button variant="ghost" size="small" onPress={handleUndo}>
              Desfazer
            </Button>
          </Card>
        )}

        {/* Resumo do dia */}
        <Card style={styles.summaryCard} padding={16} tone="stock">
          <View style={styles.summaryHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <ToneIcon name="nutrition" tone="stock" />
                <Text style={[styles.summaryTitle, { color: categoryInk.stock }]}>Resumo do dia</Text>
              </View>
              <Text style={[styles.summarySub, { color: colors.textBody }]}>
                Refeições: {dayTotals.kcal.toLocaleString('pt-BR')} kcal · {dayTotals.protein.toLocaleString('pt-BR')} g de proteína
              </Text>
            </View>
            {log?.proteinOverride ? (
              <Badge variant="warning" size="small">proteína manual no Diário</Badge>
            ) : (
              <Badge variant="brand" size="small">proteína sincronizada</Badge>
            )}
          </View>

          <View style={styles.progressBlock}>
            <View style={styles.progressTop}>
              <Text style={styles.progressLabel}>Proteína</Text>
              <Text style={styles.progressValue}>
                {proteinShown.toLocaleString('pt-BR')} g{proteinGoal > 0 ? ` / ${proteinGoal} g` : ''}
              </Text>
            </View>
            <ProgressBar value={proteinGoal > 0 ? proteinShown / proteinGoal : 0} color={category.stock} trackColor={softTrack} accessibilityLabel="Progresso da meta de proteína" />
          </View>
          {calorieGoal > 0 && (
            <View style={styles.progressBlock}>
              <View style={styles.progressTop}>
                <Text style={styles.progressLabel}>Calorias</Text>
                <Text style={styles.progressValue}>
                  {dayTotals.kcal.toLocaleString('pt-BR')} / {calorieGoal.toLocaleString('pt-BR')} kcal
                </Text>
              </View>
              <ProgressBar value={dayTotals.kcal / calorieGoal} color={category.glucose} trackColor={softTrack} accessibilityLabel="Progresso da meta de calorias" />
            </View>
          )}
          {proteinGoal === 0 && (
            <Text style={styles.summarySub}>Defina metas em Ajustes → Metas diárias para acompanhar o progresso.</Text>
          )}
        </Card>

        <View style={[styles.columns, wide && styles.columnsWide]}>
          {/* Refeições */}
          <View style={[styles.column, wide && styles.columnMain]}>
            {MEALS.map((meal) => {
              const mealEntries = dayEntries.filter((entry) => entry.meal === meal.id);
              const totals = meals[meal.id];
              const mealTone = mealTones[meal.id] ?? 'calendar';
              return (
                <Card
                  key={meal.id}
                  style={styles.mealCard}
                  padding={14}
                  tone={mealTone}
                >
                  <View style={styles.mealHeader}>
                    <ToneIcon name={mealIcons[meal.id] ?? 'restaurant'} tone={mealTone} boxSize={34} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.mealTitle, { color: categoryInk[mealTone] }]}>
                        {meal.label}
                      </Text>
                      <Text style={[styles.mealTotals, { color: colors.textBody }]}>
                        {totals.protein.toLocaleString('pt-BR')} g proteína · {totals.kcal.toLocaleString('pt-BR')} kcal
                      </Text>
                    </View>
                    {mealEntries.length > 0 && (
                      <TouchableOpacity
                        style={styles.iconGhost}
                        onPress={() => {
                          setComboMeal(meal.id);
                          setComboName(meal.label);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Salvar ${meal.label} como refeição salva`}
                      >
                        <Ionicons name="bookmark-outline" size={18} color="#0369a1" />
                      </TouchableOpacity>
                    )}
                    <Button variant="outline" size="small" onPress={() => openAdd(meal.id)}>
                      Adicionar
                    </Button>
                  </View>

                  {mealEntries.length === 0 ? (
                    <Text style={styles.mealEmpty}>Nada registrado em {meal.label.toLowerCase()}.</Text>
                  ) : (
                    mealEntries.map((entry) => (
                      <View key={entry.id} style={styles.entryRow}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.entryName} numberOfLines={2}>{entry.foodName}</Text>
                          <Text style={styles.entryMeta}>
                            {entry.source === 'quick'
                              ? `${formatDose(Number(entry.protein) || 0, 'g')} de proteína`
                              : entry.grams != null
                              ? `${String(entry.grams).replace('.', ',')} g${entry.portionLabel ? ` · ${entry.portionLabel}` : ''}`
                              : entry.portionLabel ?? ''}
                            {' · '}
                            {formatDose(Number(entry.protein) || 0, 'g')} proteína · {Math.round(Number(entry.kcal) || 0)} kcal
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={styles.iconGhost}
                          onPress={() => handleDeleteEntry(entry.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remover ${entry.foodName}`}
                        >
                          <Ionicons name="trash-outline" size={18} color="#dc2626" />
                        </TouchableOpacity>
                      </View>
                    ))
                  )}
                </Card>
              );
            })}
          </View>

          {/* Semana */}
          <View style={[styles.column, wide && styles.columnSide]}>
            <Card style={styles.weekCard} padding={16} tone="stock">
              <View style={styles.titleRow}>
                <ToneIcon name="bar-chart" tone="stock" />
                <Text style={[styles.summaryTitle, { color: categoryInk.stock }]}>Proteína na semana</Text>
              </View>
              <View style={styles.modeRow}>
                {([
                  ['week', 'Últimos 7 dias'],
                  ['after', 'Por dia após aplicação'],
                ] as const).map(([mode, label]) => {
                  const active = weekMode === mode;
                  return (
                    <TouchableOpacity
                      key={mode}
                      style={[styles.modeChip, active && styles.modeChipActive]}
                      onPress={() => setWeekMode(mode)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {weekMode === 'week' ? (
                <>
                  <BarChart
                    data={weekChart}
                    height={100}
                    color={category.stock}
                    goal={proteinGoal > 0 ? proteinGoal : null}
                    accessibilityLabel="Proteína por dia nos últimos 7 dias"
                  />
                  <Text style={styles.weekHint}>
                    {weekAverage != null ? `Média dos últimos 7 dias: ${weekAverage.toLocaleString('pt-BR')} g` : 'Sem registros de proteína ainda.'}
                    {proteinGoal > 0 ? ` · Meta: ${proteinGoal} g (linha tracejada)` : ''}
                  </Text>
                </>
              ) : (
                <>
                  <BarChart
                    data={afterSeries.map((point) => ({ label: point.label, value: point.value }))}
                    height={100}
                    color={category.stock}
                    accessibilityLabel="Proteína média por dia após a aplicação"
                  />
                  <Text style={styles.weekHint}>
                    Média de proteína do diário por dia após a última aplicação (D0 = dia da aplicação). Apenas descritivo, sem interpretação clínica.
                  </Text>
                </>
              )}
            </Card>

            {savedMeals.length > 0 && (
              <Card style={styles.weekCard} padding={16} tone="effect">
                <View style={styles.titleRow}>
                  <ToneIcon name="bookmark" tone="effect" />
                  <Text style={[styles.summaryTitle, { color: categoryInk.effect }]}>Refeições salvas</Text>
                </View>
                {savedMeals.map((saved) => (
                  <View key={saved.id} style={styles.savedRow}>
                    <Text style={styles.savedName} numberOfLines={1}>{saved.name}</Text>
                    <Button
                      variant="ghost"
                      size="small"
                      onPress={() => {
                        setMealTarget('lunch');
                        addSavedMealToMeal(saved);
                      }}
                    >
                      Adicionar
                    </Button>
                    <TouchableOpacity
                      style={styles.iconGhost}
                      onPress={() =>
                        AppAlert.alert('Excluir refeição salva', `Remover "${saved.name}"?`, [
                          { text: 'Cancelar', style: 'cancel' },
                          { text: 'Excluir', style: 'destructive', onPress: () => deleteSavedMeal.mutate(saved.id) },
                        ])
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Excluir refeição salva ${saved.name}`}
                    >
                      <Ionicons name="trash-outline" size={16} color="#dc2626" />
                    </TouchableOpacity>
                  </View>
                ))}
              </Card>
            )}
          </View>
        </View>

        <Text style={styles.disclaimer}>
          Registro pessoal de alimentação. Valores da TACO 4ª edição (NEPA/UNICAMP, 2011) são médias por 100 g e não substituem orientação nutricional. O app não interpreta valores nem prescreve dieta.
        </Text>
      </ScrollView>

      {/* Modal adicionar alimento */}
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setModalVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selectedFood ? selectedFood.name : `Adicionar em ${selectedMealLabel}`}</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} accessibilityLabel="Fechar" hitSlop={10}>
                <Ionicons name="close-outline" size={24} color="#71717a" />
              </TouchableOpacity>
            </View>

            {!selectedFood && (
              <View style={styles.tabs}>
                {([
                  ['search', 'Buscar'],
                  ['custom', 'Personalizado'],
                  ['saved', 'Salvos'],
                  ['quick', 'Só proteína'],
                ] as const).map(([id, label]) => (
                  <TouchableOpacity
                    key={id}
                    style={[styles.tab, tab === id && styles.tabActive]}
                    onPress={() => setTab(id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: tab === id }}
                  >
                    <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              {!selectedFood && (
                <View style={styles.mealPickRow}>
                  {MEALS.map((meal) => {
                    const active = mealTarget === meal.id;
                    return (
                      <TouchableOpacity
                        key={meal.id}
                        style={[styles.mealChip, active && styles.mealChipActive]}
                        onPress={() => setMealTarget(meal.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.mealChipText, active && styles.mealChipTextActive]}>{meal.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {selectedFood ? (
                <>
                  <Text style={styles.foodCategory}>
                    {(selectedFood.category ?? 'Alimento')} · por 100 g: {Math.round(selectedFood.kcal)} kcal · {String(selectedFood.protein).replace('.', ',')} g proteína
                  </Text>
                  <Input
                    label="Quantidade (g)"
                    value={grams}
                    onChangeText={setGrams}
                    keyboardType="decimal-pad"
                    autoFocus
                  />
                  {foodPortions.length > 0 && (
                    <View style={styles.portionList}>
                      {foodPortions.map((portion) => (
                        <TouchableOpacity
                          key={portion.id}
                          style={[styles.portionChip, Math.abs((parseFloat(grams.replace(',', '.')) || 0) - portion.grams) < 0.01 && styles.portionChipActive]}
                          onPress={() => setGrams(String(portion.grams))}
                          accessibilityRole="button"
                        >
                          <Text style={styles.portionChipText}>{portion.label} ({String(portion.grams).replace('.', ',')} g)</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                  <View style={styles.portionAddRow}>
                    <Input
                      label="Porção caseira (opcional)"
                      value={portionLabel}
                      onChangeText={setPortionLabel}
                      placeholder="Ex.: colher de sopa"
                      style={{ flex: 1.3 }}
                    />
                    <Input
                      label="Gramas"
                      value={portionGrams}
                      onChangeText={setPortionGrams}
                      placeholder="Ex.: 25"
                      keyboardType="decimal-pad"
                      style={{ flex: 0.7 }}
                    />
                    <Button variant="outline" size="small" onPress={addPortion} style={{ alignSelf: 'flex-end' }}>
                      Salvar porção
                    </Button>
                  </View>
                  {portionPreview && (
                    <Card padding={12} style={styles.previewBox}>
                      <Text style={styles.previewTitle}>
                        {Math.round(portionPreview.kcal)} kcal · {String(portionPreview.protein).replace('.', ',')} g de proteína
                      </Text>
                      <Text style={styles.previewSub}>
                        Carboidratos {String(portionPreview.carbs).replace('.', ',')} g · gordura {String(portionPreview.fat).replace('.', ',')} g · fibra {String(portionPreview.fiber).replace('.', ',')} g
                      </Text>
                    </Card>
                  )}
                  <View style={styles.modalActions}>
                    <Button variant="outline" onPress={() => setSelectedFood(null)}>
                      Voltar
                    </Button>
                    <Button variant="primary" onPress={addFromFood} loading={addEntry.isPending}>
                      Adicionar em {selectedMealLabel}
                    </Button>
                  </View>
                </>
              ) : tab === 'search' ? (
                <>
                  <Input
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Buscar alimento (ex.: frango, arroz, ovo)"
                    autoCapitalize="none"
                    accessibilityLabel="Buscar alimento"
                  />
                  {query.trim() === '' && pinnedIds.length > 0 && (
                    <Text style={styles.hintText}>Favoritos e recentes aparecem primeiro.</Text>
                  )}
                  {searchResults.length === 0 ? (
                    <Text style={styles.hintText}>Nenhum alimento encontrado. Use “Personalizado” para criar.</Text>
                  ) : (
                    searchResults.map((food) => {
                      const favorite = favoritesSet.has(food.id);
                      return (
                        <View key={food.id} style={styles.foodRow}>
                          <TouchableOpacity style={{ flex: 1 }} onPress={() => { setSelectedFood(food); setGrams('100'); }} accessibilityRole="button" accessibilityLabel={`Selecionar ${food.name}`}>
                            <Text style={styles.foodName}>{food.name}</Text>
                            <Text style={styles.foodMeta}>
                              {Math.round(food.kcal)} kcal · {String(food.protein).replace('.', ',')} g proteína / 100 g
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.starButton}
                            onPress={() => toggleFavorite.mutate({ foodId: food.id, favorite })}
                            accessibilityRole="button"
                            accessibilityLabel={favorite ? `Remover ${food.name} dos favoritos` : `Favoritar ${food.name}`}
                          >
                            <Ionicons name={favorite ? 'star' : 'star-outline'} size={20} color={favorite ? '#f59e0b' : '#a3a3a3'} />
                          </TouchableOpacity>
                        </View>
                      );
                    })
                  )}
                </>
              ) : tab === 'custom' ? (
                <>
                  <Input label="Nome do alimento" value={customName} onChangeText={setCustomName} placeholder="Ex.: Whey caseiro" />
                  <View style={styles.modeRow}>
                    {([
                      ['100g', 'Valores por 100 g'],
                      ['portion', 'Valores por porção'],
                    ] as const).map(([mode, label]) => {
                      const active = customBasis === mode;
                      return (
                        <TouchableOpacity
                          key={mode}
                          style={[styles.modeChip, active && styles.modeChipActive]}
                          onPress={() => setCustomBasis(mode)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {customBasis === 'portion' && (
                    <Input
                      label="Gramas da porção"
                      value={customServingGrams}
                      onChangeText={setCustomServingGrams}
                      keyboardType="decimal-pad"
                      placeholder="Ex.: 30"
                    />
                  )}
                  <View style={styles.customGrid}>
                    <Input label="Calorias (kcal)" value={customFields.kcal} onChangeText={(v) => setCustomFields({ ...customFields, kcal: v })} keyboardType="decimal-pad" style={{ flexBasis: '46%', flexGrow: 1 }} />
                    <Input label="Proteína (g)" value={customFields.protein} onChangeText={(v) => setCustomFields({ ...customFields, protein: v })} keyboardType="decimal-pad" style={{ flexBasis: '46%', flexGrow: 1 }} />
                    <Input label="Carboidratos (g)" value={customFields.carbs} onChangeText={(v) => setCustomFields({ ...customFields, carbs: v })} keyboardType="decimal-pad" style={{ flexBasis: '46%', flexGrow: 1 }} />
                    <Input label="Gordura (g)" value={customFields.fat} onChangeText={(v) => setCustomFields({ ...customFields, fat: v })} keyboardType="decimal-pad" style={{ flexBasis: '46%', flexGrow: 1 }} />
                    <Input label="Fibra (g)" value={customFields.fiber} onChangeText={(v) => setCustomFields({ ...customFields, fiber: v })} keyboardType="decimal-pad" style={{ flexBasis: '46%', flexGrow: 1 }} />
                  </View>
                  <Button variant="primary" onPress={saveNewCustomFood} loading={saveCustom.isPending}>
                    Salvar e escolher quantidade
                  </Button>
                </>
              ) : tab === 'saved' ? (
                savedMeals.length === 0 ? (
                  <Text style={styles.hintText}>Nenhuma refeição salva ainda. Adicione itens a uma refeição e toque no marcador para salvar o combo.</Text>
                ) : (
                  savedMeals.map((saved) => (
                    <View key={saved.id} style={styles.savedRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.savedName}>{saved.name}</Text>
                        <Text style={styles.foodMeta}>{parseJson<any[]>(saved.itemsJson, []).length} item(ns)</Text>
                      </View>
                      <Button variant="primary" size="small" onPress={() => addSavedMealToMeal(saved)}>
                        Adicionar
                      </Button>
                    </View>
                  ))
                )
              ) : (
                <>
                  <Text style={styles.hintText}>Para shake, whey ou quando você só quer registrar a proteína sem escolher alimento.</Text>
                  <Input label="Proteína (g)" value={quickProtein} onChangeText={setQuickProtein} keyboardType="decimal-pad" placeholder="Ex.: 25" autoFocus />
                  <Button variant="primary" onPress={addQuickProtein} loading={addEntry.isPending}>
                    Adicionar {quickProtein || '0'} g em {selectedMealLabel}
                  </Button>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal salvar combo */}
      <Modal visible={comboMeal != null} animationType="fade" transparent onRequestClose={() => setComboMeal(null)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setComboMeal(null)} />
          <View style={[styles.modalContent, { maxHeight: '60%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Salvar refeição</Text>
              <TouchableOpacity onPress={() => setComboMeal(null)} accessibilityLabel="Fechar" hitSlop={10}>
                <Ionicons name="close-outline" size={24} color="#71717a" />
              </TouchableOpacity>
            </View>
            <View style={styles.modalBody}>
              <Text style={styles.hintText}>Os itens desta refeição serão salvos como um combo para repetir com um toque.</Text>
              <Input label="Nome da refeição" value={comboName} onChangeText={setComboName} placeholder="Ex.: Café da manhã padrão" />
              <Button variant="primary" onPress={saveCombo} loading={saveSavedMeal.isPending}>
                Salvar refeição
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themed({
  root: { flex: 1, backgroundColor: '#ffffff' },
  scroll: { flex: 1, backgroundColor: '#ffffff' },
  content: { padding: 20, paddingBottom: 90, gap: 14 },
  dateCard: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dateLabel: { fontSize: 15, fontWeight: '700', color: '#171717', textAlign: 'center' },
  dateSub: { fontSize: 11.5, color: '#6b6b6b' },
  todayChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: '#e0f2fe' },
  todayChipText: { fontSize: 12, fontWeight: '700', color: '#0369a1' },
  undoCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#e0f2fe' },
  undoText: { flex: 1, fontSize: 12.5, fontWeight: '600', color: '#075985' },
  summaryCard: { gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  summaryTitle: { fontSize: 16, fontWeight: '700', color: '#171717' },
  summarySub: { fontSize: 12.5, color: '#6b6b6b', marginTop: 2, lineHeight: 17 },
  progressBlock: { gap: 4 },
  progressTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  progressLabel: { fontSize: 13, fontWeight: '600', color: '#404040' },
  progressValue: { fontSize: 13, fontWeight: '700', color: '#171717' },
  columns: { gap: 14 },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { gap: 12 },
  columnMain: { flex: 1.3 },
  columnSide: { flex: 1 },
  mealCard: { gap: 8 },
  mealHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mealTitle: { fontSize: 15, fontWeight: '700', color: '#171717' },
  mealTotals: { fontSize: 12, color: '#6b6b6b', marginTop: 1 },
  mealEmpty: { fontSize: 12.5, color: '#6b6b6b' },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#ececec' },
  entryName: { fontSize: 13.5, fontWeight: '600', color: '#171717' },
  entryMeta: { fontSize: 11.5, color: '#6b6b6b', marginTop: 1, lineHeight: 16 },
  iconGhost: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  weekCard: { gap: 10 },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modeChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  modeChipActive: { backgroundColor: '#e0f2fe' },
  modeChipText: { fontSize: 12, fontWeight: '600', color: '#6b6b6b' },
  modeChipTextActive: { color: '#0369a1', fontWeight: '700' },
  weekHint: { fontSize: 11.5, color: '#6b6b6b', lineHeight: 16 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#ececec' },
  savedName: { flex: 1, fontSize: 13.5, fontWeight: '600', color: '#171717' },
  disclaimer: { fontSize: 11, color: '#6b6b6b', lineHeight: 15 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modalContent: { backgroundColor: '#fff', borderRadius: 22, width: '100%', maxWidth: 560, maxHeight: '92%', overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#ececec', gap: 8 },
  modalTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: '#171717' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 16, paddingTop: 12 },
  tab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  tabActive: { backgroundColor: '#0369a1' },
  tabText: { fontSize: 12.5, fontWeight: '600', color: '#6b6b6b' },
  tabTextActive: { color: '#ffffff', fontWeight: '700' },
  modalBody: { padding: 16, gap: 12 },
  mealPickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mealChip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: '#f0f0f0' },
  mealChipActive: { backgroundColor: '#e0f2fe' },
  mealChipText: { fontSize: 12, fontWeight: '600', color: '#52525b' },
  mealChipTextActive: { color: '#0369a1', fontWeight: '700' },
  hintText: { fontSize: 12.5, color: '#6b6b6b', lineHeight: 18 },
  foodRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  foodName: { fontSize: 14, fontWeight: '600', color: '#171717' },
  foodMeta: { fontSize: 12, color: '#6b6b6b', marginTop: 2 },
  foodCategory: { fontSize: 12, color: '#6b6b6b', lineHeight: 17 },
  starButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  portionList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  portionChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  portionChipActive: { backgroundColor: '#e0f2fe' },
  portionChipText: { fontSize: 12, fontWeight: '600', color: '#0369a1' },
  portionAddRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  previewBox: { backgroundColor: '#e0f2fe', gap: 2 },
  previewTitle: { fontSize: 15, fontWeight: '700', color: '#075985' },
  previewSub: { fontSize: 12, color: '#075985' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  customGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
