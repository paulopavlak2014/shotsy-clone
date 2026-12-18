import { View, Text, TouchableOpacity, StyleProp, ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, themed } from '@/theme';
import { Reveal } from './Reveal';

interface ScreenHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Mostra o botão voltar. Default: true. */
  showBack?: boolean;
  onBack?: () => void;
  /** Conteúdo alinhado à direita (ex.: um botão de ação). */
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Cabeçalho padrão das telas.
 * Em telas empilhadas (push) o botão voltar aparece sozinho; em abas use
 * `showBack={false}` ou omita este componente.
 */
export function ScreenHeader({ title, subtitle, showBack = true, onBack, action, style }: ScreenHeaderProps) {
  const router = useRouter();
  const { colors, isDark } = useTheme();

  const handleBack = () => {
    if (onBack) return onBack();
    // Sem histórico (deep link / primeira tela) cai no dashboard.
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <Reveal offset={6} duration={380}>
      <View style={[styles.container, style]}>
        {showBack && (
        <TouchableOpacity
          onPress={handleBack}
          style={[styles.backButton, { backgroundColor: isDark ? colors.surface : '#fff', borderColor: colors.border }]}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
      )}
      <View style={styles.texts}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
    </Reveal>
  );
}

const styles = themed({
  container: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 4 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, gap: 3 },
  action: { marginLeft: 'auto' },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { fontSize: 13, lineHeight: 18 },
});
