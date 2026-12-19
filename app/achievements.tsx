'use client';

import { useMemo } from 'react';
import { ActivityIndicator, Image, ImageSourcePropType, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Badge, ProgressBar, ScreenHeader } from '@/components/ui';
import { useAchievements } from '@/hooks';
import { formatDateOnly } from '@/utils/format';
import type { AchievementGroupKey, AchievementState } from '@/utils/achievements';
import { themed, useTheme } from '@/theme';
import { categoryTintFor, type CategoryTone } from '@/theme/tokens';

const GROUP_ICONS: Record<AchievementGroupKey, ImageSourcePropType> = {
  doses: require('../assets/flaticon/syringe.png'),
  adherence: require('../assets/flaticon/calendar.png'),
  records: require('../assets/flaticon/diary.png'),
  weight: require('../assets/flaticon/measure.png'),
};

const GROUP_TONES: Record<AchievementGroupKey, CategoryTone> = {
  doses: 'dose',
  adherence: 'calendar',
  records: 'diary',
  weight: 'weight',
};

export default function AchievementsScreen() {
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 760;
  const { data: states = [], isLoading } = useAchievements();

  const unlocked = useMemo(() => states.filter((item) => item.unlocked), [states]);
  const pending = useMemo(() => states.filter((item) => !item.unlocked), [states]);
  const total = states.length;
  const progress = total > 0 ? unlocked.length / total : 0;

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: isWide ? 24 : 16, paddingTop: isWide ? 28 : 20 },
      ]}
    >
      <View style={styles.page}>
        <ScreenHeader
          title="Conquistas"
          subtitle="Marcos calculados a partir dos seus registros, direto no aparelho"
        />

        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.summaryTop}>
            <View
              style={[
                styles.summaryIcon,
                { backgroundColor: isDark ? colors.cardAlt : categoryTintFor('goal', false) },
              ]}
            >
              <Image
                source={require('../assets/flaticon/trophy.png')}
                style={styles.summaryGlyph}
                resizeMode="contain"
                accessible={false}
              />
            </View>
            <View style={styles.flex1}>
              <Text style={[styles.summaryTitle, { color: colors.text }]} accessibilityRole="header">
                {unlocked.length} de {total} desbloqueadas
              </Text>
              <Text style={[styles.summarySubtitle, { color: colors.textMuted }]}>
                {unlocked.length === 0
                  ? 'As conquistas aparecem conforme você registra doses, peso e diário.'
                  : 'Os marcos já desbloqueados guardam a data em que foram atingidos.'}
              </Text>
            </View>
          </View>
          <ProgressBar
            value={progress}
            height={9}
            color={colors.primary}
            trackColor={isDark ? colors.cardPressed : '#e4eaf2'}
            accessibilityLabel={`${unlocked.length} de ${total} conquistas desbloqueadas`}
          />
          <Text style={[styles.note, { color: colors.textMuted }]}>
            Sem metas de peso impostas e sem interpretação clínica. Tudo é calculado localmente a partir dos seus
            registros.
          </Text>
        </View>

        {isLoading && states.length === 0 ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>Calculando conquistas…</Text>
          </View>
        ) : (
          <>
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
                  Desbloqueadas
                </Text>
                <Badge variant="success" size="small">
                  {unlocked.length}
                </Badge>
              </View>
              {unlocked.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="trophy-outline" size={24} color={colors.textMuted} />
                  <Text style={[styles.emptyText, { color: colors.textBody }]}>
                    Nenhuma conquista desbloqueada ainda. Seus marcos aparecerão aqui com a data em que foram
                    atingidos.
                  </Text>
                </View>
              ) : (
                <View style={styles.list}>
                  {unlocked.map((item) => (
                    <AchievementCard key={item.key} item={item} />
                  ))}
                </View>
              )}
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
                  Pendentes
                </Text>
                <Badge variant="default" size="small">
                  {pending.length}
                </Badge>
              </View>
              {pending.length === 0 ? (
                <View
                  style={[
                    styles.emptyBox,
                    { backgroundColor: isDark ? colors.card : colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="checkmark-circle-outline" size={24} color={colors.textMuted} />
                  <Text style={[styles.emptyText, { color: colors.textBody }]}>
                    Todas as conquistas atuais foram desbloqueadas.
                  </Text>
                </View>
              ) : (
                <View style={styles.list}>
                  {pending.map((item) => (
                    <AchievementCard key={item.key} item={item} />
                  ))}
                </View>
              )}
            </View>
          </>
        )}
      </View>
    </ScrollView>
  );
}

