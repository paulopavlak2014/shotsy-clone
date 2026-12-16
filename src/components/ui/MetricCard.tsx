import { View, Text, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from './Card';
import type { AppIconName } from './AppIcon';
import { themed } from '@/theme';
import { category, categorySoft, type as typography, type CategoryTone } from '@/theme/tokens';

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
 * Card de métrica no padrão visual do app:
 * título médio com ícone colorido da categoria, número grande e unidade
 * pequena em cinza. O restante do card permanece neutro.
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
  const color = category[tone];
  const hasValue = value !== undefined && value !== null && value !== '';

  return (
    <Card onPress={onPress} padding={16} style={[styles.card, style]} accessibilityLabel={accessibilityLabel}>
      <View style={styles.header}>
        <View style={[styles.iconBox, { backgroundColor: categorySoft(tone) }]}>
          <Ionicons name={icon} size={16} color={color} />
        </View>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>

      {hasValue ? (
        <View style={styles.valueRow}>
          <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </Text>
          {unit ? <Text style={styles.unit}>{unit}</Text> : null}
        </View>
      ) : null}

      {pill ? (
        <View style={[styles.pill, { backgroundColor: pillBackground ?? categorySoft(tone) }]}>
          <Text style={[styles.pillText, { color: pillColor ?? color }]}>{pill}</Text>
        </View>
      ) : null}

      {children}

      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = themed({
  card: { gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBox: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: typography.bodyStrong.fontSize, fontWeight: '600', color: '#171717' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' },
  value: { ...typography.metric, fontWeight: '700', color: '#171717' },
  unit: { fontSize: typography.unit.fontSize, fontWeight: '500', color: '#737373' },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: typography.small.fontSize, fontWeight: '700' },
  subtitle: { fontSize: typography.compact.fontSize, lineHeight: 18, color: '#737373' },
});
