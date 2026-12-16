import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, ViewStyle } from 'react-native';
import { useReduceMotion } from './motion';

interface RevealProps {
  children: React.ReactNode;
  /** Atraso em ms para escalonar a entrada de itens (40–60 ms por item). */
  delay?: number;
  /** Duração da entrada (350–500 ms). */
  duration?: number;
  /** Deslocamento vertical inicial em px (curto: 6–10). */
  offset?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Entrada suave de blocos: opacity 0→1 e translateY curto→0, só com
 * transform/opacity (GPU). Comunica a montagem do conteúdo sem "piscar".
 * Com "reduzir movimento" ativo, aparece direto no estado final.
 */
export function Reveal({ children, delay = 0, duration = 420, offset = 8, style }: RevealProps) {
  const reduceMotion = useReduceMotion();
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay: Math.min(delay, 420),
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, duration, progress, reduceMotion]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] });

  return (
    <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}
