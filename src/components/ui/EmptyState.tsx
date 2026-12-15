import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './Button';
import type { AppIconName } from './AppIcon';
import { themed } from '@/theme';
import { category, categorySoft, type as typography, type CategoryTone } from '@/theme/tokens';

interface EmptyStateProps {
  icon: AppIconName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: CategoryTone;
}

/**
 * Estado vazio único do app: ícone em círculo suave, frase curta e ação.
 */
export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  tone = 'dose',
}: EmptyStateProps) {
  return (
    <View style={styles.wrap}>
      <View style={[styles.iconBox, { backgroundColor: categorySoft(tone) }]}>
        <Ionicons name={icon} size={24} color={categoryColor(tone)} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <Button variant="outline" size="small" onPress={onAction} style={styles.action}>
          {actionLabel}
        </Button>
      ) : null}
    </View>
  );
}


function categoryColor(tone: CategoryTone): string {
  return category[tone];
}

const styles = themed({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 16, gap: 8 },
  iconBox: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title: { fontSize: typography.bodyStrong.fontSize, fontWeight: '700', color: '#171717', textAlign: 'center' },
  description: { fontSize: typography.compact.fontSize, lineHeight: 19, color: '#737373', textAlign: 'center', maxWidth: 320 },
  action: { marginTop: 8 },
});
