import { View, useWindowDimensions } from 'react-native';
import { themed, useTheme } from '@/theme';

/**
 * Moldura responsiva do app.
 *
 * Em telefone ocupa a tela toda; no navegador limita a uma coluna central e
 * mostra duas colunas de respiro nas laterais. Sem isso a interface mobile é
 * esticada para a largura inteira do monitor, quebrando as proporções.
 */
export function WebShell({ children }: { children: React.ReactNode }) {
  useTheme(); // assina mudanças de tema
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const isTablet = width >= 600 && width < 960;

  // Desktop: sidebar (248) + conteúdo (~872). Mobile: largura total.
  const maxWidth = isDesktop ? 1120 : isTablet ? 680 : width;

  return (
    <View style={styles.outer}>
      <View style={[styles.inner, isDesktop && styles.innerDesktop, { maxWidth }]}>{children}</View>
    </View>
  );
}

const styles = themed({
  outer: { flex: 1, backgroundColor: '#f2f5f9', alignItems: 'center' },
  inner: { flex: 1, width: '100%' },
  // No desktop a coluna central ganha limites visíveis: sem isso a barra de
  // rolagem ficava solta no meio da tela, sem referência de onde o app começa.
  innerDesktop: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#e4e9f0' },
});
