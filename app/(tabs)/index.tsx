'use client';

import { useState } from 'react';
import { View, Text, ScrollView, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Card, StatCard, Button, WeightChart } from '@/components/ui';
import { formatDate, formatDose, formatPercentage, frequencyLabel } from '@/utils/format';
import { useActiveMedication, useNextInjection, useInjectionStats, useLatestWeight, useWeightStats, useActiveSideEffects } from '@/hooks';
import { themed, useTheme } from '@/theme';

export default function Dashboard() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  
  const { data: activeMed, isLoading: medLoading } = useActiveMedication();
  const { data: nextInjection, isLoading: injLoading } = useNextInjection(activeMed?.id);
  const { data: injStats } = useInjectionStats(activeMed?.id);
  const { data: latestWeight } = useLatestWeight();
  const { data: weightStats } = useWeightStats();
  const { data: activeSideEffects } = useActiveSideEffects(activeMed?.id);

  const onRefresh = () => { setRefreshing(true); setTimeout(() => setRefreshing(false), 1000); };

  if (medLoading || injLoading) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingText}>Carregando dashboard...</Text>
      </View>
    );
  }

  const timeUntilNext = nextInjection ? nextInjection.scheduledAt - Date.now() : null;
  const isOverdue = timeUntilNext !== null && timeUntilNext < 0;
  const hoursUntil = timeUntilNext !== null ? Math.floor(timeUntilNext / 3600000) : null;
  const daysUntil = hoursUntil !== null ? Math.floor(hoursUntil / 24) : null;
  const countdown =
    hoursUntil === null
      ? null
      : hoursUntil < 1
      ? 'em menos de 1 hora'
      : hoursUntil < 24
      ? `em ${hoursUntil} h`
      : `em ${daysUntil} d ${hoursUntil % 24} h`;

  return (
    <ScrollView
      style={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#16a34a']} />}
      contentContainerStyle={styles.content}
    >
      {/* Próxima Injeção - Card Principal */}
      {activeMed && (
        <Card style={styles.mainCard}>
          <View style={styles.mainCardHeader}>
            <View style={styles.medInfo}>
              <View style={[styles.medIcon, { backgroundColor: activeMed.color + '20' }]}>
                <Text style={styles.medIconText}>{activeMed.icon}</Text>
              </View>
              <View>
                <Text style={styles.medName}>
                  {activeMed.name}
                  {activeMed.brandName && activeMed.brandName !== activeMed.name ? ` (${activeMed.brandName})` : ''}
                </Text>
                <Text style={styles.medDose}>
                  {formatDose(activeMed.currentDose, activeMed.doseUnit)} •{' '}
                  {activeMed.intervalDays
                    ? `a cada ${activeMed.intervalDays} dias`
                    : frequencyLabel(activeMed.frequency)}
                  {activeMed.holdDose ? ' • dose mantida' : ''}
                </Text>
              </View>
            </View>
            <Button variant="primary" size="small" onPress={() => router.push('/injections')}>
              Ver histórico
            </Button>
          </View>

          {nextInjection && (
            <View style={styles.nextInjectionCard}>
              <View style={styles.nextInjStatus}>
                <View style={[styles.statusDot, { backgroundColor: isOverdue ? '#ef4444' : '#16a34a' }]} />
                <Text style={[styles.nextInjLabel, { color: isOverdue ? '#ef4444' : '#16a34a' }]}>
                  {isOverdue ? '⚠️ Injeção atrasada' : 'Próxima injeção'}
                </Text>
              </View>
              <Text style={styles.nextInjDate}>{formatDate(nextInjection.scheduledAt)}</Text>
              {!isOverdue && countdown && (
                <Text style={styles.nextInjCountdown}>{countdown}</Text>
              )}
              <View style={styles.nextInjActions}>
                <Button variant={isOverdue ? 'destructive' : 'primary'} onPress={() => router.push(`/injection/${nextInjection.id}`)} style={styles.actionBtn}>
                  {isOverdue ? 'Registrar agora' : 'Registrar injeção'}
                </Button>
                <Button variant="outline" size="small" onPress={() => router.push('/injection-sites')}>
                  <MaterialCommunityIcons name="rotate-3d-variant" size={16} color="#16a34a" />
                  <Text> Rotação</Text>
                </Button>
              </View>
            </View>
          )}

          {!nextInjection && (
            <View style={styles.noInjCard}>
              <Text style={styles.noInjText}>Nenhuma injeção agendada</Text>
              <Button variant="outline" onPress={() => router.push('/dose-planner')}>
                Planejar doses
              </Button>
            </View>
          )}
        </Card>
      )}

      {!activeMed && (
        <Card style={styles.emptyCard}>
          <View style={styles.emptyContent}>
            <Text style={styles.emptyIcon}>💉</Text>
            <Text style={styles.emptyTitle}>Nenhum medicamento configurado</Text>
            <Text style={styles.emptyDesc}>Adicione seu primeiro medicamento para começar</Text>
            <Button variant="primary" onPress={() => router.push('/settings')}>
              Configurar medicamento
            </Button>
          </View>
        </Card>
      )}

      {/* Stats Grid */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Resumo</Text>
        <View style={styles.grid}>
          <StatCard
            title="Injeções realizadas"
            value={injStats?.administered || 0}
            delta={injStats?.adherence}
            deltaLabel="% aderência"
            icon="✅"
            color="#16a34a"
          />
          <StatCard
            title="Peso atual"
            value={latestWeight ? formatDose(latestWeight.weight, 'kg') : '—'}
            delta={weightStats?.start != null ? weightStats.totalLost : undefined}
            deltaLabel={
              weightStats?.start != null
                ? `perdidos (${formatPercentage(weightStats.totalLostPercent)})`
                : 'sem dados'
            }
            icon="⚖️"
            color="#3b82f6"
          />
          <StatCard
            title="IMC atual"
            value={latestWeight?.bmi ? latestWeight.bmi.toFixed(1) : '—'}
            icon="📊"
            color="#f97316"
          />
          <StatCard
            title="Efeitos ativos"
            value={activeSideEffects?.length || 0}
            delta={activeSideEffects?.filter(s => s.severity === 'severe').length}
            deltaLabel="severos"
            icon="⚠️"
            color="#ef4444"
          />
        </View>
      </View>

      {/* Ações Rápidas */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Ações Rápidas</Text>
        <View style={styles.grid}>
          <Card onPress={() => router.push('/injections')} style={styles.actionCard}>
            <Text style={styles.actionIcon}>➕</Text>
            <Text style={styles.actionTitle}>Registrar Injeção</Text>
            <Text style={styles.actionDesc}>Marcar dose como realizada</Text>
          </Card>
          <Card onPress={() => router.push('/progress')} style={styles.actionCard}>
            <Text style={styles.actionIcon}>⚖️</Text>
            <Text style={styles.actionTitle}>Registrar Peso</Text>
            <Text style={styles.actionDesc}>Atualizar progresso</Text>
          </Card>
          <Card onPress={() => router.push('/side-effects')} style={styles.actionCard}>
            <Text style={styles.actionIcon}>📝</Text>
            <Text style={styles.actionTitle}>Novo Efeito</Text>
            <Text style={styles.actionDesc}>Registrar sintoma</Text>
          </Card>
          <Card onPress={() => router.push('/injection-sites')} style={styles.actionCard}>
            <Text style={styles.actionIcon}>🔄</Text>
            <Text style={styles.actionTitle}>Rotação de Locais</Text>
            <Text style={styles.actionDesc}>Ver próximo local</Text>
          </Card>
        </View>
      </View>

      {/* Efeitos Colaterais Ativos */}
      {activeSideEffects && activeSideEffects.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Efeitos Colaterais Ativos</Text>
          <View style={styles.list}>
            {activeSideEffects.slice(0, 3).map(se => (
              <Card key={se.id} style={styles.seCard}>
                <View style={styles.seHeader}>
                  <Text style={styles.seName}>{se.name}</Text>
                  <Text style={[styles.seSeverity, { backgroundColor: se.severity === 'severe' ? '#fef2f2' : se.severity === 'moderate' ? '#fff7ed' : '#dcfce7', color: se.severity === 'severe' ? '#ef4444' : se.severity === 'moderate' ? '#f97316' : '#16a34a' }]}>
                    {se.severity === 'severe' ? 'Severo' : se.severity === 'moderate' ? 'Moderado' : 'Leve'}
                  </Text>
                </View>
                <Text style={styles.seDate}>Iniciado em {formatDate(se.startedAt, true)}</Text>
              </Card>
            ))}
            {activeSideEffects.length > 3 && (
              <Button variant="ghost" size="small" onPress={() => router.push('/side-effects')}>
                Ver todos ({activeSideEffects.length})
              </Button>
            )}
          </View>
        </View>
      )}

      {/* Progresso Recente */}
      {weightStats && weightStats.trend.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Tendência de Peso (30 dias)</Text>
          <Card style={styles.chartCard}>
            <WeightChart
              points={weightStats.trend.map((p) => ({ date: p.date, weight: p.weight }))}
              height={120}
            />
            <Text style={styles.chartDesc}>
              Inicial: {formatDose(weightStats.start, 'kg')} • Atual: {formatDose(weightStats.current, 'kg')} •{' '}
              {weightStats.totalLost > 0
                ? `Perda: ${formatDose(weightStats.totalLost, 'kg')} (${formatPercentage(weightStats.totalLostPercent)})`
                : 'Sem perda registrada'}
            </Text>
          </Card>
        </View>
      )}

      {/* Footer */}
      <View style={styles.footer}>
        <Text style={styles.footerText}>Shotsy • Acompanhamento GLP-1</Text>
        <Text style={styles.footerText}>Dados salvos localmente no seu dispositivo</Text>
      </View>
    </ScrollView>
  );
}

