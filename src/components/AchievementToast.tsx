import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSettings } from '@/hooks';
import { subscribeAchievementUnlocked } from '@/services/achievements';
import { achievementDefinition, type AchievementKey } from '@/utils/achievements';
import { useTheme } from '@/theme';

const TROPHY_ICON = require('../../assets/flaticon/trophy.png');

/**
 * Aviso discreto (sem som nem vibração) quando uma conquista é desbloqueada.
 * Pode ser desligado em Ajustes → Rotina e aparência → Aviso de conquistas.
 */
export function AchievementToast() {
  const { colors, isDark } = useTheme();
  const { data: settings } = useSettings();
  const enabled = settings?.achievementsNotificationsEnabled !== false;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const [keys, setKeys] = useState<AchievementKey[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeAchievementUnlocked((newKeys) => {
      if (!enabledRef.current || newKeys.length === 0) return;
      setKeys((previous) => Array.from(new Set([...previous, ...newKeys])));
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!enabled) {
      setKeys([]);
      return;
    }
    if (keys.length === 0) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setKeys([]), 5000);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [keys, enabled]);

  if (!enabled || keys.length === 0) return null;

  const definitions = keys
    .map((key) => achievementDefinition(key))
    .filter((definition): definition is NonNullable<typeof definition> => definition != null);
  if (definitions.length === 0) return null;

  const title = definitions.length === 1 ? 'Conquista desbloqueada' : `${definitions.length} conquistas desbloqueadas`;
  const names =
    definitions.length <= 2
      ? definitions.map((definition) => definition.title).join(' · ')
      : `${definitions
          .slice(0, 2)
          .map((definition) => definition.title)
          .join(' · ')} e mais ${definitions.length - 2}`;

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View
        style={[
          styles.toast,
          {
            backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
            borderColor: colors.borderStrong,
            shadowColor: '#000',
          },
        ]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${title}: ${names}`}
      >
        <View style={[styles.iconBox, { backgroundColor: isDark ? colors.primarySoft : '#eaf3ff' }]}>
          <Image source={TROPHY_ICON} style={styles.icon} resizeMode="contain" accessible={false} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.names, { color: colors.textBody }]} numberOfLines={2}>
            {names}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setKeys([])}
          style={styles.close}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Fechar aviso de conquista"
        >
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 88,
    paddingHorizontal: 16,
    alignItems: 'center',
    zIndex: 60,
  },
  toast: {
    width: '100%',
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 4,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 6,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { width: 24, height: 24 },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontSize: 13.5, fontWeight: '800' },
  names: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  close: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
