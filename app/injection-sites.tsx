'use client';

import { useState, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Alert, Modal } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Card, Button, Badge, ScreenHeader } from '@/components/ui';
import { formatDate } from '@/utils/format';
import { useActiveMedication, useInjections } from '@/hooks';
import { themed, useTheme } from '@/theme';

const INJECTION_SITES = [
  { id: 'abdomen_left', label: 'Abdômen Esquerdo', icon: '📍', position: { x: 30, y: 35 }, area: 'abdomen' },
  { id: 'abdomen_right', label: 'Abdômen Direito', icon: '📍', position: { x: 70, y: 35 }, area: 'abdomen' },
  { id: 'thigh_left', label: 'Coxa Esquerda', icon: '📍', position: { x: 25, y: 70 }, area: 'thigh' },
  { id: 'thigh_right', label: 'Coxa Direita', icon: '📍', position: { x: 75, y: 70 }, area: 'thigh' },
  { id: 'arm_left', label: 'Braço Esquerdo', icon: '📍', position: { x: 15, y: 20 }, area: 'arm' },
  { id: 'arm_right', label: 'Braço Direito', icon: '📍', position: { x: 85, y: 20 }, area: 'arm' },
];

const AREA_COLORS: Record<string, string> = {
  abdomen: '#16a34a',
  thigh: '#3b82f6',
  arm: '#f97316',
};

