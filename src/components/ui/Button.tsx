import { Pressable, Text, ActivityIndicator, StyleProp, ViewStyle, TextStyle } from 'react-native';
import { themed, useTheme } from '@/theme';

type Variant = 'primary' | 'outline' | 'destructive' | 'ghost';
type Size = 'small' | 'medium' | 'large';

interface ButtonProps {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  variant?: Variant;
  size?: Size;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  testID?: string;
  accessibilityLabel?: string;
}

interface VariantStyle {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
  ripple: string;
}

const variantStyles: Record<Variant, VariantStyle> = {
  primary: { backgroundColor: '#15803d', borderColor: '#15803d', textColor: '#fff', ripple: '#ffffff33' },
  outline: { backgroundColor: 'transparent', borderColor: '#16a34a', textColor: '#16a34a', ripple: '#16a34a22' },
  destructive: { backgroundColor: '#ef4444', borderColor: '#ef4444', textColor: '#fff', ripple: '#ffffff33' },
  ghost: { backgroundColor: 'transparent', borderColor: 'transparent', textColor: '#16a34a', ripple: '#16a34a22' },
};

const sizeStyles: Record<Size, { paddingVertical: number; paddingHorizontal: number; fontSize: number; borderRadius: number; gap: number }> = {
  small: { paddingVertical: 8, paddingHorizontal: 14, fontSize: 13, borderRadius: 10, gap: 6 },
  medium: { paddingVertical: 12, paddingHorizontal: 18, fontSize: 15, borderRadius: 12, gap: 8 },
  large: { paddingVertical: 15, paddingHorizontal: 22, fontSize: 16, borderRadius: 14, gap: 10 },
};

/**
 * Botão base do app.
 *
 * Aceita tanto texto simples (`<Button>Salvar</Button>`) quanto conteúdo
 * rico (`<Button><Ionicons .../><Text>Salvar</Text></Button>`).
 */
export function Button({
  children,
  onPress,
  onLongPress,
  variant = 'primary',
  size = 'medium',
  disabled = false,
  loading = false,
  fullWidth = false,
  style,
  textStyle,
  leftIcon,
  rightIcon,
  testID,
  accessibilityLabel,
}: ButtonProps) {
  useTheme(); // assina mudanças de tema
  const v = variantStyles[variant];
  const s = sizeStyles[size];
  const isDisabled = disabled || loading;

  // Conteúdo já tipado (ícones + <Text>) deve ser renderizado como está;
  // texto puro recebe a tipografia do botão.
  const isPlainString = typeof children === 'string' || typeof children === 'number';

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={isDisabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: isDisabled }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: v.backgroundColor,
          borderColor: v.borderColor,
          paddingVertical: s.paddingVertical,
          paddingHorizontal: s.paddingHorizontal,
          borderRadius: s.borderRadius,
          gap: s.gap,
        },
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
      android_ripple={{ color: v.ripple }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.textColor} />
      ) : (
        <>
          {leftIcon}
          {isPlainString ? (
            <Text style={[styles.text, { color: v.textColor, fontSize: s.fontSize }, textStyle]}>{children}</Text>
          ) : (
            children
          )}
          {rightIcon}
        </>
      )}
    </Pressable>
  );
}

const styles = themed({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    overflow: 'hidden',
    // micro-elevação: o botão parece "apoiado" sobre o cartão
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
  },
  fullWidth: { width: '100%' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },
  text: { fontWeight: '600', textAlign: 'center', letterSpacing: 0.1 },
});
