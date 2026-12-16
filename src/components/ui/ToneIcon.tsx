import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { categoryInk, type CategoryTone } from '@/theme/tokens';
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
 * Ícone branco em quadrado sólido na cor da categoria.
 * Padroniza os cabeçalhos coloridos das páginas e cards.
 */
export function ToneIcon({ name, tone, size = 17, boxSize = 32 }: ToneIconProps) {
  return (
    <View
      style={{
        width: boxSize,
        height: boxSize,
        borderRadius: Math.round(boxSize * 0.34),
        backgroundColor: categoryInk[tone],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={name} size={size} color="#ffffff" />
    </View>
  );
}
