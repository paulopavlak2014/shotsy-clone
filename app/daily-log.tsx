import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { AppAlert, BarChart, Button, Card, Input, ProgressBar, ScreenHeader, ToneIcon, toneFromCategoryColor } from '@/components/ui';
import { useActiveMedication, useDailyLog, useDailyLogs, useDeleteDailyLog, useFoodEntries, useInjections, useSaveDailyLog, useSettings, useUpdateSetting } from '@/hooks';
import { sumFoodEntries } from '@/utils/food';
import {
  dateKey,
  monthLabel,
  monthMatrix,
  normalizeAmount,
  normalizeScale,
  parseDateKey,
  scaleLabel,
  shiftDateKey,
  WEEKLY_FIELDS,
  weeklySeries,
  averageByDayAfterInjection,
  type DailyScaleField,
} from '@/utils/dailyLog';
import { themed, useTheme } from '@/theme';
import { categoryInk } from '@/theme/tokens';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function prettyDate(key: string): string {
  const ms = parseDateKey(key);
  if (ms == null) return key;
  return capitalize(
    new Date(ms).toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
    })
  );
}

/** Deixa só a primeira letra maiúscula ("dezembro de 2026" → "Dezembro de 2026"). */
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function ScaleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <View style={styles.scaleRow}>
      <View style={styles.scaleTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.scaleLabel}>{label}</Text>
          {hint ? <Text style={styles.scaleHint}>{hint}</Text> : null}
        </View>
        <Text style={styles.scaleValue}>{scaleLabel(value)}</Text>
      </View>
      <View style={styles.scaleOptions}>
        {[1, 2, 3, 4, 5].map((option) => {
          const selected = value === option;
          return (
            <TouchableOpacity
              key={option}
              style={[styles.scaleOption, selected && styles.scaleOptionSelected]}
              onPress={() => onChange(selected ? null : option)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}: ${option} de 5`}
            >
              <Text style={[styles.scaleOptionText, selected && styles.scaleOptionTextSelected]}>
                {option}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export default function DailyLogScreen() {
  const { isDark } = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= 880;

  const today = dateKey(Date.now());

  const [selected, setSelected] = useState(today);
  const todayDate = new Date(parseDateKey(today) as number);
  const [cursor, setCursor] = useState(() => ({
    year: todayDate.getFullYear(),
    month: todayDate.getMonth(),
  }));

  const { data: logs = [] } = useDailyLogs(365);
  const { data: log, isLoading: logLoading } = useDailyLog(selected);
  const saveLog = useSaveDailyLog();
  const deleteLog = useDeleteDailyLog();
  const { data: settings } = useSettings();
  const updateSetting = useUpdateSetting();
  const { data: activeMed } = useActiveMedication();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: foodEntries = [] } = useFoodEntries();
  const foodDayTotal = sumFoodEntries(foodEntries.filter((entry) => entry.logDate === selected)).protein;
  const navigation = useNavigation();

  const [appetite, setAppetite] = useState<number | null>(null);
  const [foodNoise, setFoodNoise] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [mood, setMood] = useState<number | null>(null);
  const [water, setWater] = useState('');
  const [protein, setProtein] = useState('');
  const [calories, setCalories] = useState('');
  const [notes, setNotes] = useState('');
  const [weeklyField, setWeeklyField] = useState<DailyScaleField>('appetite');
  const [weeklyMode, setWeeklyMode] = useState<'week' | 'after'>('week');
  const [draftRestored, setDraftRestored] = useState(false);
  const [proteinTouched, setProteinTouched] = useState(false);
  const [forceAutoProtein, setForceAutoProtein] = useState(false);
  const [savedProteinOverride, setSavedProteinOverride] = useState(false);
  const draftCheckedRef = useRef<string>('');
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const waterGoal = Number(settings?.dailyWaterGoalMl) > 0 ? Number(settings?.dailyWaterGoalMl) : 2000;
  const proteinGoal = Number(settings?.dailyProteinGoalG) > 0 ? Number(settings?.dailyProteinGoalG) : 0;
  const waterValue = normalizeAmount(water, 20000) ?? 0;
  const proteinValue = normalizeAmount(protein, 500) ?? 0;

  // Carrega o registro do dia selecionado (ou limpa, se não houver).
  useEffect(() => {
    setAppetite(log?.appetite ?? null);
    setFoodNoise(log?.foodNoise ?? null);
    setEnergy(log?.energy ?? null);
    setMood(log?.mood ?? null);
    setWater(log?.waterMl != null ? String(log.waterMl) : '');
    setProtein(log?.proteinG != null ? String(log.proteinG) : '');
    setCalories(log?.calories != null ? String(log.calories) : '');
    setNotes(log?.notes ?? '');
    setDraftRestored(false);
    setProteinTouched(false);
    setForceAutoProtein(false);
    setSavedProteinOverride(!!log?.proteinOverride);
  }, [log, selected]);

  // Restaura rascunho não salvo uma vez por dia.
  useEffect(() => {
    if (settings === undefined || logLoading) return;
    if (draftCheckedRef.current === selected) return;
    draftCheckedRef.current = selected;
    const raw = settings[`dailyDraft:${selected}`];
    if (typeof raw !== 'string' || !raw.trim()) return;
    try {
      const draft = JSON.parse(raw);
      setAppetite(draft.appetite ?? null);
      setFoodNoise(draft.foodNoise ?? null);
      setEnergy(draft.energy ?? null);
      setMood(draft.mood ?? null);
      setWater(draft.water ?? '');
      setProtein(draft.protein ?? '');
      setCalories(draft.calories ?? '');
      setNotes(draft.notes ?? '');
      setDraftRestored(true);
    } catch {
      // rascunho inválido: ignora
    }
  }, [settings, selected, logLoading]);

  const loggedDays = useMemo(() => new Set(logs.map((entry) => entry.logDate)), [logs]);
  const monthLogs = useMemo(
    () => logs.filter((entry) => entry.logDate.startsWith(`${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`)).length,
    [logs, cursor]
  );

  const savedWater = log?.waterMl != null ? String(log.waterMl) : '';
  const savedProtein = log?.proteinG != null ? String(log.proteinG) : '';
  const savedCalories = log?.calories != null ? String(log.calories) : '';
  const isDirty =
    appetite !== (log?.appetite ?? null) ||
    foodNoise !== (log?.foodNoise ?? null) ||
    energy !== (log?.energy ?? null) ||
    mood !== (log?.mood ?? null) ||
    water !== savedWater ||
    protein !== savedProtein ||
    calories !== savedCalories ||
    notes !== (log?.notes ?? '');

  const draftKey = (key: string) => `dailyDraft:${key}`;
  const clearDraft = (key: string) => {
    if (typeof settings?.[draftKey(key)] === 'string' && settings?.[draftKey(key)]) {
      updateSetting.mutate({ key: draftKey(key), value: '' });
    }
  };

  // Autosave do rascunho (debounce 700 ms), apenas quando há alterações não salvas.
  useEffect(() => {
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    if (!isDirty) return;
    draftTimerRef.current = setTimeout(() => {
      updateSetting.mutate({
        key: draftKey(selected),
        value: JSON.stringify({ appetite, foodNoise, energy, mood, water, protein, calories, notes }),
      });
    }, 700);
    return () => {
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirty, selected, appetite, foodNoise, energy, mood, water, protein, calories, notes]);

  const applySelectKey = (key: string) => {
    setSelected(key);
    const ms = parseDateKey(key);
    if (ms != null) {
      const date = new Date(ms);
      setCursor({ year: date.getFullYear(), month: date.getMonth() });
    }
  };

  const changeMonth = (delta: number) => {
    const date = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: date.getFullYear(), month: date.getMonth() });
  };

  const useAutoProtein = async () => {
    try {
      await saveLog.mutateAsync({
        logDate: selected,
        appetite: normalizeScale(appetite),
        foodNoise: normalizeScale(foodNoise),
        energy: normalizeScale(energy),
        mood: normalizeScale(mood),
        waterMl: normalizeAmount(water, 20000),
        proteinG: foodDayTotal,
        calories: normalizeAmount(calories, 20000),
        proteinOverride: false,
        notes: notes.trim() || null,
      });
      setProtein(String(foodDayTotal));
      setProteinTouched(false);
      setForceAutoProtein(false);
      setSavedProteinOverride(false);
      AppAlert.alert('Proteína sincronizada', 'O campo voltou a usar o total das refeições.');
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const handleSave = async (): Promise<boolean> => {
    const waterMl = normalizeAmount(water, 20000);
    const proteinG = normalizeAmount(protein, 500);
    const caloriesKcal = normalizeAmount(calories, 20000);

    if (water.trim() && waterMl == null) {
      AppAlert.alert('Valor inválido', 'Informe a água em ml (0 a 20000).');
      return false;
    }
    if (protein.trim() && proteinG == null) {
      AppAlert.alert('Valor inválido', 'Informe a proteína em gramas (0 a 500).');
      return false;
    }
    if (calories.trim() && caloriesKcal == null) {
      AppAlert.alert('Valor inválido', 'Informe as calorias em kcal (0 a 20000).');
      return false;
    }

    const hasContent =
      appetite != null ||
      foodNoise != null ||
      energy != null ||
      mood != null ||
      waterMl != null ||
      proteinG != null ||
      caloriesKcal != null ||
      notes.trim().length > 0;

    if (!hasContent) {
      AppAlert.alert('Nada para salvar', 'Preencha pelo menos um campo do dia.');
      return false;
    }

    try {
      // Proteína: se o usuário não tocou no campo, preserva o override existente.
      // Se limpou o campo ou tocou em "usar total das refeições", volta ao automático.
      const clearedProtein = proteinTouched && !protein.trim();
      const nextOverride = forceAutoProtein || clearedProtein ? false : proteinTouched ? true : savedProteinOverride;
      const finalProtein = nextOverride ? proteinG : proteinTouched && !clearedProtein ? proteinG : proteinG;

      await saveLog.mutateAsync({
        logDate: selected,
        appetite: normalizeScale(appetite),
        foodNoise: normalizeScale(foodNoise),
        energy: normalizeScale(energy),
        mood: normalizeScale(mood),
        waterMl,
        proteinG: clearedProtein || forceAutoProtein ? foodDayTotal : finalProtein,
        calories: caloriesKcal,
        proteinOverride: nextOverride,
        notes: notes.trim() || null,
      });
      setSavedProteinOverride(nextOverride);
      setProteinTouched(false);
      setForceAutoProtein(false);
      clearDraft(selected);
      setDraftRestored(false);
      AppAlert.alert('Salvo', 'Registro do dia atualizado.');
      return true;
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
      return false;
    }
  };

  const handleDelete = () => {
    if (!log) return;
    AppAlert.alert('Excluir registro', 'Remover o registro deste dia?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          await deleteLog.mutateAsync(log.id);
          clearDraft(selected);
          setDraftRestored(false);
        },
      },
    ]);
  };

  const discardDraft = () => {
    clearDraft(selected);
    setAppetite(log?.appetite ?? null);
    setFoodNoise(log?.foodNoise ?? null);
    setEnergy(log?.energy ?? null);
    setMood(log?.mood ?? null);
    setWater(savedWater);
    setProtein(savedProtein);
    setCalories(savedCalories);
    setNotes(log?.notes ?? '');
    setDraftRestored(false);
  };

  const selectKey = (key: string) => {
    if (key === selected) return;
    if (!isDirty) {
      applySelectKey(key);
      return;
    }
    AppAlert.alert('Alterações não salvas', 'Deseja salvar este dia antes de trocar?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Descartar',
        style: 'destructive',
        onPress: () => {
          clearDraft(selected);
          applySelectKey(key);
        },
      },
      {
        text: 'Salvar e sair',
        onPress: async () => {
          const ok = await handleSave();
          if (ok) applySelectKey(key);
        },
      },
    ]);
  };

  const moveSelected = (days: number) => selectKey(shiftDateKey(selected, days));

  // Aviso ao sair da tela com alterações não salvas.
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove' as never, (event: any) => {
      if (!isDirty) return;
      event.preventDefault();
      AppAlert.alert('Alterações não salvas', 'Você tem alterações não salvas neste dia.', [
        { text: 'Continuar editando', style: 'cancel' },
        {
          text: 'Descartar e sair',
          style: 'destructive',
          onPress: () => {
            clearDraft(selected);
            navigation.dispatch(event.data.action);
          },
        },
        {
          text: 'Salvar e sair',
          onPress: async () => {
            const ok = await handleSave();
            if (ok) navigation.dispatch(event.data.action);
          },
        },
      ]);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, isDirty, selected, appetite, foodNoise, energy, mood, water, protein, calories, notes]);

  const addWater = (delta: number) => {
    const next = Math.max(0, Math.min(20000, (normalizeAmount(water, 20000) ?? 0) + delta));
    setWater(String(next));
  };
  const addProtein = (delta: number) => {
    const next = Math.max(0, Math.min(500, (normalizeAmount(protein, 500) ?? 0) + delta));
    setProtein(String(next));
    setProteinTouched(true);
  };

  const doseTimes = useMemo(
    () =>
      injections
        .filter((injection) => injection.status === 'administered')
        .map((injection) => injection.administeredAt ?? injection.scheduledAt),
    [injections]
  );
  const weekSeries = useMemo(() => weeklySeries(logs, weeklyField, 7), [logs, weeklyField]);
  const afterSeries = useMemo(
    () => averageByDayAfterInjection(logs, weeklyField, doseTimes, 6),
    [logs, weeklyField, doseTimes]
  );
  const chartData =
    weeklyMode === 'week'
      ? weekSeries.map((point) => ({ label: point.label, value: point.value ?? 0 }))
      : afterSeries.map((point) => ({ label: point.label, value: point.value }));
  const hasChartData =
    weeklyMode === 'week' ? weekSeries.some((point) => point.value != null) : afterSeries.some((point) => point.count > 0);
  const weeklyMeta = WEEKLY_FIELDS.find((item) => item.key === weeklyField) ?? WEEKLY_FIELDS[0];
  const weeklyTone = toneFromCategoryColor(weeklyMeta.color) ?? 'diary';

  const calendar = (
    <Card style={styles.calendarCard} tone="calendar">
      <View style={styles.calendarHeader}>
        <TouchableOpacity
          onPress={() => changeMonth(-1)}
          style={styles.arrow}
          accessibilityRole="button"
          accessibilityLabel="Mês anterior"
        >
          <Ionicons name="chevron-back" size={18} color={isDark ? '#d4d4d8' : '#3f3f46'} />
        </TouchableOpacity>
        <View style={styles.calendarTitleWrap}>
          <Text style={styles.calendarTitle}>{capitalize(monthLabel(cursor.year, cursor.month))}</Text>
          <Text style={styles.calendarSub}>
            {monthLogs === 0 ? 'Sem registros' : `${monthLogs} dia${monthLogs > 1 ? 's' : ''} registrado${monthLogs > 1 ? 's' : ''}`}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => changeMonth(1)}
          style={styles.arrow}
          accessibilityRole="button"
          accessibilityLabel="Próximo mês"
        >
          <Ionicons name="chevron-forward" size={18} color={isDark ? '#d4d4d8' : '#3f3f46'} />
        </TouchableOpacity>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((day, index) => (
          <Text key={`${day}-${index}`} style={styles.weekday}>
            {day}
          </Text>
        ))}
      </View>

      {monthMatrix(cursor.year, cursor.month).map((week, weekIndex) => (
        <View key={`week-${weekIndex}`} style={styles.weekRow}>
          {week.map((key, dayIndex) => {
            if (!key) {
              return <View key={`empty-${weekIndex}-${dayIndex}`} style={styles.dayCell} />;
            }
            const isSelected = key === selected;
            const hasLog = loggedDays.has(key);
            const isToday = key === today;
            return (
              <TouchableOpacity
                key={key}
                style={[
                  styles.dayCell,
                  hasLog && styles.dayCellLogged,
                  isToday && !isSelected && styles.dayCellToday,
                  isSelected && styles.dayCellSelected,
                ]}
                onPress={() => selectKey(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${key}${hasLog ? ', com registro' : ''}`}
              >
                <Text
                  style={[
                    styles.dayText,
                    hasLog && styles.dayTextLogged,
                    isSelected && styles.dayTextSelected,
                  ]}
                >
                  {Number(key.slice(8))}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ))}

      <View style={styles.legendRow}>
        <View style={styles.legendDot} />
        <Text style={styles.legend}>Dia com registro</Text>
      </View>
    </Card>
  );

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader title="Diário" subtitle="Registro rápido do dia — só no seu dispositivo" />

      <Card style={styles.dateCard} tone="dose">
        <TouchableOpacity
          onPress={() => moveSelected(-1)}
          style={styles.arrow}
          accessibilityRole="button"
          accessibilityLabel="Dia anterior"
        >
          <Ionicons name="chevron-back" size={20} color={isDark ? '#d4d4d8' : '#3f3f46'} />
        </TouchableOpacity>
        <View style={styles.dateInfo}>
          <Text style={styles.dateLabel} numberOfLines={1}>
            {prettyDate(selected)}
          </Text>
          <Text style={styles.dateSub}>{selected === today ? 'Hoje' : 'Dia selecionado'}</Text>
        </View>
        {selected !== today ? (
          <TouchableOpacity style={styles.todayChip} onPress={() => selectKey(today)} accessibilityRole="button">
            <Text style={styles.todayChipText}>Hoje</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          onPress={() => moveSelected(1)}
          style={styles.arrow}
          accessibilityRole="button"
          accessibilityLabel="Próximo dia"
        >
          <Ionicons name="chevron-forward" size={20} color={isDark ? '#d4d4d8' : '#3f3f46'} />
        </TouchableOpacity>
      </Card>

      <View style={[styles.columns, wide && styles.columnsWide]}>
        <Card style={[styles.formCard, wide && styles.formCardWide]} tone="goal">
          <View style={styles.formHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <ToneIcon name="happy" tone="goal" />
                <Text style={[styles.formTitle, { color: isDark ? '#c4b5fd' : categoryInk.goal }]}>Como você está</Text>
              </View>
              <Text style={styles.formSubtitle}>1 = pouco · 5 = muito</Text>
            </View>
            {log ? <Text style={styles.savedBadge}>Registrado</Text> : null}
          </View>

          {draftRestored && (
            <View style={styles.draftBanner}>
              <Text style={styles.draftBannerText}>Rascunho restaurado. Salve para confirmar ou descarte.</Text>
              <Button variant="ghost" size="small" onPress={discardDraft}>
                Descartar
              </Button>
            </View>
          )}

          <View style={[styles.scales, wide && styles.scalesWide]}>
            <View style={[styles.scaleItem, wide && styles.scaleItemWide]}>
              <ScaleRow label="Apetite" value={appetite} onChange={setAppetite} />
            </View>
            <View style={[styles.scaleItem, wide && styles.scaleItemWide]}>
              <ScaleRow
                label="Ruído alimentar"
                hint="Pensar em comida"
                value={foodNoise}
                onChange={setFoodNoise}
              />
            </View>
            <View style={[styles.scaleItem, wide && styles.scaleItemWide]}>
              <ScaleRow label="Energia" value={energy} onChange={setEnergy} />
            </View>
            <View style={[styles.scaleItem, wide && styles.scaleItemWide]}>
              <ScaleRow label="Humor" value={mood} onChange={setMood} />
            </View>
          </View>

          <View style={styles.amountRow}>
            <Input
              label="Água (ml)"
              value={water}
              onChangeText={setWater}
              placeholder="Ex.: 2000"
              keyboardType="numeric"
              style={styles.amountField}
            />
            <Input
              label="Calorias (kcal)"
              value={calories}
              onChangeText={setCalories}
              placeholder="Ex.: 1800"
              keyboardType="numeric"
              style={styles.amountField}
            />
            <Input
              label="Proteína (g)"
              value={protein}
              onChangeText={(value) => {
                setProtein(value);
                setProteinTouched(true);
                setForceAutoProtein(false);
              }}
              placeholder="Ex.: 90"
              keyboardType="numeric"
              style={styles.amountField}
            />
          </View>

          {savedProteinOverride && (
            <View style={styles.draftBanner}>
              <Text style={styles.draftBannerText}>
                Proteína ajustada manualmente ({savedProtein === '' ? '—' : savedProtein} g). Total das refeições: {foodDayTotal} g. Novas refeições não sobrescrevem.
              </Text>
              <Button variant="ghost" size="small" onPress={useAutoProtein}>
                Usar refeições
              </Button>
            </View>
          )}

          <View style={styles.goalRow}>
            <View style={styles.goalBox}>
              <View style={styles.goalTop}>
                <View style={styles.titleRow}>
                  <ToneIcon name="water" tone="diary" size={14} boxSize={26} />
                  <Text style={styles.goalLabel}>Água</Text>
                </View>
                <Text style={styles.goalValue}>
                  {waterValue}/{waterGoal} ml
                </Text>
              </View>
              <ProgressBar value={waterGoal > 0 ? waterValue / waterGoal : 0} color="#0ea5e9" accessibilityLabel="Progresso da meta de água do dia" />
              <View style={styles.quickAddRow}>
                <TouchableOpacity style={styles.quickAddBtn} onPress={() => addWater(250)} accessibilityRole="button" accessibilityLabel="Adicionar 250 ml de água">
                  <Text style={styles.quickAddText}>+250 ml</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.quickAddBtn} onPress={() => addWater(500)} accessibilityRole="button" accessibilityLabel="Adicionar 500 ml de água">
                  <Text style={styles.quickAddText}>+500 ml</Text>
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.goalBox}>
              <View style={styles.goalTop}>
                <View style={styles.titleRow}>
                  <ToneIcon name="nutrition" tone="stock" size={14} boxSize={26} />
                  <Text style={styles.goalLabel}>Proteína</Text>
                </View>
                <Text style={styles.goalValue}>
                  {proteinValue} g{proteinGoal > 0 ? ` / ${proteinGoal} g` : ''}
                </Text>
              </View>
              <ProgressBar value={proteinGoal > 0 ? proteinValue / proteinGoal : 0} color="#10b981" accessibilityLabel="Progresso da meta de proteína do dia" />
              <View style={styles.quickAddRow}>
                <TouchableOpacity style={styles.quickAddBtn} onPress={() => addProtein(10)} accessibilityRole="button" accessibilityLabel="Adicionar 10 g de proteína">
                  <Text style={styles.quickAddText}>+10 g</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.quickAddBtn} onPress={() => addProtein(25)} accessibilityRole="button" accessibilityLabel="Adicionar 25 g de proteína">
                  <Text style={styles.quickAddText}>+25 g</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <Input
            label="Observações"
            value={notes}
            onChangeText={setNotes}
            placeholder="Como foi o dia, sono, sintomas..."
            multiline
            numberOfLines={2}
          />

          <View style={styles.actions}>
            <Button variant="primary" onPress={handleSave} loading={saveLog.isPending} style={{ flex: 1 }}>
              Salvar dia
            </Button>
            {log && (
              <Button variant="outline" onPress={handleDelete} loading={deleteLog.isPending}>
                Excluir
              </Button>
            )}
          </View>
          <Text style={styles.disclaimer}>
            Registro pessoal de bem-estar. Não é medição clínica nem orientação médica.
          </Text>
        </Card>

        <View style={[styles.side, wide && styles.sideWide]}>{calendar}</View>
      </View>
      <Card style={styles.weeklyCard} tone={weeklyTone}>
        <View style={styles.titleRow}>
          <ToneIcon name="bar-chart" tone={weeklyTone} />
          <Text style={[styles.weeklyTitle, { color: categoryInk[weeklyTone] }]}>Resumo descritivo</Text>
        </View>
        <View style={styles.weeklyChips}>
          {WEEKLY_FIELDS.map((item) => {
            const active = weeklyField === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                style={[styles.weeklyChip, active && { backgroundColor: `${item.color}1f`, borderColor: item.color }]}
                onPress={() => setWeeklyField(item.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Ver gráfico de ${item.label}`}
              >
                <Text style={[styles.weeklyChipText, active && { color: item.color, fontWeight: '700' }]}>{item.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.weeklyChips}>
          {([
            ['week', 'Últimos 7 dias'],
            ['after', 'Por dia após aplicação'],
          ] as const).map(([mode, label]) => {
            const active = weeklyMode === mode;
            return (
              <TouchableOpacity
                key={mode}
                style={[styles.weeklyModeChip, active && styles.weeklyModeChipActive]}
                onPress={() => setWeeklyMode(mode)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={label}
              >
                <Text style={[styles.weeklyModeText, active && styles.weeklyModeTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {hasChartData ? (
          <BarChart
            data={chartData}
            height={90}
            color={weeklyMeta.color}
            accessibilityLabel={`Gráfico descritivo de ${weeklyMeta.label}`}
          />
        ) : (
          <Text style={styles.weeklyHint}>
            Sem registros de {weeklyMeta.label.toLowerCase()} para mostrar neste recorte. Registre no diário ou troque a visão.
          </Text>
        )}
        <Text style={styles.weeklyHint}>
          {weeklyMode === 'week'
            ? 'Cada barra é um dos últimos 7 dias (escala 1–5).'
            : 'Média por dia após a última aplicação aplicada (D0 = dia da aplicação). Apenas descritivo, sem interpretação clínica.'}
        </Text>
      </Card>

    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  dateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 8,
    gap: 8,
  },
  arrow: { padding: 8 },
  dateInfo: { flex: 1, alignItems: 'center', gap: 1 },
  dateLabel: { fontSize: 16, fontWeight: '700', color: '#18181b' },
  dateSub: { fontSize: 11, color: '#71717a' },
  todayChip: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  todayChipText: { fontSize: 12, fontWeight: '700', color: '#166534' },
  columns: { gap: 16 },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  formCard: { padding: 16, gap: 14 },
  formCardWide: { flex: 1.25 },
  side: { gap: 12 },
  sideWide: { flex: 1 },
  formHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  formTitle: { fontSize: 16, fontWeight: '700', color: '#18181b' },
  formSubtitle: { fontSize: 11.5, color: '#71717a', marginTop: 2 },
  savedBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#166534',
    backgroundColor: '#f0fdf4',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  scales: { gap: 12 },
  scalesWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  scaleItem: { width: '100%' },
  scaleItemWide: { width: '47%', flexGrow: 1 },
  scaleRow: { gap: 6 },
  scaleTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scaleLabel: { fontSize: 13.5, fontWeight: '600', color: '#18181b' },
  scaleHint: { fontSize: 10.5, color: '#a1a1aa', marginTop: 1 },
  scaleValue: { fontSize: 11.5, fontWeight: '600', color: '#71717a' },
  scaleOptions: { flexDirection: 'row', gap: 6 },
  scaleOption: {
    flex: 1,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scaleOptionSelected: { backgroundColor: '#f0fdf4', borderColor: '#16a34a', borderWidth: 1.5 },
  scaleOptionText: { fontSize: 13, fontWeight: '600', color: '#52525b' },
  scaleOptionTextSelected: { color: '#166534', fontWeight: '700' },
  amountRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  amountField: { flexBasis: 100, flexGrow: 1, minWidth: 100 },
  draftBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#e0f2fe', borderRadius: 14, paddingLeft: 12, paddingRight: 4, paddingVertical: 4 },
  draftBannerText: { flex: 1, fontSize: 12.5, color: '#075985', fontWeight: '600' },
  goalRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  goalBox: { flexBasis: '46%', flexGrow: 1, minWidth: 160, gap: 8, backgroundColor: '#ffffff', borderRadius: 16, padding: 12 },
  goalTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 },
  goalLabel: { fontSize: 13, fontWeight: '700', color: '#171717' },
  goalValue: { fontSize: 12, color: '#737373', fontWeight: '600' },
  quickAddRow: { flexDirection: 'row', gap: 8 },
  quickAddBtn: { flex: 1, minHeight: 40, borderRadius: 999, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  quickAddText: { fontSize: 12.5, fontWeight: '700', color: '#0369a1' },
  weeklyCard: { padding: 16, gap: 10 },
  weeklyTitle: { fontSize: 16, fontWeight: '700', color: '#171717' },
  weeklyChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  weeklyChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0', borderWidth: 1.5, borderColor: 'transparent' },
  weeklyChipText: { fontSize: 12.5, fontWeight: '600', color: '#737373' },
  weeklyModeChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#f0f0f0' },
  weeklyModeChipActive: { backgroundColor: '#e0f2fe' },
  weeklyModeText: { fontSize: 12, fontWeight: '600', color: '#737373' },
  weeklyModeTextActive: { color: '#0369a1', fontWeight: '700' },
  weeklyHint: { fontSize: 12, color: '#737373', lineHeight: 17 },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  disclaimer: { fontSize: 11, color: '#71717a', lineHeight: 15 },
  calendarCard: { padding: 14, gap: 6 },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calendarTitleWrap: { alignItems: 'center', gap: 1 },
  calendarTitle: { fontSize: 15, fontWeight: '700', color: '#18181b' },
  calendarSub: { fontSize: 10.5, color: '#71717a' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 10.5, fontWeight: '700', color: '#a1a1aa', paddingVertical: 3 },
  dayCell: {
    flex: 1,
    height: 36,
    margin: 2,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dayCellLogged: { backgroundColor: '#f0fdf4' },
  dayCellToday: { borderColor: '#86efac' },
  dayCellSelected: { backgroundColor: '#16a34a' },
  dayText: { fontSize: 12.5, fontWeight: '600', color: '#3f3f46' },
  dayTextLogged: { color: '#166534' },
  dayTextSelected: { color: '#fff' },
  legendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 4 },
  legendDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#16a34a' },
  legend: { fontSize: 11, color: '#71717a' },
});
