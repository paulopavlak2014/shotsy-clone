import { View, Text, Pressable, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { themed, useTheme } from '@/theme';
import { category } from '@/theme/tokens';

function categorySoftFrom(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}1f` : '#16a34a1f';
}

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  padding?: number;
  /** Borda opcional: o padrão do design system é flat, sem borda. */
  bordered?: boolean;
  /** Sombra opcional: o padrão é sem sombra. */
  shadow?: boolean;
  accessibilityLabel?: string;
}

/**
 * Cartão base do app: superfície cinza-clara flat, sem borda e sem sombra,
 * raio grande (22px). Use `bordered`/`shadow` só quando a hierarquia exigir.
 */
export function Card({
  children,
  style,
  onPress,
  padding = 16,
  bordered = false,
  shadow = false,
  accessibilityLabel,
}: CardProps) {
  const { colors } = useTheme();

  const baseStyle: any[] = [
    styles.card,
    { backgroundColor: colors.card, padding },
    bordered && { borderWidth: 1, borderColor: colors.border },
    shadow && styles.shadow,
    style,
  ];

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [baseStyle, pressed && styles.pressed]}
        android_ripple={{ color: '#0000000a' }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View style={baseStyle} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

export function StatCard({
  title,
  value,
  delta,
  deltaLabel,
  deltaColor,
  icon,
  color = category.dose,
  trend = 'neutral',
}: {
  title: string;
  value: string | number;
  delta?: number;
  deltaLabel?: string;
  deltaColor?: string;
  icon: React.ReactNode;
  color?: string;
  trend?: 'up' | 'down' | 'neutral';
}) {
  const { colors } = useTheme();
  const trendColor =
    deltaColor ?? (trend === 'up' ? category.dose : trend === 'down' ? category.alert : colors.textMuted);
  const trendIcon = trend === 'up' ? 'trending-up' : trend === 'down' ? 'trending-down' : 'remove';

  return (
    <Card style={styles.statCard}>
      <View style={styles.statHeader}>
        <View style={[styles.statIconBox, { backgroundColor: categorySoftFrom(color) }]}>{icon}</View>
      </View>
      <Text style={styles.statTitle}>{title}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {delta !== undefined && deltaLabel && (
        <View style={styles.statDelta}>
          <Ionicons name={trendIcon} size={14} color={trendColor} />
          <Text style={[styles.statDeltaText, { color: trendColor }]}>
            {delta >= 0 ? '+' : ''}
            {Number(delta).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
          </Text>
          <Text style={styles.statDeltaLabel}>{deltaLabel}</Text>
        </View>
      )}
    </Card>
  );
}

export function ChartCard({
  title,
  value,
  subtitle,
  trend = 'neutral',
}: {
  title: string;
  value: string;
  subtitle: string;
  trend: 'up' | 'down' | 'neutral';
}) {
  const { colors } = useTheme();
  const trendColor = trend === 'up' ? category.dose : trend === 'down' ? category.alert : colors.textMuted;
  const trendIcon = trend === 'up' ? 'trending-up' : trend === 'down' ? 'trending-down' : 'remove';

  return (
    <Card style={styles.chartCard}>
      <Text style={styles.chartTitle}>{title}</Text>
      <Text style={styles.chartValue}>{value}</Text>
      <View style={styles.chartSubtitle}>
        <Text style={styles.chartSubtitleText}>{subtitle}</Text>
        <Ionicons name={trendIcon} size={14} color={trendColor} />
      </View>
    </Card>
  );
}


const styles = themed({
  card: {
    backgroundColor: '#f5f5f5',
    borderRadius: 22,
    overflow: 'hidden',
  },
  shadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  statCard: { flex: 1, minWidth: 150, gap: 2 },
  statHeader: { alignSelf: 'flex-start', marginBottom: 10 },
  statIconBox: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  statTitle: { fontSize: 12, fontWeight: '600', color: '#737373' },
  statValue: { fontSize: 28, fontWeight: '700', color: '#171717', marginTop: 2, letterSpacing: -0.5 },
  statDelta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  statDeltaText: { fontSize: 13, fontWeight: '600' },
  statDeltaLabel: { fontSize: 12, color: '#737373' },
  chartCard: { flex: 1, minWidth: 200 },
  chartTitle: { fontSize: 12, fontWeight: '600', color: '#737373' },
  chartValue: { fontSize: 28, fontWeight: '700', color: '#171717', marginTop: 4, letterSpacing: -0.5 },
  chartSubtitle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  chartSubtitleText: { fontSize: 12, color: '#737373' },
  chartTrend: { fontSize: 12, fontWeight: '600' },
});

