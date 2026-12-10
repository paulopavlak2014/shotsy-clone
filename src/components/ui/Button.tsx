import { Pressable, Text, StyleSheet, ActivityIndicator } from 'react-native';

type Variant = 'primary' | 'outline' | 'destructive' | 'ghost';
type Size = 'small' | 'medium' | 'large';

interface ButtonProps {
  children: React.ReactNode;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: any;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variantStyles: Record<Variant, any> = {
  primary: { backgroundColor: '#16a34a', borderColor: '#16a34a', textColor: '#fff' },
  outline: { backgroundColor: 'transparent', borderColor: '#16a34a', textColor: '#16a34a' },
  destructive: { backgroundColor: '#ef4444', borderColor: '#ef4444', textColor: '#fff' },
  ghost: { backgroundColor: 'transparent', borderColor: 'transparent', textColor: '#16a34a' },
};

const sizeStyles: Record<Size, any> = {
  small: { paddingVertical: 8, paddingHorizontal: 16, fontSize: 13, borderRadius: 8, gap: 6 },
  medium: { paddingVertical: 12, paddingHorizontal: 20, fontSize: 15, borderRadius: 10, gap: 8 },
  large: { paddingVertical: 16, paddingHorizontal: 24, fontSize: 17, borderRadius: 12, gap: 10 },
};

export function Button({
  children,
  onPress,
  variant = 'primary',
  size = 'medium',
  disabled = false,
  loading = false,
  fullWidth = false,
  style,
  leftIcon,
  rightIcon,
}: ButtonProps) {
  const v = variantStyles[variant];
  const s = sizeStyles[size];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        { backgroundColor: v.backgroundColor, borderColor: v.borderColor },
        s,
        fullWidth && styles.fullWidth,
        (disabled || loading) && styles.disabled,
        style,
      ]}
      android_ripple={{ color: v.textColor }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.textColor} />
      ) : (
        <>
          {leftIcon}
          <Text style={[styles.text, { color: v.textColor, fontSize: s.fontSize }]}>{children}</Text>
          {rightIcon}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  fullWidth: { width: '100%' },
  disabled: { opacity: 0.5 },
  text: { fontWeight: '600' },
});