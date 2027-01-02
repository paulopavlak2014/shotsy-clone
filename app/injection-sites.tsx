'use client';

import { useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Badge, ScreenHeader, BodySiteMap, BODY_SITES, BODY_SITES_BACK, AppIcon, ToneIcon } from '@/components/ui';
import { formatDate, formatDateOnly, formatTimeAgo, parseJson } from '@/utils/format';
import {
  ALL_FRONT_SITE_IDS,
  BACK_SITE_IDS,
  isInjectionSiteReaction,
  moveInCycle,
  reactionsBySite,
  recommendedSiteId,
  resolveRotationCycle,
  rotationQueue,
  toggleInCycle,
} from '@/utils/rotation';
import { useActiveMedication, useInjections, useSettings, useSideEffects, useUpdateSetting } from '@/hooks';
import { themed, useTheme } from '@/theme';
import { categoryInk, type CategoryTone } from '@/theme/tokens';

const AREA_COLORS: Record<string, string> = {
  abdomen: '#0284c7',
  thigh: '#3b82f6',
  arm: '#f97316',
  back: '#14b8a6',
};

const AREA_LABELS: Record<string, string> = {
  abdomen: 'Abdômen',
  thigh: 'Coxa',
  arm: 'Braço',
  back: 'Costas',
};

const ALL_SITES = [...BODY_SITES, ...BODY_SITES_BACK];