const styles = themed({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fafafa' },
  loadingText: { color: '#71717a' },
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  mainCard: { padding: 0, overflow: 'hidden' },
  mainCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e4e7' },
  medInfo: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  medIcon: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  medIconText: { fontSize: 24 },
  medName: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  medDose: { fontSize: 14, color: '#71717a', marginTop: 2 },
  nextInjectionCard: { padding: 20, backgroundColor: '#f0fdf4' },
  nextInjStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  nextInjLabel: { fontSize: 14, fontWeight: '600' },
  nextInjDate: { fontSize: 20, fontWeight: '700', color: '#18181b', marginBottom: 4 },
  nextInjCountdown: { fontSize: 14, color: '#16a34a', fontWeight: '600', marginBottom: 16 },
  nextInjActions: { flexDirection: 'row', gap: 12 },
  actionBtn: { flex: 1 },
  noInjCard: { padding: 20, alignItems: 'center', backgroundColor: '#fafafa' },
  noInjText: { fontSize: 16, color: '#71717a', marginBottom: 16 },
  emptyCard: { padding: 40, alignItems: 'center' },
  emptyContent: { alignItems: 'center', gap: 12 },
  emptyIcon: { fontSize: 48 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b' },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center' },
  section: { gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  actionCard: { flex: 1, minWidth: 150, alignItems: 'center', padding: 20, gap: 8 },
  actionIcon: { fontSize: 28 },
  actionTitle: { fontSize: 14, fontWeight: '600', color: '#18181b', textAlign: 'center' },
  actionDesc: { fontSize: 12, color: '#71717a', textAlign: 'center' },
  list: { gap: 8 },
  seCard: { padding: 16 },
  seHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  seName: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  seSeverity: { fontSize: 11, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  seDate: { fontSize: 12, color: '#71717a' },
  chartCard: { padding: 20, alignItems: 'center' },
  chartPlaceholder: { fontSize: 16, color: '#a1a1aa', marginBottom: 8 },
  chartDesc: { fontSize: 13, color: '#71717a', textAlign: 'center' },
  footer: { paddingTop: 20, borderTopWidth: 1, borderTopColor: '#e4e4e7', alignItems: 'center', gap: 4 },
  footerText: { fontSize: 12, color: '#a1a1aa' },
});