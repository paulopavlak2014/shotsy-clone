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

const variantColors: Record<Variant, { bg: string; text: string; dot: string }> = {
  default: { bg: '#f4f4f5', text: '#3f3f46', dot: '#71717a' },
  success: { bg: '#dcfce7', text: '#166534', dot: '#16a34a' },
  warning: { bg: '#fff7ed', text: '#9a3412', dot: '#f97316' },
  danger: { bg: '#fef2f2', text: '#991b1b', dot: '#ef4444' },
  info: { bg: '#dbeafe', text: '#1e40af', dot: '#3b82f6' },
};

const sizeStyles = {
  small: { paddingHorizontal: 6, paddingVertical: 2, fontSize: 10, borderRadius: 4, dotSize: 6 },
  medium: { paddingHorizontal: 10, paddingVertical: 4, fontSize: 12, borderRadius: 6, dotSize: 8 },
};

export function Badge({ children, variant = 'default', size = 'medium', dot = false, style }: BadgeProps) {
  useTheme(); // assina mudanças de tema
  const colors = variantColors[variant];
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
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  text: {},
  textWithDot: { marginLeft: 2 },
  dot: {},
});