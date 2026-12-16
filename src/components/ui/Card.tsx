import { useRef } from 'react';
import { Animated, View, Text, Pressable, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { themed, useTheme } from '@/theme';
import { category, categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';
import { useReduceMotion } from './motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function categorySoftFrom(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}1f` : '#16a34a1f';
}

/** Converte a cor viva da categoria em tom de card (quando conhecida). */
export function toneFromCategoryColor(color?: string | null): CategoryTone | undefined {
  if (!color) return undefined;
  const normalized = color.trim().toLowerCase();
  const direct = (Object.keys(category) as CategoryTone[]).find((tone) => category[tone] === normalized);
  if (direct) return direct;
  if (normalized === '#15803d' || normalized === '#16a34a' || normalized === '#22c55e') return 'stock';
  if (normalized === '#2563eb') return 'weight';
  if (normalized === '#dc2626') return 'alert';
  if (normalized === '#0369a1') return 'dose';
  if (normalized === '#7c3aed') return 'pressure';
  if (normalized === '#14b8a6' || normalized === '#0d9488') return 'diary';
  if (normalized === '#ec4899' || normalized === '#db2777') return 'mood';
  return undefined;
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
  /** Fundo pastel colorido da categoria (sem `tone`, mantém o neutro). */
  tone?: CategoryTone;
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
  tone,
  accessibilityLabel,
}: CardProps) {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const springTo = (value: number) => {
    if (reduceMotion) {
      scale.setValue(value);
      return;
    }
    Animated.spring(scale, {
      toValue: value,
      speed: 42,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  };

  const baseStyle: any[] = [
    styles.card,
    { backgroundColor: tone ? categoryTintFor(tone, isDark) : colors.card, padding },
    bordered && { borderWidth: 1, borderColor: colors.border },
    shadow && styles.shadow,
    style,
  ];

  if (onPress) {
    return (
      <AnimatedPressable
        onPress={onPress}
        onPressIn={() => springTo(0.985)}
        onPressOut={() => springTo(1)}
        style={[...baseStyle, { transform: [{ scale }] }]}
        android_ripple={{ color: '#0000000a' }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </AnimatedPressable>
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
  tone,
}: {
  title: string;
  value: string | number;
  delta?: number;
  deltaLabel?: string;
  deltaColor?: string;
  icon: React.ReactNode;
  color?: string;
  trend?: 'up' | 'down' | 'neutral';
  tone?: CategoryTone;
}) {
  const { colors, isDark } = useTheme();
  const resolvedTone = tone ?? toneFromCategoryColor(color);
  const trendColor =
    deltaColor ?? (trend === 'up' ? category.dose : trend === 'down' ? category.alert : colors.textMuted);
  const trendIcon = trend === 'up' ? 'trending-up' : trend === 'down' ? 'trending-down' : 'remove';

  return (
    <Card style={styles.statCard} tone={resolvedTone}>
      <View style={styles.statHeader}>
        <View
          style={[
            styles.statIconBox,
            { backgroundColor: resolvedTone ? (isDark ? colors.cardAlt : '#ffffff') : categorySoftFrom(color) },
          ]}
        >
          {icon}
        </View>
      </View>
      <Text style={[styles.statTitle, { color: resolvedTone ? categoryInk[resolvedTone] : colors.textMuted }]}>
        {title}
      </Text>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
      {delta !== undefined && deltaLabel && (
        <View style={styles.statDelta}>
          <Ionicons name={trendIcon} size={14} color={trendColor} />
          <Text style={[styles.statDeltaText, { color: trendColor }]}>
            {delta >= 0 ? '+' : ''}
            {Number(delta).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
          </Text>
          <Text style={[styles.statDeltaLabel, { color: colors.textBody }]}>{deltaLabel}</Text>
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