function AchievementCard({ item }: { item: AchievementState }) {
  const { colors, isDark } = useTheme();
  const tone = GROUP_TONES[item.group];
  const dateLabel = item.unlocked && item.unlockedAt != null ? formatDateOnly(item.unlockedAt) : null;
  const statusLabel = item.unlocked
    ? `Desbloqueada${dateLabel ? ` em ${dateLabel}` : ''}`
    : 'Pendente';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: item.unlocked ? 1 : 0.9,
        },
      ]}
      accessible
      accessibilityLabel={`${item.title}. ${item.description} ${statusLabel}.`}
    >
      <View
        style={[
          styles.cardIcon,
          {
            backgroundColor: item.unlocked
              ? categoryTintFor(tone, isDark)
              : isDark
              ? colors.cardAlt
              : colors.card,
          },
        ]}
      >
        {item.unlocked ? (
          <Image source={GROUP_ICONS[item.group]} style={styles.cardGlyph} resizeMode="contain" accessible={false} />
        ) : (
          <Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} />
        )}
      </View>
      <View style={styles.cardCopy}>
        <Text style={[styles.cardGroup, { color: colors.textMuted }]}>{item.groupLabel.toUpperCase()}</Text>
        <Text style={[styles.cardTitle, { color: item.unlocked ? colors.text : colors.textBody }]}>
          {item.title}
        </Text>
        <Text style={[styles.cardDesc, { color: colors.textMuted }]}>{item.description}</Text>
      </View>
      <View style={styles.cardStatus}>
        {item.unlocked ? (
          <>
            <Badge variant="success" size="small">
              Desbloqueada
            </Badge>
            {dateLabel ? (
              <Text style={[styles.cardDate, { color: colors.textMuted }]}>{dateLabel}</Text>
            ) : null}
          </>
        ) : (
          <Badge variant="default" size="small">
            Pendente
          </Badge>
        )}
      </View>
    </View>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f4f5f7' },
  content: { paddingBottom: 96 },
  page: { width: '100%', maxWidth: 860, alignSelf: 'center', gap: 16 },
  flex1: { flex: 1, minWidth: 0 },
  summaryCard: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  summaryIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  summaryGlyph: { width: 28, height: 28 },
  summaryTitle: { fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  summarySubtitle: { fontSize: 12.5, lineHeight: 18, color: '#6b7a90', marginTop: 2 },
  note: { fontSize: 11.5, lineHeight: 17, color: '#6b7a90' },
  loading: { paddingVertical: 40, alignItems: 'center', gap: 10 },
  loadingText: { fontSize: 13, fontWeight: '600', color: '#6b7a90' },
  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
  sectionTitle: { fontSize: 16.5, lineHeight: 22, fontWeight: '800', letterSpacing: -0.2, color: '#14243b' },
  list: { gap: 8 },
  emptyBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: { fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 420 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  cardIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  cardGlyph: { width: 24, height: 24 },
  cardCopy: { flex: 1, minWidth: 0, gap: 2 },
  cardGroup: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6, color: '#6b7a90' },
  cardTitle: { fontSize: 14.5, lineHeight: 19, fontWeight: '800', color: '#14243b' },
  cardDesc: { fontSize: 12, lineHeight: 17, fontWeight: '500', color: '#6b7a90' },
  cardStatus: { alignItems: 'flex-end', gap: 4, maxWidth: 112 },
  cardDate: { fontSize: 10.5, fontWeight: '700', color: '#6b7a90' },
});
