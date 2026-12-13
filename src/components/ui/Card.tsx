import { View, Text, Pressable, StyleProp, ViewStyle } from 'react-native';
import { themed, useTheme } from '@/theme';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  padding?: number;
  bordered?: boolean;
  shadow?: boolean;
}

export function Card({ children, style, onPress, padding = 16, bordered = true, shadow = true }: CardProps) {
  useTheme(); // assina mudanças de tema
  const baseStyle = [
    styles.card,
    { padding, borderWidth: bordered ? 1 : 0, borderColor: '#e4e4e7' },
    shadow && styles.shadow,
    onPress && styles.pressable,
    style,
  ];

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [baseStyle, pressed && styles.pressed]}
        android_ripple={{ color: '#16a34a22' }}
        accessibilityRole="button"
      >
        {children}
      </Pressable>
    );
  }

  return <View style={baseStyle}>{children}</View>;
}

export function StatCard({
  title,
  value,
  delta,
  deltaLabel,
  deltaColor,
  icon,
  color = '#16a34a',
  trend = 'neutral',
}: {
  title: string;
  value: string | number;
  delta?: number;
  deltaLabel?: string;
  deltaColor?: string;
  icon: string;
  color?: string;
  trend?: 'up' | 'down' | 'neutral';
}) {
  const trendColor = deltaColor ?? (trend === 'up' ? '#16a34a' : trend === 'down' ? '#ef4444' : '#71717a');
  const trendIcon = trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→';

  return (
    <Card style={styles.statCard}>
      <View style={styles.statHeader}>
        <Text style={[styles.statIcon, { backgroundColor: `${color}20` }]}>{icon}</Text>
      </View>
      <Text style={styles.statTitle}>{title}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {delta !== undefined && deltaLabel && (
        <View style={styles.statDelta}>
          <Text style={[styles.statDeltaText, { color: trendColor }]}>
            {trendIcon} {delta >= 0 ? '+' : ''}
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
  const trendColor = trend === 'up' ? '#16a34a' : trend === 'down' ? '#ef4444' : '#71717a';
  const trendIcon = trend === 'up' ? '↗' : trend === 'down' ? '↘' : '→';

  return (
    <Card style={styles.chartCard}>
      <Text style={styles.chartTitle}>{title}</Text>
      <Text style={styles.chartValue}>{value}</Text>
      <View style={styles.chartSubtitle}>
        <Text style={styles.chartSubtitleText}>{subtitle}</Text>
        <Text style={[styles.chartTrend, { color: trendColor }]}>{trendIcon}</Text>
      </View>
    </Card>
  );
}

const styles = themed({
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
  },
  shadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  pressable: {
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
  statCard: { flex: 1, minWidth: 150, gap: 2 },
  statHeader: { alignSelf: 'flex-start', marginBottom: 10 },
  statIcon: { fontSize: 20, width: 42, height: 42, borderRadius: 12, textAlign: 'center', textAlignVertical: 'center', overflow: 'hidden' },
  statTitle: { fontSize: 11, fontWeight: '700', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.8 },
  statValue: { fontSize: 26, fontWeight: '700', color: '#18181b', marginTop: 2, letterSpacing: -0.3 },
  statDelta: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 8 },
  statDeltaText: { fontSize: 13, fontWeight: '600' },
  statDeltaLabel: { fontSize: 12, color: '#71717a' },
  chartCard: { flex: 1, minWidth: 200 },
  chartTitle: { fontSize: 12, fontWeight: '700', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.8 },
  chartValue: { fontSize: 28, fontWeight: '700', color: '#18181b', marginTop: 4, letterSpacing: -0.4 },
  chartSubtitle: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 8 },
  chartSubtitleText: { fontSize: 12, color: '#71717a' },
  chartTrend: { fontSize: 12, fontWeight: '600' },
});