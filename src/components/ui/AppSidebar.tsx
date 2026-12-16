import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppIcon } from './AppIcon';
import { usePathname, useRouter } from 'expo-router';
import { themed, useTheme } from '@/theme';

const MAIN = [
  { href: '/', label: 'Início', icon: 'home-outline' },
  { href: '/injections', label: 'Injeções', icon: 'medkit-outline' },
  { href: '/side-effects', label: 'Efeitos', icon: 'warning-outline' },
  { href: '/progress', label: 'Progresso', icon: 'trending-up-outline' },
  { href: '/settings', label: 'Ajustes', icon: 'settings-outline' },
] as const;

const TOOLS = [
  { href: '/food', label: 'Alimentação', icon: 'restaurant-outline' },
  { href: '/body-measurements', label: 'Medidas', icon: 'body-outline' },
  { href: '/inventory', label: 'Estoque', icon: 'cube-outline' },
  { href: '/daily-log', label: 'Diário', icon: 'book-outline' },
  { href: '/vitals', label: 'Pressão e glicemia', icon: 'pulse-outline' },
  { href: '/dose-planner', label: 'Planejador', icon: 'calendar-outline' },
  { href: '/injection-sites', label: 'Rotação', icon: 'sync-outline' },
] as const;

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
          return (
            <Pressable
              key={item.href}
              onPress={() => go(item.href)}
              style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && styles.itemPressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
            >
              <Ionicons name={item.icon} size={19} color={active ? colors.primary : colors.textMuted} />
              <Text style={[styles.itemLabel, active && { color: colors.primary, fontWeight: '700' }]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionLabel}>Ferramentas</Text>
      <View style={styles.nav}>
        {TOOLS.map((item) => {
          const active = isActive(item.href);
          return (
            <Pressable
              key={item.href}
              onPress={() => go(item.href)}
              style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && styles.itemPressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.label}
            >
              <Ionicons name={item.icon} size={18} color={active ? colors.primary : colors.textMuted} />
              <Text style={[styles.itemLabel, active && { color: colors.primary, fontWeight: '700' }]}>{item.label}</Text>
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
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
  },
  itemActive: { backgroundColor: '#f0fdf4' },
  itemPressed: { opacity: 0.75 },
  itemLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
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
