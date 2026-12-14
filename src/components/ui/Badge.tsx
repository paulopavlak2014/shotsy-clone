import { View, Text } from 'react-native';
import { themed, useTheme } from '@/theme';

type Variant = 'default' | 'success' | 'warning' | 'danger' | 'info';

interface BadgeProps {
  children: React.ReactNode;
  variant?: Variant;
  size?: 'small' | 'medium';
  dot?: boolean;
  style?: any;
}

/**
 * Cores por variante.
 * As claras recebem as versões escuras do tema — antes o cartão inteiro ganhava
 * uma faixa clara em tema escuro, porque a cor era fixa.
 */
const LIGHT_VARIANTS: Record<Variant, { bg: string; text: string; dot: string }> = {
  default: { bg: '#eef2f7', text: '#3f3f46', dot: '#71717a' },
  success: { bg: '#dcfce7', text: '#166534', dot: '#16a34a' },
  warning: { bg: '#fff7ed', text: '#9a3412', dot: '#f97316' },
  danger: { bg: '#fef2f2', text: '#991b1b', dot: '#ef4444' },
  info: { bg: '#dbeafe', text: '#1e40af', dot: '#3b82f6' },
};

const DARK_VARIANTS: Record<Variant, { bg: string; text: string; dot: string }> = {
  default: { bg: '#1f252c', text: '#d4d4d8', dot: '#9aa4b0' },
  success: { bg: '#12291d', text: '#86efac', dot: '#4ade80' },
  warning: { bg: '#2a1a0d', text: '#fdba74', dot: '#fb923c' },
  danger: { bg: '#2a1416', text: '#fca5a5', dot: '#f87171' },
  info: { bg: '#132337', text: '#93c5fd', dot: '#60a5fa' },
};

const sizeStyles = {
  small: { paddingHorizontal: 6, paddingVertical: 2, fontSize: 10, borderRadius: 4, dotSize: 6 },
  medium: { paddingHorizontal: 10, paddingVertical: 4, fontSize: 12, borderRadius: 6, dotSize: 8 },
};

export function Badge({ children, variant = 'default', size = 'medium', dot = false, style }: BadgeProps) {
  const { isDark } = useTheme();
  const colors = (isDark ? DARK_VARIANTS : LIGHT_VARIANTS)[variant];
  const s = sizeStyles[size];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: colors.bg, borderRadius: s.borderRadius },
        { paddingHorizontal: s.paddingHorizontal, paddingVertical: s.paddingVertical },
        style,
      ]}
    >
      {dot && <View style={[styles.dot, { backgroundColor: colors.dot, width: s.dotSize, height: s.dotSize, borderRadius: s.dotSize / 2 }]} />}
      <Text style={[
        styles.text,
        { color: colors.text, fontSize: s.fontSize, fontWeight: '600' },
        dot && styles.textWithDot,
      ]}>
        {children}
      </Text>
    </View>
  );
}

const styles = themed({
  // alignSelf evita a faixa esticada quando o badge está numa coluna.
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  text: {},
  textWithDot: { marginLeft: 2 },
  dot: {},
});