export default function InjectionSitesScreen() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const [selectedSite, setSelectedSite] = useState<typeof INJECTION_SITES[0] | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  // Calculate site usage stats
  const administeredInjections = injections.filter(i => i.status === 'administered' && i.site);
  const siteStats = INJECTION_SITES.map(site => {
    const siteInjections = administeredInjections.filter(i => i.site === site.id);
    const lastInjection = siteInjections.length > 0 
      ? siteInjections.sort((a, b) => (b.administeredAt ?? 0) - (a.administeredAt ?? 0))[0]
      : null;
    return {
      ...site,
      count: siteInjections.length,
      lastUsed: lastInjection?.administeredAt,
      lastDose: lastInjection?.dose,
    };
  });

  // Find least used site (recommended)
  const recommendedSite = siteStats.reduce((min, site) => 
    site.count < min.count ? site : min
  , siteStats[0]);

  // Find last used site
  const lastUsedSite = administeredInjections.length > 0
    ? siteStats.find(s => s.id === administeredInjections[0].site)
    : null;

  if (!activeMed) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>🔄</Text>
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
      {/* Header */}
      <ScreenHeader
        title="Rotação de Locais"
        subtitle={`${activeMed.name} • Visualize e planeje seus locais`}
      />

      {/* Recomendação */}
      <Card style={styles.recommendCard}>
        <View style={styles.recommendHeader}>
          <View style={styles.recommendIcon}>
            <Text style={styles.recommendIconText}>✅</Text>
          </View>
          <View style={styles.recommendInfo}>
            <Text style={styles.recommendTitle}>Local Recomendado</Text>
            <Text style={styles.recommendSite}>{recommendedSite.label}</Text>
            <Text style={styles.recommendReason}>
              {recommendedSite.count === 0 ? 'Nunca usado' : `Usado ${recommendedSite.count}x • Último: ${recommendedSite.lastUsed ? formatDate(recommendedSite.lastUsed, true) : 'há muito tempo'}`}
            </Text>
          </View>
        </View>
        <View style={styles.recommendStats}>
          <View style={styles.recommendStat}>
            <Text style={styles.recommendStatValue}>{recommendedSite.count}</Text>
            <Text style={styles.recommendStatLabel}>Aplicações</Text>
          </View>
          <View style={styles.recommendStat}>
            <Text style={styles.recommendStatValue}>
              {recommendedSite.lastUsed ? formatDate(recommendedSite.lastUsed, true) : 'Nunca'}
            </Text>
            <Text style={styles.recommendStatLabel}>Último uso</Text>
          </View>
        </View>
      </Card>

      {/* Mapa Corporal */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Mapa Corporal</Text>
        <Card style={styles.bodyMapCard}>
          <View style={styles.bodyMap}>
            {/* SVG-style body map using positioned views */}
            <View style={styles.bodyOutline}>
              {/* Head */}
              <View style={styles.head} />
              {/* Arms */}
              <View style={styles.armLeft} />
              <View style={styles.armRight} />
              {/* Torso */}
              <View style={styles.torso}>
                {/* Abdomen sites */}
                {INJECTION_SITES.filter(s => s.area === 'abdomen').map(site => (
                  <TouchableOpacity
                    key={site.id}
                    style={[
                      styles.sitePin,
                      { left: `${site.position.x}%`, top: `${site.position.y}%` },
                      selectedSite?.id === site.id && styles.sitePinSelected,
                      site.id === recommendedSite.id && styles.sitePinRecommended,
                      lastUsedSite?.id === site.id && styles.sitePinLastUsed,
                    ]}
                    onPress={() => { setSelectedSite(site); setShowHistory(true); }}
                  >
                    <View style={styles.sitePinDot} />
                    <Text style={styles.sitePinLabel}>{site.icon}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {/* Legs */}
              <View style={styles.legLeft} />
              <View style={styles.legRight}>
                {INJECTION_SITES.filter(s => s.area === 'thigh').map(site => (
                  <TouchableOpacity
                    key={site.id}
                    style={[
                      styles.sitePin,
                      { left: `${site.position.x - 25}%`, top: `${site.position.y - 70}%` },
                      selectedSite?.id === site.id && styles.sitePinSelected,
                      site.id === recommendedSite.id && styles.sitePinRecommended,
                      lastUsedSite?.id === site.id && styles.sitePinLastUsed,
                    ]}
                    onPress={() => { setSelectedSite(site); setShowHistory(true); }}
                  >
                    <View style={styles.sitePinDot} />
                    <Text style={styles.sitePinLabel}>{site.icon}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {/* Arm sites on arms */}
              <View style={styles.armLeft}>
                {INJECTION_SITES.filter(s => s.area === 'arm' && s.id.includes('left')).map(site => (
                  <TouchableOpacity
                    key={site.id}
                    style={[
                      styles.sitePin,
                      { left: `${site.position.x}%`, top: `${site.position.y}%` },
                      selectedSite?.id === site.id && styles.sitePinSelected,
                      site.id === recommendedSite.id && styles.sitePinRecommended,
                      lastUsedSite?.id === site.id && styles.sitePinLastUsed,
                    ]}
                    onPress={() => { setSelectedSite(site); setShowHistory(true); }}
                  >
                    <View style={styles.sitePinDot} />
                    <Text style={styles.sitePinLabel}>{site.icon}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.armRight}>
                {INJECTION_SITES.filter(s => s.area === 'arm' && s.id.includes('right')).map(site => (
                  <TouchableOpacity
                    key={site.id}
                    style={[
                      styles.sitePin,
                      { left: `${site.position.x - 85}%`, top: `${site.position.y}%` },
                      selectedSite?.id === site.id && styles.sitePinSelected,
                      site.id === recommendedSite.id && styles.sitePinRecommended,
                      lastUsedSite?.id === site.id && styles.sitePinLastUsed,
                    ]}
                    onPress={() => { setSelectedSite(site); setShowHistory(true); }}
                  >
                    <View style={styles.sitePinDot} />
                    <Text style={styles.sitePinLabel}>{site.icon}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>

          {/* Legenda */}
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendColor, { backgroundColor: AREA_COLORS.abdomen }]} />
              <Text style={styles.legendText}>Abdômen</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendColor, { backgroundColor: AREA_COLORS.thigh }]} />
              <Text style={styles.legendText}>Coxas</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendColor, { backgroundColor: AREA_COLORS.arm }]} />
              <Text style={styles.legendText}>Braços</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.legendPin} />
              <Text style={styles.legendText}>Locais</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.legendPinRecommended} />
              <Text style={styles.legendText}>Recomendado</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.legendPinLastUsed} />
              <Text style={styles.legendText}>Último usado</Text>
            </View>
          </View>
        </Card>
      </View>

      {/* Estatísticas por Local */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Estatísticas por Local</Text>
        <View style={styles.grid}>
          {siteStats.map(site => (
            <Card key={site.id} style={[styles.siteStatCard, selectedSite?.id === site.id && styles.siteStatCardSelected]} onPress={() => { setSelectedSite(site); setShowHistory(true); }}>
              <View style={styles.siteStatHeader}>
                <View style={[styles.siteStatIcon, { backgroundColor: AREA_COLORS[site.area] + '20' }]}>
                  <Text style={styles.siteStatIconText}>{site.icon}</Text>
                </View>
                <View>
                  <Text style={styles.siteStatName}>{site.label}</Text>
                  <Text style={styles.siteStatArea}>{site.area === 'abdomen' ? 'Abdômen' : site.area === 'thigh' ? 'Coxa' : 'Braço'}</Text>
                </View>
              </View>
              <View style={styles.siteStatStats}>
                <View style={styles.siteStatItem}>
                  <Text style={styles.siteStatValue}>{site.count}</Text>
                  <Text style={styles.siteStatLabel}>Total</Text>
                </View>
                <View style={styles.siteStatItem}>
                  <Text style={styles.siteStatValue}>{site.lastUsed ? formatDate(site.lastUsed, true) : 'Nunca'}</Text>
                  <Text style={styles.siteStatLabel}>Último</Text>
                </View>
              </View>
              {site.id === recommendedSite.id && (
                <Badge variant="success" size="small" style={styles.recommendedBadge}>Recomendado</Badge>
              )}
              {site.id === lastUsedSite?.id && (
                <Badge variant="info" size="small" style={styles.recommendedBadge}>Último usado</Badge>
              )}
            </Card>
          ))}
        </View>
      </View>

      {/* Histórico do Local Selecionado */}
      {selectedSite && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Histórico: {selectedSite.label}</Text>
            <Button variant="ghost" size="small" onPress={() => { setSelectedSite(null); setShowHistory(false); }}>
              Fechar
            </Button>
          </View>
          <Card style={styles.historyCard}>
            {injections
              .filter(i => i.site === selectedSite.id && i.status === 'administered')
              .sort((a, b) => (b.administeredAt ?? 0) - (a.administeredAt ?? 0))
              .map(inj => (
                <View key={inj.id} style={styles.historyItem}>
                  <View style={styles.historyItemDate}>
                    <Text style={styles.historyItemDay}>{new Date(inj.administeredAt!).getDate()}</Text>
                    <Text style={styles.historyItemMonth}>{new Date(inj.administeredAt!).toLocaleDateString('pt-BR', { month: 'short' })}</Text>
                  </View>
                  <View style={styles.historyItemInfo}>
                    <Text style={styles.historyItemTime}>{new Date(inj.administeredAt!).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Text>
                    <Text style={styles.historyItemDose}>{inj.dose} {inj.doseUnit}</Text>
                  </View>
                  {inj.notes && <Text style={styles.historyItemNotes}>{inj.notes}</Text>}
                </View>
              ))}
            {injections.filter(i => i.site === selectedSite.id && i.status === 'administered').length === 0 && (
              <Text style={styles.noHistory}>Nenhuma injeção neste local ainda</Text>
            )}
          </Card>
        </View>
      )}

      {/* Rotação Sugerida */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Próxima Rotação Sugerida</Text>
        <Card style={styles.rotationCard}>
          <View style={styles.rotationSteps}>
            {INJECTION_SITES.filter(s => s.area === recommendedSite.area).map((site, idx) => (
              <View key={site.id} style={styles.rotationStep}>
                <View style={[
                  styles.rotationStepCircle,
                  site.id === recommendedSite.id && styles.rotationStepCircleCurrent,
                ]}>
                  <Text style={styles.rotationStepNumber}>{idx + 1}</Text>
                </View>
                <Text style={styles.rotationStepLabel}>{site.label}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.rotationNote}>
            Alterne entre os locais da mesma área para evitar lipodistrofia. 
            A rotação ideal é a cada aplicação.
          </Text>
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#fafafa' },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center', marginBottom: 24 },
  header: { gap: 4 },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 14, color: '#71717a' },
  section: { gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  recommendCard: { padding: 16, backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', borderWidth: 1 },
  recommendHeader: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 16 },
  recommendIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#16a34a20', justifyContent: 'center', alignItems: 'center' },
  recommendIconText: { fontSize: 24 },
  recommendInfo: { flex: 1 },
  recommendTitle: { fontSize: 14, color: '#71717a', marginBottom: 2 },
  recommendSite: { fontSize: 20, fontWeight: '700', color: '#16a34a' },
  recommendReason: { fontSize: 13, color: '#166534', marginTop: 2 },
  recommendStats: { flexDirection: 'row', gap: 24 },
  recommendStat: { flex: 1, alignItems: 'center', paddingVertical: 12, backgroundColor: '#fff', borderRadius: 8 },
  recommendStatValue: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  recommendStatLabel: { fontSize: 11, color: '#71717a', marginTop: 2 },
  bodyMapCard: { padding: 0, overflow: 'hidden' },
  bodyMap: { height: 400, position: 'relative' },
  bodyOutline: { flex: 1, position: 'relative' },
  head: { position: 'absolute', top: '5%', left: '50%', marginLeft: -20, width: 40, height: 30, borderRadius: 20, backgroundColor: '#f4f4f5', borderWidth: 2, borderColor: '#e4e4e7' },
  armLeft: { position: 'absolute', top: '15%', left: '2%', width: 12, height: 60, borderRadius: 6, backgroundColor: '#f4f4f5', borderWidth: 2, borderColor: '#e4e4e7' },
  armRight: { position: 'absolute', top: '15%', right: '2%', width: 12, height: 60, borderRadius: 6, backgroundColor: '#f4f4f5', borderWidth: 2, borderColor: '#e4e4e7' },
  torso: { position: 'absolute', top: '15%', left: '20%', width: '60%', height: '55%', borderRadius: 20, backgroundColor: '#f4f4f5', borderWidth: 2, borderColor: '#e4e4e7' },
  legLeft: { position: 'absolute', bottom: '2%', left: '35%', width: 12, height: 50, borderRadius: 6, backgroundColor: '#f4f4f5', borderWidth: 2, borderColor: '#e4e4e7' },
  legRight: { position: 'absolute', bottom: '2%', right: '35%', width: 12, height: 50, borderRadius: 6, backgroundColor: '#f4f4f5', borderWidth: 2, borderColor: '#e4e4e7' },
  sitePin: { position: 'absolute', transform: [{ translateX: -12 }, { translateY: -12 }], zIndex: 10 },
  sitePinSelected: { zIndex: 20, transform: [{ translateX: -12 }, { translateY: -12 }, { scale: 1.3 }] },
  sitePinRecommended: { zIndex: 15, transform: [{ translateX: -12 }, { translateY: -12 }] },
  sitePinLastUsed: { zIndex: 15 },
  sitePinDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', borderWidth: 2, borderColor: '#16a34a', justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4, elevation: 4 },
  sitePinLabel: { fontSize: 10 },
  sitePinRecommended_dot: { borderColor: '#f97316', backgroundColor: '#fff7ed' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, padding: 16, borderTopWidth: 1, borderTopColor: '#e4e4e7' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendColor: { width: 16, height: 16, borderRadius: 4 },
  legendPin: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff', borderWidth: 2, borderColor: '#16a34a' },
  legendPinRecommended: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff7ed', borderWidth: 2, borderColor: '#f97316' },
  legendPinLastUsed: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#dbeafe', borderWidth: 2, borderColor: '#3b82f6' },
  legendText: { fontSize: 12, color: '#52525b' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  siteStatCard: { flex: 1, minWidth: 150, padding: 16, borderWidth: 1 },
  siteStatCardSelected: { borderColor: '#16a34a', borderWidth: 2, backgroundColor: '#f0fdf4' },
  siteStatHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  siteStatIcon: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  siteStatIconText: { fontSize: 18 },
  siteStatName: { fontSize: 15, fontWeight: '600', color: '#18181b' },
  siteStatArea: { fontSize: 11, color: '#71717a' },
  siteStatStats: { flexDirection: 'row', gap: 16 },
  siteStatItem: { flex: 1 },
  siteStatValue: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  siteStatLabel: { fontSize: 11, color: '#71717a', marginTop: 2 },
  recommendedBadge: { marginTop: 12, alignSelf: 'flex-start' },
  historyCard: { padding: 16, maxHeight: 300 },
  historyItem: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f4f4f5' },
  historyItemDate: { alignItems: 'center', minWidth: 50 },
  historyItemDay: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  historyItemMonth: { fontSize: 10, color: '#71717a', textTransform: 'uppercase' },
  historyItemInfo: { flex: 1 },
  historyItemTime: { fontSize: 13, color: '#71717a' },
  historyItemDose: { fontSize: 16, fontWeight: '600', color: '#18181b', marginTop: 2 },
  historyItemNotes: { fontSize: 12, color: '#71717a', marginTop: 4, fontStyle: 'italic' },
  noHistory: { textAlign: 'center', color: '#a1a1aa', padding: 20 },
  rotationCard: { padding: 16 },
  rotationSteps: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', marginBottom: 16 },
  rotationStep: { alignItems: 'center', gap: 8 },
  rotationStepCircle: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#f4f4f5', borderWidth: 2, borderColor: '#e4e4e7', justifyContent: 'center', alignItems: 'center' },
  rotationStepCircleCurrent: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  rotationStepNumber: { fontSize: 18, fontWeight: '700', color: '#71717a' },
  rotationStepLabel: { fontSize: 11, color: '#52525b', textAlign: 'center', maxWidth: 80 },
  rotationNote: { fontSize: 13, color: '#71717a', textAlign: 'center', lineHeight: 20 },
});