import { View, Text } from 'react-native';
import { themed, useTheme } from '@/theme';

interface Point {
  date: number;
  weight: number;
}

interface WeightChartProps {
  points: Point[];
  /** Altura da área do gráfico. */
  height?: number;
  unit?: string;
  /** Peso-alvo (kg). Desenha uma linha tracejada quando informado. */
  goal?: number | null;
}

/**
 * Gráfico de colunas do peso, feito só com Views (sem biblioteca externa).
 * Cada coluna é proporcional ao peso; o rótulo mostra o valor e a data.
 */
export function WeightChart({ points, height = 140, unit = 'kg', goal = null }: WeightChartProps) {
  useTheme(); // assina mudanças de tema
  if (points.length === 0) return null;

  const goalValue = goal != null && Number.isFinite(Number(goal)) ? Number(goal) : null;
  const sorted = [...points].sort((a, b) => a.date - b.date);
  const weights = sorted.map((p) => p.weight);
  const domainValues = goalValue != null ? [...weights, goalValue] : weights;
  const rawMin = Math.min(...domainValues);
  const rawMax = Math.max(...domainValues);
  // Domínio com folga: sem isso uma diferença de 0,7 kg viraria "barra cheia
  // vs barra minúscula" e daria a impressão errada de variação enorme.
  const span = rawMax - rawMin || 1;
  const domainMin = rawMin - span * 0.25;
  const domainMax = rawMax + span * 0.25;
  const last = sorted[sorted.length - 1];
  const first = sorted[0];
  const delta = last.weight - first.weight;

  return (
    <View style={styles.container}>
      <View style={[styles.plot, { height }]}>
        {sorted.map((point, index) => {
          const ratio = (point.weight - domainMin) / (domainMax - domainMin);
          // 12% de altura mínima para a coluna nunca desaparecer.
          const barHeight = Math.max(0.12, ratio) * height;
          const isLast = index === sorted.length - 1;
          return (
            <View key={`${point.date}-${index}`} style={styles.column}>
              <Text style={[styles.value, isLast && styles.valueStrong]}>
                {formatKg(point.weight)}
              </Text>
              <View
                style={[
                  styles.bar,
                  {
                    height: barHeight,
                    backgroundColor: isLast ? '#0284c7' : '#bae6fd',
                  },
                ]}
              />
              <Text style={styles.date}>{formatDay(point.date)}</Text>
            </View>
          );
        })}
        {goalValue != null && (
          <View
            pointerEvents="none"
            style={[
              styles.goalLine,
              { bottom: ((goalValue - domainMin) / (domainMax - domainMin)) * height },
            ]}
          >
            <Text style={styles.goalLabel}>Meta {formatKg(goalValue)}</Text>
          </View>
        )}
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          {sorted.length} {sorted.length > 1 ? 'medições' : 'medição'} • {formatKg(rawMin)}–{formatKg(rawMax)} {unit}
        </Text>
        {sorted.length > 1 && (
          <Text
            style={[
              styles.footerText,
              { color: delta < 0 ? '#16a34a' : delta > 0 ? '#ef4444' : '#71717a' },
            ]}
          >
            {delta > 0 ? '+' : ''}
            {delta.toFixed(1).replace('.', ',')} {unit}
          </Text>
        )}
      </View>
    </View>
  );
}

function formatKg(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');
}

function formatDay(timestamp: number): string {
  const d = new Date(timestamp);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const styles = themed({
  container: { gap: 8 },
  plot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  column: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  value: { fontSize: 9, color: '#71717a' },
  valueStrong: { color: '#0284c7', fontWeight: '700' },
  bar: { width: '100%', maxWidth: 34, borderRadius: 4, minHeight: 6 },
  goalLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#f97316',
  },
  goalLabel: { position: 'absolute', right: 0, top: -14, fontSize: 9, fontWeight: '700', color: '#f97316' },
  date: { fontSize: 9, color: '#a1a1aa' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  footerText: { fontSize: 11, color: '#71717a' },
});
