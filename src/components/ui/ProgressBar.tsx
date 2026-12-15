import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '@/theme';
import { category, duration, radius } from '@/theme/tokens';
import { useReduceMotion } from './motion';

interface ProgressBarProps {
  /** Progresso normalizado de 0 a 1. */
  value: number;
  color?: string;
  trackColor?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Barra de progresso com preenchimento animado por transform (GPU).
 * O trilho tem largura total; o preenchimento desliza da esquerda para a
 * direita via translateX, sem animar width.
 */
export function ProgressBar({
  value,
  color = category.dose,
  trackColor,
  height = 8,
  style,
  accessibilityLabel,
}: ProgressBarProps) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [width, setWidth] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

  useEffect(() => {
    if (width === 0) return;
    if (reduceMotion) {
      progress.setValue(clamped);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: clamped,
      duration: 450,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [clamped, width, reduceMotion, progress]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-width, 0],
  });

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[
        styles.track,
        {
          height,
          borderRadius: height / 2,
          backgroundColor: trackColor ?? colors.cardPressed,
        },
        style,
      ]}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      {width > 0 && (
        <Animated.View
          style={{
            width,
            height,
            borderRadius: height / 2,
            backgroundColor: color,
            transform: [{ translateX }],
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
  },
});

// Mantém a referência para quem quiser reutilizar os raios do design system.
export const PROGRESS_RADIUS = radius.pill;
export const PROGRESS_DURATION = duration.slow;
