import { Image, ImageSourcePropType, Pressable, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { BrandMark, BrandWordmark } from './BrandMark';
import { themed, useTheme } from '@/theme';

interface NavItem {
  href: string;
  label: string;
  icon: ImageSourcePropType;
}

/** Ícones coloridos do Flaticon (Lineal Color) para cada área do app. */
const MAIN: NavItem[] = [
  { href: '/', label: 'Início', icon: require('../../../assets/flaticon/home.png') },
  { href: '/injections', label: 'Injeções', icon: require('../../../assets/flaticon/syringe.png') },
  { href: '/side-effects', label: 'Efeitos', icon: require('../../../assets/flaticon/effects.png') },
  { href: '/progress', label: 'Progresso', icon: require('../../../assets/flaticon/progress.png') },
  { href: '/settings', label: 'Ajustes', icon: require('../../../assets/flaticon/settings.png') },
];

const TOOLS: NavItem[] = [
  { href: '/food', label: 'Alimentação', icon: require('../../../assets/flaticon/salad.png') },
  { href: '/daily-log', label: 'Diário', icon: require('../../../assets/flaticon/diary.png') },
  { href: '/measurements', label: 'Medidas', icon: require('../../../assets/flaticon/measure.png') },
  { href: '/vitals', label: 'Pressão e glicemia', icon: require('../../../assets/flaticon/vitals.png') },
  { href: '/inventory', label: 'Estoque', icon: require('../../../assets/flaticon/stock.png') },
  { href: '/dose-planner', label: 'Planejador', icon: require('../../../assets/flaticon/planner.png') },
  { href: '/injection-sites', label: 'Rotação', icon: require('../../../assets/flaticon/rotation.png') },
];

/**
 * Navegação lateral para telas grandes.
 * No mobile as abas inferiores continuam sendo a navegação principal.
 */
export function AppSidebar() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const pathname = usePathname();

  const isActive = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href));

  const go = (href: string) => {
    if (isActive(href)) return;
    router.push(href as never);
  };

  const activeText = isDark ? colors.primaryDark : '#1b5fc0';

  const renderItem = (item: NavItem) => {
    const active = isActive(item.href);
    return (
      <Pressable
        key={item.href}
        onPress={() => go(item.href)}
        style={({ pressed }) => [
          styles.item,
          active && { backgroundColor: colors.primarySoft },
          pressed && styles.itemPressed,
        ]}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={item.label}
      >
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: active ? (isDark ? colors.surface : '#ffffff') : isDark ? colors.cardAlt : '#f3f6fa' },
          ]}
        >
          <Image source={item.icon} style={styles.icon} resizeMode="contain" />
        </View>
        <Text
          style={[
            styles.itemLabel,
            { color: active ? activeText : colors.textSecondary },
            active && styles.itemLabelActive,
          ]}
          numberOfLines={1}
        >
          {item.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.surface, borderRightColor: colors.border }]}>
      <View style={styles.brandRow}>
        <View style={[styles.brandMark, { backgroundColor: isDark ? colors.card : '#f4faff', borderColor: colors.border }]}>
          <BrandMark height={26} />
        </View>
        <View style={styles.brandText}>
          <BrandWordmark size={17} />
          <Text style={[styles.brandSub, { color: colors.textMuted }]}>ACOMPANHAMENTO PESSOAL</Text>
        </View>
      </View>

      <Text style={[styles.sectionLabel, { color: colors.textFaint }]}>Principal</Text>
      <View style={styles.nav}>{MAIN.map(renderItem)}</View>

      <Text style={[styles.sectionLabel, styles.sectionLabelTools, { color: colors.textFaint }]}>Ferramentas</Text>
      <View style={styles.nav}>{TOOLS.map(renderItem)}</View>

      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <View style={[styles.dot, { backgroundColor: isDark ? '#34d399' : '#00b287' }]} />
        <Text style={[styles.footerText, { color: colors.textMuted }]}>Dados salvos neste dispositivo</Text>
      </View>
    </View>
  );
}

const styles = themed({
  root: {
    width: 252,
    paddingHorizontal: 14,
    paddingVertical: 20,
    borderRightWidth: 1,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, marginBottom: 20 },
  brandMark: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: { flex: 1, minWidth: 0 },
  brandSub: { fontSize: 8, fontWeight: '700', letterSpacing: 0.5, marginTop: 3 },
  nav: { gap: 3 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    minHeight: 44,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { width: 24, height: 24 },
  itemPressed: { opacity: 0.75 },
  itemLabel: { flex: 1, fontSize: 13.5, fontWeight: '600' },
  itemLabelActive: { fontWeight: '800' },
  sectionLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.1,
    marginTop: 14,
    marginBottom: 6,
    paddingHorizontal: 10,
  },
  sectionLabelTools: { marginTop: 20 },
  footer: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  footerText: { fontSize: 10, fontWeight: '600', flex: 1 },
});
