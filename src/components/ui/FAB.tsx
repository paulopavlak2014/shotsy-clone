import { useRef } from 'react';
import { Animated, Pressable, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, themed } from '@/theme';
import type { AppIconName } from './AppIcon';

interface FABProps {
  onPress: () => void;
  icon?: AppIconName;
  label: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Botão de ação principal flutuante (círculo escuro com "+").
 * Fica acima da barra de abas; no desktop, no canto do conteúdo.
 */
export function FAB({ onPress, icon = 'add', label, style }: FABProps) {
  const { isDark, colors } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;

  const animate = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 30,
      bounciness: 4,
    }).start();
  };

  return (
    <Animated.View style={[styles.wrap, { transform: [{ scale }] }, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => animate(0.94)}
        onPressOut={() => animate(1)}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: isDark ? '#f5f5f5' : '#171717',
            shadowColor: colors.shadow,
            opacity: pressed ? 0.92 : 1,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Ionicons name={icon} size={28} color={isDark ? '#171717' : '#ffffff'} />
      </Pressable>
    </Animated.View>
  );
}

const styles = themed({
  wrap: {
    position: 'absolute',
    right: 20,
    bottom: 88,
    zIndex: 20,
  },
  button: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 8,
  },
});

