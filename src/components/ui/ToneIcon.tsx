import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme';
import { categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';
import type { AppIconName } from './AppIcon';

interface ToneIconProps {
  name: AppIconName;
  tone: CategoryTone;
  /** Tamanho do glifo do ícone. */
  size?: number;
  /** Lado do quadrado colorido. */
  boxSize?: number;
}

/**
 * Ícone na cor da categoria sobre um quadrado pastel suave.
 * Padroniza os cabeçalhos e cards no estilo VITRACK (leve, sem blocos saturados).
 */
export function ToneIcon({ name, tone, size = 17, boxSize = 32 }: ToneIconProps) {
  const { isDark } = useTheme();
  return (
    <View
      style={{
        width: boxSize,
        height: boxSize,
        borderRadius: Math.round(boxSize * 0.34),
        backgroundColor: categoryTintFor(tone, isDark),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={name} size={size} color={categoryInk[tone]} />
    </View>
  );
}
