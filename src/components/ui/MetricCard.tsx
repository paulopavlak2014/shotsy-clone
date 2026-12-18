import { View, Text, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from './Card';
import type { AppIconName } from './AppIcon';
import { themed, useTheme } from '@/theme';
import { categoryInk, categoryTintFor, type as typography, type CategoryTone } from '@/theme/tokens';

interface MetricCardProps {
  title: string;
  icon: AppIconName;
  tone?: CategoryTone;
  value?: string | number;
  unit?: string;
  subtitle?: string;
  /** Selo/pílula curta abaixo do valor (ex.: "16% da meta"). */
  pill?: string;
  /** Cor opcional para a pílula (ex.: status de vital). */
  pillColor?: string;
  pillBackground?: string;
  children?: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Card de métrica colorido: fundo pastel da categoria, ícone branco em
 * bolha sólida, número grande em texto principal e unidade em cinza.
 * Gráficos, barras e pílulas usam o tom vivo/escuro da mesma categoria.
 */
export function MetricCard({
  title,
  icon,
  tone = 'dose',
  value,
  unit,
  subtitle,
  pill,
  pillColor,
  pillBackground,
  children,
  onPress,
  style,
  accessibilityLabel,
}: MetricCardProps) {
  const { colors, isDark } = useTheme();
  const ink = categoryInk[tone];
  const hasValue = value !== undefined && value !== null && value !== '';

  return (
    <Card
      onPress={onPress}
      padding={16}
      tone={tone}
      style={[styles.card, style]}
      accessibilityLabel={accessibilityLabel}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textBody }]} numberOfLines={1}>
          {title}
        </Text>
        <View style={[styles.iconBox, { backgroundColor: categoryTintFor(tone, isDark) }]}>
          <Ionicons name={icon} size={17} color={ink} />
        </View>
      </View>

      {hasValue ? (
        <View style={styles.valueRow}>
          <Text style={[styles.value, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </Text>
          {unit ? <Text style={[styles.unit, { color: colors.textMuted }]}>{unit}</Text> : null}
        </View>
      ) : null}

      {pill ? (
        <View
          style={[
            styles.pill,
            { backgroundColor: pillBackground ?? (isDark ? colors.cardAlt : '#ffffff') },
          ]}
        >
          <Text style={[styles.pillText, { color: pillColor ?? ink }]}>{pill}</Text>
        </View>
      ) : null}

      {children}

      {subtitle ? (
        <Text style={[styles.subtitle, { color: colors.textBody }]} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = themed({
  card: { gap: 9 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  iconBox: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: typography.compact.fontSize, fontWeight: '700', color: '#525252' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' },
  value: { ...typography.metric, fontWeight: '800', color: '#171717' },
  unit: { fontSize: typography.unit.fontSize, fontWeight: '700', color: '#171717' },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: typography.small.fontSize, fontWeight: '700' },
  subtitle: { fontSize: typography.compact.fontSize, lineHeight: 18, color: '#404040' },
});
