import { View, Text } from 'react-native';
import { themed, useTheme } from '@/theme';

type Variant = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

interface BadgeProps {
  children: React.ReactNode;
  variant?: Variant;
  size?: 'small' | 'medium';
  dot?: boolean;
  style?: any;
}

/**
 * Pílula de status. Cores suaves por variante; no escuro recebem os tons
 * escuros do tema.
 */
const LIGHT_VARIANTS: Record<Variant, { bg: string; text: string; dot: string }> = {
  default: { bg: '#efefef', text: '#404040', dot: '#737373' },
  success: { bg: '#dcfce7', text: '#166534', dot: '#16a34a' },
  warning: { bg: '#fff7ed', text: '#9a3412', dot: '#f97316' },
  danger: { bg: '#fef2f2', text: '#991b1b', dot: '#ef4444' },
  info: { bg: '#eff6ff', text: '#1e40af', dot: '#3b82f6' },
  brand: { bg: '#e0f2fe', text: '#0369a1', dot: '#0284c7' },
};

const DARK_VARIANTS: Record<Variant, { bg: string; text: string; dot: string }> = {
  default: { bg: '#1f252c', text: '#d4d4d8', dot: '#9aa4b0' },
  success: { bg: '#12291d', text: '#86efac', dot: '#4ade80' },
  warning: { bg: '#2a1a0d', text: '#fdba74', dot: '#fb923c' },
  danger: { bg: '#2a1416', text: '#fca5a5', dot: '#f87171' },
  info: { bg: '#132337', text: '#93c5fd', dot: '#60a5fa' },
  brand: { bg: '#0b2533', text: '#7dd3fc', dot: '#38bdf8' },
};

const sizeStyles = {
  small: { paddingHorizontal: 8, paddingVertical: 2, fontSize: 10.5, dotSize: 6 },
  medium: { paddingHorizontal: 10, paddingVertical: 4, fontSize: 12, dotSize: 7 },
};

export function Badge({ children, variant = 'default', size = 'medium', dot = false, style }: BadgeProps) {
  const { isDark } = useTheme();
  const colors = (isDark ? DARK_VARIANTS : LIGHT_VARIANTS)[variant];
  const s = sizeStyles[size];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: colors.bg, paddingHorizontal: s.paddingHorizontal, paddingVertical: s.paddingVertical },
        style,
      ]}
    >
      {dot && <View style={{ backgroundColor: colors.dot, width: s.dotSize, height: s.dotSize, borderRadius: s.dotSize / 2 }} />}
      <Text style={[styles.text, { color: colors.text, fontSize: s.fontSize }, dot && styles.textWithDot]}>
        {children}
      </Text>
    </View>
  );
}

const styles = themed({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderRadius: 999,
  },
  text: { fontWeight: '600' },
  textWithDot: { marginLeft: 2 },
});
