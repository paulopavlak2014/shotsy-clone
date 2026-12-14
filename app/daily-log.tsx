import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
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
  return new Date(ms).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
}

function ScaleRow({
  label,
  helper,
  value,
  onChange,
}: {
  label: string;
  helper: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <View style={styles.scaleRow}>
      <View style={styles.scaleHeader}>
        <Text style={styles.scaleLabel}>{label}</Text>
        <Text style={styles.scaleValue}>{scaleLabel(value)}</Text>
      </View>
      <Text style={styles.scaleHelper}>{helper}</Text>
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
  const [notes, setNotes] = useState('');

  // Carrega o registro do dia selecionado (ou limpa, se não houver).
  useEffect(() => {
    setAppetite(log?.appetite ?? null);
    setFoodNoise(log?.foodNoise ?? null);
    setEnergy(log?.energy ?? null);
    setMood(log?.mood ?? null);
    setWater(log?.waterMl != null ? String(log.waterMl) : '');
    setProtein(log?.proteinG != null ? String(log.proteinG) : '');
    setNotes(log?.notes ?? '');
  }, [log, selected]);

  const loggedDays = useMemo(() => new Set(logs.map((entry) => entry.logDate)), [logs]);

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

    if (water.trim() && waterMl == null) {
      AppAlert.alert('Valor inválido', 'Informe a água em ml (0 a 20000).');
      return;
    }
    if (protein.trim() && proteinG == null) {
      AppAlert.alert('Valor inválido', 'Informe a proteína em gramas (0 a 500).');
      return;
    }

    const hasContent =
      appetite != null ||
      foodNoise != null ||
      energy != null ||
      mood != null ||
      waterMl != null ||
      proteinG != null ||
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

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={<>Diário</>}
        subtitle={<>Registro rápido do dia — só no seu dispositivo</>}
      />

      <Card style={styles.dateCard}>
        <TouchableOpacity
          onPress={() => moveSelected(-1)}
          style={styles.arrow}
          accessibilityRole="button"
          accessibilityLabel="Dia anterior"
        >
          <Ionicons name="chevron-back" size={22} color={isDark ? '#d4d4d8' : '#3f3f46'} />
        </TouchableOpacity>
        <View style={styles.dateInfo}>
          <Text style={styles.dateLabel}>{prettyDate(selected)}</Text>
          <Text style={styles.dateSub}>{selected === today ? 'Hoje' : 'Dia selecionado'}</Text>
        </View>
        <TouchableOpacity
          onPress={() => moveSelected(1)}
          style={styles.arrow}
          accessibilityRole="button"
          accessibilityLabel="Próximo dia"
        >
          <Ionicons name="chevron-forward" size={22} color={isDark ? '#d4d4d8' : '#3f3f46'} />
        </TouchableOpacity>
      </Card>

      {selected !== today && (
        <Button variant="ghost" size="small" onPress={() => selectKey(today)}>
          Ir para hoje
        </Button>
      )}

      <Card style={styles.formCard}>
        <ScaleRow
          label="Apetite"
          helper="1 = muito baixo · 5 = muito alto"
          value={appetite}
          onChange={setAppetite}
        />
        <ScaleRow
          label="Ruído alimentar"
          helper="Pensamentos sobre comida. 1 = nenhum · 5 = muito"
          value={foodNoise}
          onChange={setFoodNoise}
        />
        <ScaleRow
          label="Energia"
          helper="1 = esgotado · 5 = disposto"
          value={energy}
          onChange={setEnergy}
        />
        <ScaleRow
          label="Humor"
          helper="1 = muito ruim · 5 = muito bom"
          value={mood}
          onChange={setMood}
        />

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
          numberOfLines={3}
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

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Histórico</Text>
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
            <Text style={styles.calendarTitle}>{monthLabel(cursor.year, cursor.month)}</Text>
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
                    <Text style={[styles.dayText, isSelected && styles.dayTextSelected]}>
                      {Number(key.slice(8))}
                    </Text>
                    {hasLog && <View style={[styles.dayDot, isSelected && styles.dayDotSelected]} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}

          <Text style={styles.legend}>Dias com registro aparecem destacados.</Text>
        </Card>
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
    paddingVertical: 12,
  },
  arrow: { padding: 8 },
  dateInfo: { flex: 1, alignItems: 'center', gap: 2 },
  dateLabel: { fontSize: 16, fontWeight: '700', color: '#18181b', textTransform: 'capitalize' },
  dateSub: { fontSize: 11, color: '#71717a' },
  formCard: { padding: 16, gap: 16 },
  scaleRow: { gap: 6 },
  scaleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scaleLabel: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  scaleValue: { fontSize: 11.5, color: '#71717a' },
  scaleHelper: { fontSize: 11, color: '#71717a' },
  scaleOptions: { flexDirection: 'row', gap: 8 },
  scaleOption: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    alignItems: 'center',
  },
  scaleOptionSelected: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  scaleOptionText: { fontSize: 14, fontWeight: '700', color: '#3f3f46' },
  scaleOptionTextSelected: { color: '#fff' },
  amountRow: { flexDirection: 'row', gap: 12 },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  disclaimer: { fontSize: 11, color: '#71717a', lineHeight: 15 },
  section: { gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  calendarCard: { padding: 14, gap: 6 },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calendarTitle: { fontSize: 15, fontWeight: '700', color: '#18181b', textTransform: 'capitalize' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 10.5, fontWeight: '700', color: '#a1a1aa', paddingVertical: 4 },
  dayCell: {
    flex: 1,
    aspectRatio: 1,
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
  dayTextSelected: { color: '#fff' },
  dayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#16a34a', marginTop: 2 },
  dayDotSelected: { backgroundColor: '#fff' },
  legend: { fontSize: 11, color: '#71717a', marginTop: 4, textAlign: 'center' },
});
