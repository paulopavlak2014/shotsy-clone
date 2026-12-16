import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppAlert, Button, Card, Input, ScreenHeader } from '@/components/ui';
import { useDailyLog, useDailyLogs, useDeleteDailyLog, useSaveDailyLog } from '@/hooks';
import {
  dateKey,
  monthLabel,
  monthMatrix,
  normalizeAmount,
  normalizeScale,
  parseDateKey,
  scaleLabel,
  shiftDateKey,
} from '@/utils/dailyLog';
import { themed, useTheme } from '@/theme';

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
  const { data: log } = useDailyLog(selected);
  const saveLog = useSaveDailyLog();
  const deleteLog = useDeleteDailyLog();

  const [appetite, setAppetite] = useState<number | null>(null);
  const [foodNoise, setFoodNoise] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [mood, setMood] = useState<number | null>(null);
  const [water, setWater] = useState('');
  const [protein, setProtein] = useState('');
  const [calories, setCalories] = useState('');
  const [notes, setNotes] = useState('');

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
  }, [log, selected]);

  const loggedDays = useMemo(() => new Set(logs.map((entry) => entry.logDate)), [logs]);
  const monthLogs = useMemo(
    () => logs.filter((entry) => entry.logDate.startsWith(`${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`)).length,
    [logs, cursor]
  );

  const selectKey = (key: string) => {
    setSelected(key);
    const ms = parseDateKey(key);
    if (ms != null) {
      const date = new Date(ms);
      setCursor({ year: date.getFullYear(), month: date.getMonth() });
    }
  };

  const moveSelected = (days: number) => selectKey(shiftDateKey(selected, days));

  const changeMonth = (delta: number) => {
    const date = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: date.getFullYear(), month: date.getMonth() });
  };

  const handleSave = async () => {
    const waterMl = normalizeAmount(water, 20000);
    const proteinG = normalizeAmount(protein, 500);
    const caloriesKcal = normalizeAmount(calories, 20000);

    if (water.trim() && waterMl == null) {
      AppAlert.alert('Valor inválido', 'Informe a água em ml (0 a 20000).');
      return;
    }
    if (calories.trim() && caloriesKcal == null) {
      AppAlert.alert('Valor inválido', 'Informe as calorias em kcal (0 a 20000).');
      return;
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
      return;
    }

    try {
      await saveLog.mutateAsync({
        logDate: selected,
        appetite: normalizeScale(appetite),
        foodNoise: normalizeScale(foodNoise),
        energy: normalizeScale(energy),
        mood: normalizeScale(mood),
        waterMl,
        proteinG,
        calories: caloriesKcal,
        notes: notes.trim() || null,
      });
      AppAlert.alert('Salvo', 'Registro do dia atualizado.');
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const handleDelete = () => {
    if (!log) return;
    AppAlert.alert('Excluir registro', 'Remover o registro deste dia?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => deleteLog.mutate(log.id),
      },
    ]);
  };

  const calendar = (
    <Card style={styles.calendarCard}>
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

      <Card style={styles.dateCard}>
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
        <Card style={[styles.formCard, wide && styles.formCardWide]}>
          <View style={styles.formHeader}>
            <View>
              <Text style={styles.formTitle}>Como você está</Text>
              <Text style={styles.formSubtitle}>1 = pouco · 5 = muito</Text>
            </View>
            {log ? <Text style={styles.savedBadge}>Registrado</Text> : null}
          </View>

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
              style={{ flex: 1 }}
            />
            <Input
              label="Calorias (kcal)"
              value={calories}
              onChangeText={setCalories}
              placeholder="Ex.: 1800"
              keyboardType="numeric"
              style={{ flex: 1 }}
            />
            <Input
              label="Proteína (g)"
              value={protein}
              onChangeText={setProtein}
              placeholder="Ex.: 90"
              keyboardType="numeric"
              style={{ flex: 1 }}
            />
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
  amountRow: { flexDirection: 'row', gap: 12 },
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
