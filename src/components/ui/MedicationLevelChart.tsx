import { Text, View } from 'react-native';
import { themed, useTheme } from '@/theme';
import { formatDose } from '@/utils/format';
import type { LevelPoint } from '@/utils/medicationLevel';

interface Props {
  points: LevelPoint[];
  unit?: string;
  height?: number;
}

/**
 * Curva **estimada** do nível do medicamento (decaimento exponencial).
 * Não é medição laboratorial nem orientação médica.
 */
export function MedicationLevelChart({ points, unit = 'mg', height = 140 }: Props) {
  useTheme(); // assina mudanças de tema

  if (points.length === 0) return null;

  const levels = points.map((point) => point.level);
  const peak = Math.max(...levels, 0);
  const current = levels[levels.length - 1] ?? 0;
  const scale = peak > 0 ? peak : 1;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.label}>Nível estimado agora</Text>
          <Text style={styles.current}>{formatDose(current, unit)}</Text>
        </View>
        <View style={styles.peakBox}>
          <Text style={styles.label}>Pico no período</Text>
          <Text style={styles.peak}>{formatDose(peak, unit)}</Text>
        </View>
      </View>

      <View
        style={[styles.plot, { height }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Curva estimada do nível do medicamento. Pico de ${formatDose(peak, unit)} e nível atual de ${formatDose(current, unit)}.`}
      >
        {points.map((point, index) => {
          const ratio = point.level / scale;
          const barHeight = Math.max(2, ratio * height);
          const isLast = index === points.length - 1;
          return (
            <View key={point.at} style={styles.column}>
              <View
                style={[
                  styles.bar,
                  {
                    height: barHeight,
                    backgroundColor: isLast ? '#15803d' : '#16a34a',
                    opacity: isLast ? 1 : 0.75,
                  },
                ]}
              />
            </View>
          );
        })}
      </View>

      <Text style={styles.note}>
        Estimativa matemática pela meia-vida cadastrada e pelas aplicações registradas.
        Não substitui orientação médica.
      </Text>
    </View>
  );
}

const styles = themed({
  container: { gap: 8, width: '100%' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  label: { fontSize: 11, color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  current: { fontSize: 20, fontWeight: '800', color: '#18181b', marginTop: 2 },
  peakBox: { alignItems: 'flex-end' },
  peak: { fontSize: 14, fontWeight: '700', color: '#3f3f46', marginTop: 2 },
  plot: { flexDirection: 'row', alignItems: 'flex-end', gap: 1 },
  column: { flex: 1, justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 2, borderTopRightRadius: 2, minHeight: 2 },
  note: { fontSize: 11, color: '#71717a', lineHeight: 15 },
});
