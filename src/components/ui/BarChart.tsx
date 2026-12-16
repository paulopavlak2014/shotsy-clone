import { View, Text } from 'react-native';
import { useTheme, themed } from '@/theme';
import { category, type as typography } from '@/theme/tokens';

export interface BarDatum {
  label?: string;
  value: number;
}

interface BarChartProps {
  data: BarDatum[];
  height?: number;
  color?: string;
  /** Índice em destaque (padrão: último). Use -1 para nenhum. */
  highlightIndex?: number;
  accessibilityLabel?: string;
  /** Linha horizontal de referência (ex.: meta diária), na mesma unidade dos valores. */
  goal?: number | null;
}

/**
 * Gráfico de barras verticais com o item atual destacado na cor da categoria
 * e os demais em cinza claro. Adequado para séries curtas (7–14 itens).
 */
export function BarChart({
  data,
  height = 96,
  color = category.mood,
  highlightIndex,
  accessibilityLabel,
  goal = null,
}: BarChartProps) {
  const { colors } = useTheme();
  const active = highlightIndex ?? data.length - 1;
  const max = Math.max(1, ...data.map((item) => item.value), goal ?? 0);

  return (
    <View accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <View style={[styles.plot, { height }]}>
        {data.map((item, index) => {
          const isActive = index === active;
          const barHeight = Math.max(4, (item.value / max) * height);
          return (
            <View key={`bar-${index}`} style={styles.column}>
              <View
                style={{
                  width: '100%',
                  maxWidth: 16,
                  height: barHeight,
                  borderRadius: 8,
                  backgroundColor: isActive ? color : colors.cardPressed,
                }}
              />
            </View>
          );
        })}
        {goal != null && goal > 0 && (
          <View
            pointerEvents="none"
            style={[styles.goalLine, { bottom: Math.min(height, (goal / max) * height), borderColor: color }]}
          />
        )}
      </View>
      <View style={styles.labels}>
        {data.map((item, index) => (
          <Text
            key={`label-${index}`}
            style={[styles.label, index === active && { color: colors.text, fontWeight: '700' }]}
            numberOfLines={1}
          >
            {item.label ?? ''}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = themed({
  plot: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  goalLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1.5, borderStyle: 'dashed', opacity: 0.85 },
  column: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  labels: { flexDirection: 'row', gap: 4, marginTop: 4 },
  label: { flex: 1, textAlign: 'center', fontSize: typography.caption.fontSize, color: '#737373' },
});

