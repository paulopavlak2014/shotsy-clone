import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme, themed } from '@/theme';
import { category, type } from '@/theme/tokens';
import { useReduceMotion } from './motion';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface ProgressRingProps {
  /** Progresso normalizado de 0 a 1. */
  progress: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  value?: string;
  caption?: string;
  accessibilityLabel?: string;
}

/**
 * Anel de progresso circular com preenchimento animado.
 * O valor central é texto separado (valor grande + legenda pequena).
 */
export function ProgressRing({
  progress,
  size = 112,
  strokeWidth = 10,
  color = category.dose,
  trackColor,
  label,
  value,
  caption,
  accessibilityLabel,
}: ProgressRingProps) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const radiusValue = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radiusValue;
  const animated = useRef(new Animated.Value(0)).current;
  const [display, setDisplay] = useState(reduceMotion ? clamped : 0);

  useEffect(() => {
    if (reduceMotion) {
      animated.setValue(clamped);
      setDisplay(clamped);
      return;
    }
    const id = animated.addListener(({ value }) => setDisplay(value));
    const animation = Animated.timing(animated, {
      toValue: clamped,
      duration: 600,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
      animated.removeListener(id);
    };
  }, [clamped, reduceMotion, animated]);

  const strokeDashoffset = circumference * (1 - Math.max(0, Math.min(1, display)));

  return (
    <View
      style={{ width: size, height: size }}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radiusValue}
          stroke={trackColor ?? colors.cardPressed}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radiusValue}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          fill="none"
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <View style={styles.center} pointerEvents="none">
        {label ? <Text style={styles.label}>{label}</Text> : null}
        {value ? <Text style={styles.value} numberOfLines={1}>{value}</Text> : null}
        {caption ? <Text style={styles.caption} numberOfLines={1}>{caption}</Text> : null}
      </View>
    </View>
  );
}

const styles = themed({
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  label: { fontSize: type.caption.fontSize, fontWeight: '600', color: '#737373', textAlign: 'center' },
  value: { ...type.headline, fontWeight: '700', color: '#171717', textAlign: 'center' },
  caption: { fontSize: type.caption.fontSize, color: '#737373', textAlign: 'center' },
});
