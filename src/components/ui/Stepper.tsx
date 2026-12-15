import { View, Text, Pressable, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, themed } from '@/theme';
import { category, radius, type as typography } from '@/theme/tokens';

interface StepperProps {
  value: number;
  onChange: (next: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  /** Casas decimais exibidas. */
  decimals?: number;
  decrementLabel?: string;
  incrementLabel?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Controle numérico com botões −/+ (alvos de toque 44px) e valor central.
 * Usado para registrar quantidades (ex.: água, porções) sem teclado.
 */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 100000,
  unit,
  decimals = 0,
  decrementLabel = 'Diminuir',
  incrementLabel = 'Aumentar',
  color = category.diary,
  style,
}: StepperProps) {
  const { colors } = useTheme();
  const clamp = (next: number) => Math.min(max, Math.max(min, Math.round(next * 1000) / 1000));
  const canDecrease = value > min;
  const canIncrease = value < max;
  const formatted = value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <View style={[styles.row, style]}>
      <Pressable
        onPress={() => canDecrease && onChange(clamp(value - step))}
        disabled={!canDecrease}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.cardAlt },
          !canDecrease && styles.disabled,
          pressed && canDecrease && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={decrementLabel}
        accessibilityState={{ disabled: !canDecrease }}
      >
        <Ionicons name="remove" size={20} color={colors.text} />
      </Pressable>

      <View style={styles.valueWrap}>
        <Text style={styles.value}>{formatted}</Text>
        {unit ? <Text style={styles.unit}>{unit}</Text> : null}
      </View>

      <Pressable
        onPress={() => canIncrease && onChange(clamp(value + step))}
        disabled={!canIncrease}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.cardAlt },
          !canIncrease && styles.disabled,
          pressed && canIncrease && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={incrementLabel}
        accessibilityState={{ disabled: !canIncrease }}
      >
        <Ionicons name="add" size={20} color={color} />
      </Pressable>
    </View>
  );
}

const styles = themed({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  button: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueWrap: { flexDirection: 'row', alignItems: 'baseline', gap: 4, flex: 1, justifyContent: 'center' },
  value: { ...typography.headline, fontWeight: '700', color: '#171717' },
  unit: { fontSize: typography.unit.fontSize, color: '#737373', fontWeight: '500' },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.96 }] },
});

