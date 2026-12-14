import type { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme';
import { iconSize } from '@/theme/tokens';

/**
 * Ícone padrão da interface.
 *
 * A skill de UI proíbe emojis como ícones: aqui tudo passa por um único
 * componente, com tamanho e cor vindos do tema. Trocar de biblioteca no futuro
 * é mexer só neste arquivo.
 */
export type AppIconName = ComponentProps<typeof Ionicons>['name'];

interface Props {
  name: AppIconName;
  size?: number;
  color?: string;
}

export function AppIcon({ name, size = iconSize.md, color }: Props) {
  const { colors } = useTheme();
  return <Ionicons name={name} size={size} color={color ?? colors.textMuted} />;
}

/**
 * Emoji salvo no tratamento -> ícone vetorial equivalente.
 *
 * O banco guarda o emoji escolhido (dado do usuário) e a UI só traduz na
 * exibição, sem migração e sem alterar nenhum tratamento existente.
 */
const MED_ICON_MAP: Record<string, AppIconName> = {
  '💉': 'water',
  '💊': 'medkit',
  '🩹': 'bandage',
  '🧪': 'flask',
  '⚕️': 'medkit-outline',
  '🩺': 'pulse',
  '🧬': 'git-branch',
  '💧': 'water',
  '❤️': 'heart',
  '🫀': 'heart',
  '🩸': 'water',
};

export function medIconName(icon?: string | null): AppIconName {
  if (!icon) return 'medkit';
  return MED_ICON_MAP[icon] ?? 'medkit';
}

/** Ícones oferecidos ao cadastrar um tratamento (o valor gravado segue o emoji). */
export const MED_ICON_CHOICES: { emoji: string; icon: AppIconName; label: string }[] = [
  { emoji: '💉', icon: 'water', label: 'Injeção' },
  { emoji: '💊', icon: 'medkit', label: 'Comprimido' },
  { emoji: '🩹', icon: 'bandage', label: 'Adesivo' },
  { emoji: '🧪', icon: 'flask', label: 'Frasco' },
  { emoji: '⚕️', icon: 'medkit-outline', label: 'Saúde' },
  { emoji: '🩺', icon: 'pulse', label: 'Acompanhamento' },
];
