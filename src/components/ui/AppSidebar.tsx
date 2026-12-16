import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppIcon } from './AppIcon';
import { usePathname, useRouter } from 'expo-router';
import { themed, useTheme } from '@/theme';
import { categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  tone: CategoryTone;
}

/** Cada item do menu tem um tom próprio (um de cada cor). */
const MAIN: NavItem[] = [
  { href: '/', label: 'Início', icon: 'home-outline', tone: 'dose' },
  { href: '/injections', label: 'Injeções', icon: 'medkit-outline', tone: 'mood' },
  { href: '/side-effects', label: 'Efeitos', icon: 'warning-outline', tone: 'effect' },
  { href: '/progress', label: 'Progresso', icon: 'trending-up-outline', tone: 'stock' },
  { href: '/settings', label: 'Ajustes', icon: 'settings-outline', tone: 'pressure' },
];

const TOOLS: NavItem[] = [
  { href: '/food', label: 'Alimentação', icon: 'restaurant-outline', tone: 'glucose' },
  { href: '/measurements', label: 'Medidas', icon: 'body-outline', tone: 'weight' },
  { href: '/inventory', label: 'Estoque', icon: 'cube-outline', tone: 'money' },
  { href: '/daily-log', label: 'Diário', icon: 'book-outline', tone: 'diary' },
  { href: '/vitals', label: 'Pressão e glicemia', icon: 'pulse-outline', tone: 'alert' },
  { href: '/dose-planner', label: 'Planejador', icon: 'calendar-outline', tone: 'calendar' },
  { href: '/injection-sites', label: 'Rotação', icon: 'sync-outline', tone: 'goal' },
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

  return (
    <View style={styles.root}>
      <View style={styles.brandRow}>
        <AppIcon name="pulse" size={26} color="#0284c7" />
        <View>
          <Text style={styles.brand}>Shotsy</Text>
          <Text style={styles.brandSub}>Acompanhamento GLP-1</Text>
        </View>
      </View>

      <View style={styles.nav}>
        {MAIN.map((item) => {
          const active = isActive(item.href);
          const ink = categoryInk[item.tone];
          return (
            <Pressable
              key={item.href}
              onPress={() => go(item.href)}
              style={({ pressed }) => [
                styles.item,
                active && { backgroundColor: categoryTintFor(item.tone, isDark) },
                pressed && styles.itemPressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
            >
              <View
                style={[
                  styles.iconBubble,
                  { backgroundColor: active ? ink : categoryTintFor(item.tone, isDark) },
                ]}
              >
                <Ionicons name={item.icon} size={17} color={active ? '#ffffff' : ink} />
              </View>
              <Text
                style={[
                  styles.itemLabel,
                  { color: active ? ink : colors.textSecondary },
                  active && styles.itemLabelActive,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionLabel}>Ferramentas</Text>
      <View style={styles.nav}>
        {TOOLS.map((item) => {
          const active = isActive(item.href);
          const ink = categoryInk[item.tone];
          return (
            <Pressable
              key={item.href}
              onPress={() => go(item.href)}
              style={({ pressed }) => [
                styles.item,
                active && { backgroundColor: categoryTintFor(item.tone, isDark) },
                pressed && styles.itemPressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
            >
              <View
                style={[
                  styles.iconBubble,
                  { backgroundColor: active ? ink : categoryTintFor(item.tone, isDark) },
                ]}
              >
                <Ionicons name={item.icon} size={17} color={active ? '#ffffff' : ink} />
              </View>
              <Text
                style={[
                  styles.itemLabel,
                  { color: active ? ink : colors.textSecondary },
                  active && styles.itemLabelActive,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        <View style={[styles.dot, { backgroundColor: isDark ? '#4ade80' : '#16a34a' }]} />
        <Text style={styles.footerText}>Dados salvos neste dispositivo</Text>
      </View>
    </View>
  );
}

const styles = themed({
  root: {
    width: 248,
    paddingHorizontal: 14,
    paddingVertical: 18,
    backgroundColor: '#fff',
    borderRightWidth: 1,
    borderRightColor: '#e4e9f0',
    gap: 4,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, marginBottom: 18 },
  brandIcon: { fontSize: 26 },
  brand: { fontSize: 17, fontWeight: '800', color: '#18181b', letterSpacing: -0.2 },
  brandSub: { fontSize: 10.5, color: '#71717a', marginTop: 1 },
  nav: { gap: 2 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    minHeight: 44,
  },
  iconBubble: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemPressed: { opacity: 0.75 },
  itemLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
  itemLabelActive: { fontWeight: '700' },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#a1a1aa',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: 18,
    marginBottom: 6,
    paddingHorizontal: 10,
  },
  footer: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  footerText: { fontSize: 10.5, color: '#71717a', flex: 1 },
});