export default function InjectionSitesScreen() {
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const areaTones: Record<string, CategoryTone> = { abdomen: 'dose', thigh: 'weight', arm: 'effect', back: 'diary' };
  const { data: activeMed } = useActiveMedication();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: sideEffects = [] } = useSideEffects(activeMed?.id);
  const { data: settings } = useSettings();
  const updateSetting = useUpdateSetting();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<'front' | 'back'>('front');

  const allowedIds = useMemo(() => {
    const fromCatalog = parseJson<string[]>(activeMed?.injectionSites ?? null, []);
    const valid = Array.isArray(fromCatalog) && fromCatalog.length > 0 ? fromCatalog : [...ALL_FRONT_SITE_IDS];
    return valid.filter((id) => ALL_SITES.some((site) => site.id === id));
  }, [activeMed?.injectionSites]);

  const allowedFront = useMemo(
    () => allowedIds.filter((id) => ALL_FRONT_SITE_IDS.includes(id as (typeof ALL_FRONT_SITE_IDS)[number])),
    [allowedIds]
  );
  const allowedBack = useMemo(() => allowedIds.filter((id) => BACK_SITE_IDS.includes(id as (typeof BACK_SITE_IDS)[number])), [allowedIds]);

  const storedCycle = Array.isArray(settings?.rotationCycle) ? (settings.rotationCycle as string[]) : null;
  const cycle = useMemo(() => resolveRotationCycle(allowedFront, storedCycle), [allowedFront, storedCycle]);

  const administered = useMemo(
    () => injections.filter((injection) => injection.status === 'administered'),
    [injections]
  );

  const siteStats = useMemo(
    () =>
      ALL_SITES.map((site) => {
        const siteInjections = administered
          .filter((injection) => injection.site === site.id)
          .sort((a, b) => (b.administeredAt ?? 0) - (a.administeredAt ?? 0));
        return {
          ...site,
          count: siteInjections.length,
          lastUsed: siteInjections[0]?.administeredAt ?? null,
          injections: siteInjections,
        };
      }),
    [administered]
  );

  const injectionSiteById = useMemo(() => {
    const map = new Map<string, string | null | undefined>();
    for (const injection of injections) map.set(injection.id, injection.site);
    return map;
  }, [injections]);

  const reactionCounts = useMemo(
    () => reactionsBySite(sideEffects, injectionSiteById),
    [sideEffects, injectionSiteById]
  );
  const repeatedReactionIds = useMemo(
    () => Object.entries(reactionCounts).filter(([, count]) => count >= 2).map(([id]) => id),
    [reactionCounts]
  );

  const recommendedId = useMemo(
    () =>
      recommendedSiteId(
        cycle,
        siteStats.map((site) => ({ id: site.id, count: site.count, lastUsed: site.lastUsed }))
      ) ?? allowedFront[0],
    [cycle, siteStats, allowedFront]
  );
  const recommendedSite = ALL_SITES.find((site) => site.id === recommendedId) ?? BODY_SITES[0];
  const recommendedStats = siteStats.find((site) => site.id === recommendedSite.id) ?? null;
  const queue = useMemo(() => rotationQueue(cycle, recommendedId), [cycle, recommendedId]);

  const lastUsedSite = useMemo(() => {
    const latest = [...administered]
      .filter((injection) => injection.site)
      .sort((a, b) => (b.administeredAt ?? 0) - (a.administeredAt ?? 0))[0];
    return latest?.site ? ALL_SITES.find((site) => site.id === latest.site) ?? null : null;
  }, [administered]);

  const selectedSite = selectedId ? ALL_SITES.find((site) => site.id === selectedId) ?? null : null;
  const selectedStats = selectedSite ? siteStats.find((site) => site.id === selectedSite.id) : null;

  const saveCycle = (next: string[]) => {
    updateSetting.mutate({ key: 'rotationCycle', value: next });
  };

  const toggleSite = (id: string) => {
    saveCycle(toggleInCycle(cycle, id, allowedFront));
  };

  const moveSite = (id: string, delta: number) => {
    saveCycle(moveInCycle(cycle, id, delta));
  };

  const selectedReactionCount = selectedSite ? reactionCounts[selectedSite.id] ?? 0 : 0;
  const displaySites = view === 'back' ? BODY_SITES_BACK.filter((site) => allowedIds.includes(site.id)) : BODY_SITES.filter((site) => allowedIds.includes(site.id));

  if (!activeMed) {
    return (
      <View style={styles.emptyContainer}>
        <AppIcon name="sync" size={52} />
        <Text style={styles.emptyTitle}>Nenhum medicamento ativo</Text>
        <Text style={styles.emptyDesc}>Configure seu medicamento em Ajustes</Text>
        <Button variant="primary" onPress={() => router.push('/settings')}>
          Ir para Ajustes
        </Button>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader
        title="Rotação de locais"
        subtitle={`${activeMed.name} · planeje e acompanhe os locais de aplicação`}
      />

      {/* Recomendação */}
      <Card style={styles.recommendCard} tone="dose">
        <View style={styles.recommendHeader}>
          <View style={[styles.recommendIcon, { backgroundColor: categoryInk.dose }]}>
            <Ionicons name="checkmark-circle" size={24} color="#ffffff" />
          </View>
          <View style={styles.recommendInfo}>
            <Text style={[styles.recommendTitle, { color: categoryInk.dose }]}>Local recomendado</Text>
            <Text style={[styles.recommendSite, { color: colors.text }]}>{recommendedSite.label}</Text>
            <Text style={[styles.recommendReason, { color: colors.textBody }]}>
              {queue.length <= 1
                ? 'Ative mais locais no ciclo abaixo para alternar.'
                : !recommendedStats || recommendedStats.count === 0
                ? 'Ainda não usado · próximo do ciclo'
                : `Usado ${recommendedStats.count}x · último ${recommendedStats.lastUsed ? formatTimeAgo(recommendedStats.lastUsed) : 'há muito tempo'}`}
            </Text>
          </View>
        </View>
        <View style={styles.recommendStats}>
          <View style={styles.recommendStat}>
            <Text style={styles.recommendStatValue}>{recommendedStats?.count ?? 0}</Text>
            <Text style={styles.recommendStatLabel}>aplicações</Text>
          </View>
          <View style={styles.recommendStat}>
            <Text style={styles.recommendStatValue} numberOfLines={1}>
              {recommendedStats?.lastUsed ? formatDateOnly(recommendedStats.lastUsed) : 'Nunca'}
            </Text>
            <Text style={styles.recommendStatLabel}>Último uso</Text>
          </View>
          <View style={styles.recommendStat}>
            <Text style={styles.recommendStatValue}>{cycle.length}</Text>
            <Text style={styles.recommendStatLabel}>Locais ativos</Text>
          </View>
        </View>
      </Card>

      {/* Mapa corporal */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.rowTitle}>
            <ToneIcon name="map" tone="calendar" />
            <Text style={styles.sectionTitle}>Mapa corporal</Text>
          </View>
          {allowedBack.length > 0 && (
            <View style={styles.viewToggle}>
              {([
                ['front', 'Frente'],
                ['back', 'Costas'],
              ] as const).map(([mode, label]) => {
                const active = view === mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    style={[styles.viewToggleBtn, active && styles.viewToggleBtnActive]}
                    onPress={() => setView(mode)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.viewToggleText, active && styles.viewToggleTextActive]}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
        <Card style={styles.bodyMapCard} tone="calendar">
          <View style={styles.bodyMap}>
            <BodySiteMap
              height={420}
              sites={displaySites}
              selectedId={selectedId}
              recommendedId={recommendedId}
              lastUsedId={lastUsedSite?.id}
              alertIds={repeatedReactionIds}
              bodyColor={isDark ? '#5b6da8' : '#818cf8'}
              detailColor={isDark ? '#c7d2fe' : '#4338ca'}
              onSelect={(site) => setSelectedId(site.id)}
            />
          </View>
          <Text style={styles.mapHint}>Toque em um ponto para ver o histórico e as reações daquele local.</Text>
          <View style={styles.legend}>
            {(['abdomen', 'thigh', 'arm', 'back'] as const).map((area) =>
              displaySites.some((site) => site.area === area) ? (
                <View key={area} style={styles.legendItem}>
                  <View style={[styles.legendColor, { backgroundColor: AREA_COLORS[area] }]} />
                  <Text style={styles.legendText}>{AREA_LABELS[area]}</Text>
                </View>
              ) : null
            )}
            <View style={styles.legendItem}>
              <View style={styles.legendPinRecommended} />
              <Text style={styles.legendText}>Recomendado</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.legendPinLastUsed} />
              <Text style={styles.legendText}>Último usado</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.legendPinAlert} />
              <Text style={styles.legendText}>Reações repetidas</Text>
            </View>
          </View>
        </Card>
      </View>

      {/* Histórico do local selecionado */}
      {selectedSite && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.rowTitle}>
              <ToneIcon name="location" tone="pressure" />
              <Text style={styles.sectionTitle}>Histórico: {selectedSite.label}</Text>
            </View>
            <Button variant="ghost" size="small" onPress={() => setSelectedId(null)}>
              Fechar
            </Button>
          </View>
          <Card padding={12} tone="pressure">
            {(selectedStats?.injections.length ?? 0) === 0 ? (
              <Text style={styles.noHistory}>Nenhuma aplicação registrada neste local ainda.</Text>
            ) : (
              <ScrollView style={{ maxHeight: 300 }} nestedScrollEnabled>
                {selectedStats!.injections.map((inj) => {
                  const reactions = sideEffects.filter(
                    (effect) => effect.injectionId === inj.id && isInjectionSiteReaction(effect.name)
                  );
                  return (
                    <View key={inj.id} style={styles.historyItem}>
                      <View style={styles.historyItemDate}>
                        <Text style={styles.historyItemDay}>{new Date(inj.administeredAt ?? inj.scheduledAt).getDate()}</Text>
                        <Text style={styles.historyItemMonth}>
                          {new Date(inj.administeredAt ?? inj.scheduledAt).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.historyItemDose}>
                          {String(inj.dose).replace('.', ',')} {inj.doseUnit}
                        </Text>
                        <Text style={styles.historyItemTime}>
                          {formatDate(inj.administeredAt ?? inj.scheduledAt)} · {formatTimeAgo(inj.administeredAt ?? inj.scheduledAt)}
                        </Text>
                        {inj.notes ? <Text style={styles.historyItemNotes}>{inj.notes}</Text> : null}
                        {reactions.length > 0 && (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                            <Badge variant="warning" size="small">
                              Reação no local ({reactions.length})
                            </Badge>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
                {selectedReactionCount >= 2 && (
                  <Text style={styles.reactionWarning}>
                    Este local tem {selectedReactionCount} reações registradas. Considere alternar com outro local e falar com sua equipe de saúde.
                  </Text>
                )}
              </ScrollView>
            )}
          </Card>
        </View>
      )}

      {/* Estatísticas por local */}
      <View style={styles.section}>
        <View style={styles.rowTitle}>
          <ToneIcon name="stats-chart" tone="dose" />
          <Text style={styles.sectionTitle}>Estatísticas por local</Text>
        </View>
        <View style={styles.grid}>
          {siteStats
            .filter((site) => allowedIds.includes(site.id))
            .map((site) => {
              const reactions = reactionCounts[site.id] ?? 0;
              const repeated = reactions >= 2;
              const active = cycle.includes(site.id);
              const siteTone: CategoryTone = repeated ? 'alert' : areaTones[site.area] ?? 'calendar';
              return (
                <Card
                  key={site.id}
                  tone={siteTone}
                  style={[
                    styles.siteStatCard,
                    selectedId === site.id && styles.siteStatCardSelected,
                    repeated && styles.siteStatCardAlert,
                    !active && styles.siteStatCardInactive,
                  ]}
                  onPress={() => setSelectedId(site.id)}
                >
                  <View style={styles.siteStatHeader}>
                    <View style={[styles.siteStatIcon, { backgroundColor: categoryInk[siteTone] }]}>
                      <AppIcon name="location" size={18} color="#ffffff" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.siteStatName, { color: colors.text }]} numberOfLines={2}>{site.label}</Text>
                      <Text style={styles.siteStatArea}>
                        {AREA_LABELS[site.area]}
                        {!active ? ' · fora do ciclo' : ''}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.siteStatStats}>
                    <View style={styles.siteStatItem}>
                      <Text style={styles.siteStatValue}>{site.count}</Text>
                      <Text style={styles.siteStatLabel}>Total</Text>
                    </View>
                    <View style={styles.siteStatItem}>
                      <Text style={styles.siteStatValue} numberOfLines={1}>
                        {site.lastUsed ? formatDateOnly(site.lastUsed) : 'Nunca'}
                      </Text>
                      <Text style={styles.siteStatLabel}>Último</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {site.id === recommendedId && <Badge variant="brand" size="small">Recomendado</Badge>}
                    {site.id === lastUsedSite?.id && <Badge variant="info" size="small">Último usado</Badge>}
                    {reactions > 0 && (
                      <Badge variant={repeated ? 'danger' : 'warning'} size="small">
                        {repeated ? `Reações repetidas (${reactions})` : `1 reação no local`}
                      </Badge>
                    )}
                  </View>
                </Card>
              );
            })}
        </View>
      </View>

      {/* Próxima rotação sugerida */}
      <View style={styles.section}>
        <View style={styles.rowTitle}>
          <ToneIcon name="sync" tone="goal" />
          <Text style={styles.sectionTitle}>Próxima rotação sugerida</Text>
        </View>
        <Card style={styles.rotationCard} tone="goal">
          {queue.length === 0 ? (
            <Text style={styles.rotationNote}>Nenhum local ativo. Ative ao menos um local abaixo.</Text>
          ) : (
            <View style={styles.queueRow}>
              {queue.map((id, index) => {
                const site = ALL_SITES.find((item) => item.id === id);
                if (!site) return null;
                return (
                  <View key={id} style={styles.queueStep}>
                    <View style={[styles.queueCircle, index === 0 && styles.queueCircleCurrent, repeatedReactionIds.includes(id) && styles.queueCircleAlert]}>
                      <Text style={[styles.queueNumber, index === 0 && styles.queueNumberCurrent]}>{index + 1}</Text>
                    </View>
                    <Text style={[styles.queueLabel, index === 0 && styles.queueLabelCurrent]} numberOfLines={2}>
                      {site.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
          <Text style={styles.rotationNote}>
            O ciclo segue a ordem abaixo. A sugestão prioriza o local menos usado e nunca usados. Ajuste conforme a orientação da sua equipe de saúde.
          </Text>

          <View style={styles.cycleEditor}>
            <Text style={styles.cycleTitle}>Locais do ciclo (ordem e regiões)</Text>
            {BODY_SITES.filter((site) => allowedIds.includes(site.id)).map((site) => {
              const active = cycle.includes(site.id);
              const index = cycle.indexOf(site.id);
              return (
                <View key={site.id} style={styles.cycleRow}>
                  <TouchableOpacity
                    style={styles.cycleCheck}
                    onPress={() => toggleSite(site.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: active }}
                    accessibilityLabel={`${active ? 'Desativar' : 'Ativar'} ${site.label} no ciclo`}
                    hitSlop={4}
                  >
                    <Ionicons name={active ? 'checkbox' : 'square-outline'} size={22} color={active ? '#0284c7' : '#a3a3a3'} />
                  </TouchableOpacity>
                  <Text style={[styles.cycleLabel, !active && styles.cycleLabelOff]} numberOfLines={1}>
                    {site.label}
                    {active && index >= 0 ? ` · ${index + 1}º` : ''}
                  </Text>
                  {active && (
                    <>
                      <TouchableOpacity
                        style={styles.cycleArrow}
                        onPress={() => moveSite(site.id, -1)}
                        disabled={index <= 0}
                        accessibilityRole="button"
                        accessibilityLabel={`Subir ${site.label} no ciclo`}
                        hitSlop={4}
                      >
                        <Ionicons name="chevron-up" size={18} color={index <= 0 ? '#d4d4d4' : '#0369a1'} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.cycleArrow}
                        onPress={() => moveSite(site.id, 1)}
                        disabled={index >= cycle.length - 1}
                        accessibilityRole="button"
                        accessibilityLabel={`Descer ${site.label} no ciclo`}
                        hitSlop={4}
                      >
                        <Ionicons name="chevron-down" size={18} color={index >= cycle.length - 1 ? '#d4d4d4' : '#0369a1'} />
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              );
            })}
            {storedCycle != null && (
              <Button variant="ghost" size="small" onPress={() => saveCycle([])}>
                Restaurar ordem padrão (todos os locais)
              </Button>
            )}
          </View>
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#ffffff' },
  content: { padding: 20, paddingBottom: 80, gap: 18 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#ffffff' },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#171717', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#6b6b6b', textAlign: 'center', marginBottom: 24 },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#171717' },
  recommendCard: { padding: 16, gap: 14, backgroundColor: '#e0f2fe' },
  recommendHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
  recommendIcon: { width: 46, height: 46, borderRadius: 14, backgroundColor: '#ffffff', justifyContent: 'center', alignItems: 'center' },
  recommendInfo: { flex: 1 },
  recommendTitle: { fontSize: 12.5, color: '#075985', fontWeight: '600' },
  recommendSite: { fontSize: 19, fontWeight: '700', color: '#0c4a6e' },
  recommendReason: { fontSize: 12.5, color: '#075985', marginTop: 2, lineHeight: 17 },
  recommendStats: { flexDirection: 'row', gap: 8 },
  recommendStat: { flex: 1, alignItems: 'center', paddingVertical: 10, backgroundColor: '#ffffff', borderRadius: 12 },
  recommendStatValue: { fontSize: 16, fontWeight: '700', color: '#171717' },
  recommendStatLabel: { fontSize: 10.5, color: '#6b6b6b', marginTop: 2, textTransform: 'uppercase' },
  viewToggle: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderRadius: 999, padding: 3, gap: 2 },
  viewToggleBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  viewToggleBtnActive: { backgroundColor: '#ffffff' },
  viewToggleText: { fontSize: 12.5, fontWeight: '600', color: '#6b6b6b' },
  viewToggleTextActive: { color: '#0369a1', fontWeight: '700' },
  bodyMapCard: { padding: 0, overflow: 'hidden' },
  bodyMap: { paddingVertical: 12, alignItems: 'center' },
  mapHint: { fontSize: 12, color: '#6b6b6b', textAlign: 'center', paddingHorizontal: 16 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, padding: 16, borderTopWidth: 1, borderTopColor: '#ececec', justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendColor: { width: 14, height: 14, borderRadius: 4 },
  legendPin: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#ffffff', borderWidth: 2, borderColor: '#0284c7' },
  legendPinRecommended: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#0284c7', borderWidth: 2, borderColor: '#0284c7' },
  legendPinLastUsed: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#e0f2fe', borderWidth: 2, borderColor: '#0284c7' },
  legendPinAlert: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#ffffff', borderWidth: 2, borderColor: '#dc2626' },
  legendText: { fontSize: 12, color: '#52525b' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  siteStatCard: { flexBasis: '47%', flexGrow: 1, minWidth: 150, padding: 14 },
  siteStatCardSelected: { borderWidth: 2, borderColor: '#0284c7' },
  siteStatCardAlert: { backgroundColor: '#fef2f2' },
  siteStatCardInactive: { opacity: 0.6 },
  siteStatHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  siteStatIcon: { width: 38, height: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  siteStatName: { fontSize: 14.5, fontWeight: '600', color: '#171717' },
  siteStatArea: { fontSize: 11, color: '#6b6b6b' },
  siteStatStats: { flexDirection: 'row', gap: 10 },
  siteStatItem: { flex: 1, minWidth: 0 },
  siteStatValue: { fontSize: 16, fontWeight: '700', color: '#171717' },
  siteStatLabel: { fontSize: 10.5, color: '#6b6b6b', marginTop: 2, textTransform: 'uppercase' },
  historyItem: { flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#ececec' },
  historyItemDate: { alignItems: 'center', minWidth: 40 },
  historyItemDay: { fontSize: 18, fontWeight: '700', color: '#171717' },
  historyItemMonth: { fontSize: 10, color: '#6b6b6b', textTransform: 'uppercase' },
  historyItemDose: { fontSize: 15, fontWeight: '700', color: '#171717' },
  historyItemTime: { fontSize: 12, color: '#6b6b6b', marginTop: 2 },
  historyItemNotes: { fontSize: 12, color: '#6b6b6b', marginTop: 4, fontStyle: 'italic' },
  reactionWarning: { fontSize: 12, color: '#991b1b', backgroundColor: '#fef2f2', borderRadius: 10, padding: 10, marginTop: 8, lineHeight: 17 },
  noHistory: { textAlign: 'center', color: '#6b6b6b', padding: 20 },
  rotationCard: { padding: 16, gap: 12 },
  queueRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  queueStep: { alignItems: 'center', gap: 6, width: 76 },
  queueCircle: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#f0f0f0', borderWidth: 2, borderColor: '#e0e0e0', justifyContent: 'center', alignItems: 'center' },
  queueCircleCurrent: { backgroundColor: '#0284c7', borderColor: '#0284c7' },
  queueCircleAlert: { borderColor: '#dc2626' },
  queueNumber: { fontSize: 16, fontWeight: '700', color: '#6b6b6b' },
  queueNumberCurrent: { color: '#ffffff' },
  queueLabel: { fontSize: 11.5, color: '#52525b', textAlign: 'center' },
  queueLabelCurrent: { color: '#0369a1', fontWeight: '700' },
  rotationNote: { fontSize: 12, color: '#6b6b6b', textAlign: 'center', lineHeight: 17 },
  cycleEditor: { gap: 6, borderTopWidth: 1, borderTopColor: '#ececec', paddingTop: 10 },
  cycleTitle: { fontSize: 13, fontWeight: '700', color: '#404040', marginBottom: 2 },
  cycleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  cycleCheck: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  cycleLabel: { flex: 1, fontSize: 13.5, fontWeight: '600', color: '#171717' },
  cycleLabelOff: { color: '#a3a3a3', textDecorationLine: 'line-through' },
  cycleArrow: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
});
