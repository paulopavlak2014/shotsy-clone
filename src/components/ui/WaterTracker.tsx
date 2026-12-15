import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, themed } from '@/theme';
import { category, type as typography } from '@/theme/tokens';

interface WaterTrackerProps {
  /** Consumo atual em ml. */
  value: number;
  /** Meta diária em ml (padrão 2000). */
  goal?: number;
  step?: number;
  onChange: (next: number) => void;
  saving?: boolean;
}

/**
 * Copo de água com preenchimento proporcional e botões −/+ de 250 ml.
 * O valor é salvo no diário do dia; o app não interpreta a meta como
 * orientação médica.
 */
export function WaterTracker({ value, goal = 2000, step = 250, onChange, saving = false }: WaterTrackerProps) {
  const { colors } = useTheme();
  const pct = goal > 0 ? Math.max(0, Math.min(1, value / goal)) : 0;
  const canDecrease = value > 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.cup}>
        <View style={[styles.fill, { height: `${pct * 100}%` }]} />
        <View style={styles.cupTextWrap} pointerEvents="none">
          <Text style={styles.cupValue}>{value.toLocaleString('pt-BR')}</Text>
          <Text style={styles.cupUnit}>ml</Text>
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable
          onPress={() => canDecrease && onChange(Math.max(0, value - step))}
          disabled={!canDecrease || saving}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.cardAlt },
            (!canDecrease || saving) && styles.disabled,
            pressed && canDecrease && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Remover ${step} ml`}
          accessibilityState={{ disabled: !canDecrease || saving }}
        >
          <Ionicons name="remove" size={20} color={colors.text} />
        </Pressable>

        <Text style={styles.stepLabel}>{step} ml</Text>

        <Pressable
          onPress={() => onChange(value + step)}
          disabled={saving}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.cardAlt },
            saving && styles.disabled,
            pressed && !saving && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Adicionar ${step} ml`}
          accessibilityState={{ disabled: saving }}
        >
          <Ionicons name="add" size={20} color={category.diary} />
        </Pressable>
      </View>

      <Text style={styles.goal}>
        {Math.round(pct * 100)}% da meta de {(goal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} L
      </Text>
    </View>
  );
}

const styles = themed({
  wrap: { alignItems: 'center', gap: 10 },
  cup: {
    width: 96,
    height: 122,
    borderWidth: 3,
    borderTopWidth: 2,
    borderColor: '#e2e2e2',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    backgroundColor: '#ffffff',
  },
  fill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#60a5fa',
  },
  cupTextWrap: {
    ...{ position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 },
    alignItems: 'center',
    justifyContent: 'center',
  },
  cupValue: { fontSize: 22, fontWeight: '700', color: '#171717', letterSpacing: -0.5 },
  cupUnit: { fontSize: 11, fontWeight: '600', color: '#404040', marginTop: -2 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  stepLabel: { fontSize: typography.compact.fontSize, fontWeight: '600', color: '#737373', minWidth: 54, textAlign: 'center' },
  goal: { fontSize: 12, color: '#737373', textAlign: 'center' },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.95 }] },
});
