import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, themed } from '@/theme';
import { category, type as typography } from '@/theme/tokens';

export interface WeekDay {
  /** Chave estável (ex.: YYYY-MM-DD). */
  key: string;
  /** Rótulo curto de uma letra (D, S, T…). */
  label: string;
  done?: boolean;
  /** Dia atual (destacado com anel). */
  today?: boolean;
}

interface WeekStripProps {
  days: WeekDay[];
  color?: string;
  onSelect?: (key: string) => void;
  selectedKey?: string;
}

/**
 * Faixa semanal com estados claros: concluído (preenchido com check),
 * pendente (círculo tracejado), hoje (anel de destaque).
 */
export function WeekStrip({ days, color = category.dose, onSelect, selectedKey }: WeekStripProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      {days.map((day) => {
        const selected = selectedKey === day.key;
        return (
          <Pressable
            key={day.key}
            onPress={() => onSelect?.(day.key)}
            disabled={!onSelect}
            style={styles.cell}
            accessibilityRole={onSelect ? 'button' : undefined}
            accessibilityState={onSelect ? { selected } : undefined}
            accessibilityLabel={`${day.label}${day.done ? ', concluído' : ', pendente'}${day.today ? ', hoje' : ''}`}
          >
            <View
              style={[
                styles.circle,
                day.done
                  ? { backgroundColor: color, borderColor: color }
                  : { borderColor: day.today || selected ? color : colors.borderStrong, borderStyle: day.today || selected ? 'solid' : 'dashed' },
                day.today && !day.done && { borderWidth: 2 },
                selected && !day.done && { backgroundColor: colors.card },
              ]}
            >
              {day.done ? (
                <Ionicons name="checkmark" size={18} color="#ffffff" />
              ) : (
                <View style={[styles.innerDot, { backgroundColor: day.today ? color : colors.borderStrong }]} />
              )}
            </View>
            <Text style={[styles.label, day.today && { color: colors.text, fontWeight: '700' }]}>{day.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  cell: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 2, minHeight: 52 },
  circle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerDot: { width: 6, height: 6, borderRadius: 3, opacity: 0.35 },
  label: { fontSize: typography.small.fontSize, fontWeight: '600', color: '#737373' },
});

