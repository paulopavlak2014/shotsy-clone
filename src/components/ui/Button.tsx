import { useState } from 'react';
import { Pressable, Text, ActivityIndicator, StyleProp, ViewStyle, TextStyle, Platform } from 'react-native';
import { useTheme, themed } from '@/theme';

type Variant = 'primary' | 'outline' | 'secondary' | 'destructive' | 'ghost';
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

const sizeStyles: Record<Size, { height: number; paddingHorizontal: number; fontSize: number }> = {
  small: { height: 40, paddingHorizontal: 16, fontSize: 13.5 },
  medium: { height: 46, paddingHorizontal: 20, fontSize: 15 },
  large: { height: 52, paddingHorizontal: 24, fontSize: 16 },
};

/**
 * Botão base do app.
 *
 * Variantes: primary (marca, 1 por viewport), outline, secondary (neutro),
 * destructive e ghost. Pílula, sem sombra, com estado de foco visível na web
 * e alvo de toque mínimo de 44px (hitSlop no tamanho pequeno).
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
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const s = sizeStyles[size];
  const isDisabled = disabled || loading;

  const variantStyles: Record<Variant, VariantStyle> = {
    primary: { backgroundColor: colors.primary, borderColor: colors.primary, textColor: '#ffffff', ripple: '#ffffff33' },
    outline: { backgroundColor: 'transparent', borderColor: colors.primary, textColor: colors.primary, ripple: '#16a34a22' },
    secondary: { backgroundColor: colors.card, borderColor: colors.card, textColor: colors.text, ripple: '#0000000a' },
    destructive: { backgroundColor: colors.danger, borderColor: colors.danger, textColor: '#ffffff', ripple: '#ffffff33' },
    ghost: { backgroundColor: 'transparent', borderColor: 'transparent', textColor: colors.primary, ripple: '#16a34a22' },
  };
  const v = variantStyles[variant];

  const focusStyle =
    focused && Platform.OS === 'web'
      ? ({ outlineWidth: 2, outlineColor: colors.primary, outlineStyle: 'solid', outlineOffset: 2 } as any)
      : null;

  const computedTextStyle = [styles.text, { color: v.textColor, fontSize: s.fontSize }, textStyle];
  // No Android, texto solto fora de <Text> derruba o app. Aqui qualquer
  // sequência de strings/números (inclusive "Adicionar em {refeição}") é
  // envolvida em um único <Text>; elementos (ícones, <Text> próprios) ficam
  // como estão.
  const renderChildren = () => {
    if (typeof children === 'string' || typeof children === 'number') {
      return <Text style={computedTextStyle}>{children}</Text>;
    }
    if (Array.isArray(children)) {
      const meaningful = children.filter(
        (child) => child !== null && child !== undefined && typeof child !== 'boolean'
      );
      if (
        meaningful.length > 0 &&
        meaningful.every((child) => typeof child === 'string' || typeof child === 'number')
      ) {
        return <Text style={computedTextStyle}>{meaningful.join('')}</Text>;
      }
      return meaningful.map((child, index) =>
        typeof child === 'string' || typeof child === 'number' ? (
          <Text key={`button-text-${index}`} style={computedTextStyle}>
            {child}
          </Text>
        ) : (
          child
        )
      );
    }
    return children;
  };

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={isDisabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: isDisabled }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      hitSlop={size === 'small' ? 2 : 0}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: v.backgroundColor,
          borderColor: v.borderColor,
          height: s.height,
          paddingHorizontal: s.paddingHorizontal,
        },
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        focusStyle,
        style,
      ]}
      android_ripple={{ color: v.ripple }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.textColor} />
      ) : (
        <>
          {leftIcon}
          {renderChildren()}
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
    borderWidth: 1.5,
    borderRadius: 999,
    overflow: 'hidden',
    gap: 8,
  },
  fullWidth: { width: '100%' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.97 }] },
  text: { fontWeight: '600', textAlign: 'center', letterSpacing: 0.1 },
});
