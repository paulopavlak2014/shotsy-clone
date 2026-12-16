import { useId } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTheme, themed } from '@/theme';
import { type as typography } from '@/theme/tokens';

interface WaterTrackerProps {
  /** Consumo atual em ml. */
  value: number;
  /** Meta diária em ml (padrão 2000). */
  goal?: number;
  step?: number;
  onChange: (next: number) => void;
  saving?: boolean;
}

/** Copo (levemente afunilado) com borda arredondada no fundo. */
const GLASS_OUTER = 'M 25 16 L 93 16 L 86 126 Q 85 140 71 140 L 47 140 Q 33 140 32 126 Z';
const GLASS_INNER = 'M 30 22 L 88 22 L 82 125 Q 81 135 70 135 L 48 135 Q 37 135 36 125 Z';

/**
 * Copo de água com preenchimento proporcional e botões −/+ de 250 ml.
 * O valor é salvo no diário do dia; o app não interpreta a meta como
 * orientação médica.
 */
export function WaterTracker({ value, goal = 2000, step = 250, onChange, saving = false }: WaterTrackerProps) {
  const { colors, isDark } = useTheme();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const clipId = `glass-clip-${uid}`;
  const gradientId = `glass-water-${uid}`;
  const pct = goal > 0 ? Math.max(0, Math.min(1, value / goal)) : 0;
  const canDecrease = value > 0;

  // Interior do copo: y de 20 a 135 (altura 115).
  const waterTop = 135 - pct * 115;
  const hasWater = pct > 0.005;

  return (
    <View style={styles.wrap}>
      <View
        style={styles.cupWrap}
        accessibilityRole="progressbar"
        accessibilityLabel={`Água: ${value} ml de ${goal} ml`}
        accessibilityValue={{ min: 0, max: goal, now: Math.min(value, goal) }}
      >
        <Svg width={118} height={146} viewBox="0 0 118 146">
          <Defs>
            <ClipPath id={clipId}>
              <Path d={GLASS_INNER} />
            </ClipPath>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#7dd3fc" />
              <Stop offset="1" stopColor="#0284c7" />
            </LinearGradient>
          </Defs>

          {/* Corpo do copo */}
          <Path
            d={GLASS_OUTER}
            fill={isDark ? colors.surface : '#ffffff'}
            stroke={colors.primaryBright}
            strokeWidth={3}
            strokeLinejoin="round"
          />

          {/* Água (recortada no interior do copo) */}
          {hasWater && (
            <G clipPath={`url(#${clipId})`}>
              <Rect x={22} y={waterTop} width={74} height={146 - waterTop} fill={`url(#${gradientId})`} />
              <Path
                d={`M 22 ${waterTop} Q 36 ${waterTop - 4} 50 ${waterTop} T 78 ${waterTop} T 100 ${waterTop} L 100 ${waterTop + 6} L 22 ${waterTop + 6} Z`}
                fill="#7dd3fc"
                opacity={0.95}
              />
              {pct > 0.18 && (
                <>
                  <Circle cx={46} cy={Math.max(64, waterTop + 18)} r={2.4} fill="#ffffff" opacity={0.42} />
                  <Circle cx={70} cy={Math.max(86, waterTop + 30)} r={1.8} fill="#ffffff" opacity={0.34} />
                  <Circle cx={58} cy={Math.max(104, waterTop + 44)} r={1.5} fill="#ffffff" opacity={0.3} />
                </>
              )}
              <Rect x={40} y={56} width={5} height={52} rx={2.5} fill="#ffffff" opacity={0.35} />
            </G>
          )}

          {/* Borda superior do copo */}
          <Rect
            x={22}
            y={9}
            width={74}
            height={11}
            rx={5.5}
            fill={isDark ? colors.cardAlt : '#e0f2fe'}
            stroke={colors.primaryBright}
            strokeWidth={2.5}
          />

          {/* Etiqueta central para leitura confortável sobre a água */}
          <Rect x={31} y={64} width={56} height={38} rx={13} fill="#ffffff" opacity={0.92} />
        </Svg>

        <View style={styles.cupTextWrap} pointerEvents="none">
          <Text style={[styles.cupValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {value.toLocaleString('pt-BR')}
          </Text>
          <Text style={[styles.cupUnit, { color: colors.textBody }]}>ml</Text>
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable
          onPress={() => canDecrease && onChange(Math.max(0, value - step))}
          disabled={!canDecrease || saving}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: isDark ? colors.surface : '#ffffff' },
            (!canDecrease || saving) && styles.disabled,
            pressed && canDecrease && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Remover ${step} ml`}
          accessibilityState={{ disabled: !canDecrease || saving }}
        >
          <Ionicons name="remove" size={20} color={colors.text} />
        </Pressable>

        <Text style={[styles.stepLabel, { color: colors.textBody }]}>{step} ml</Text>

        <Pressable
          onPress={() => onChange(value + step)}
          disabled={saving}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: isDark ? colors.primarySoft : '#0ea5e9' },
            saving && styles.disabled,
            pressed && !saving && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Adicionar ${step} ml`}
          accessibilityState={{ disabled: saving }}
        >
          <Ionicons name="add" size={22} color="#ffffff" />
        </Pressable>
      </View>

      <Text style={[styles.goal, { color: colors.textBody }]}>
        {Math.round(pct * 100)}% da meta de {(goal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} L
      </Text>
    </View>
  );
}

const styles = themed({
  wrap: { alignItems: 'center', gap: 10 },
  cupWrap: { width: 118, height: 146, alignItems: 'center', justifyContent: 'center' },
  cupTextWrap: {
    position: 'absolute',
    left: 31,
    top: 64,
    width: 56,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0,
  },
  cupValue: { fontSize: 18, fontWeight: '800', color: '#171717', letterSpacing: -0.4 },
  cupUnit: { fontSize: 9.5, fontWeight: '700', color: '#404040', marginTop: -2 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  stepLabel: { fontSize: typography.compact.fontSize, fontWeight: '600', color: '#737373', minWidth: 54, textAlign: 'center' },
  goal: { fontSize: 12, color: '#737373', textAlign: 'center' },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.95 }] },
});
