import { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { Button, Card, ChartCard, ScreenHeader } from '@/components/ui';
import { formatNumber } from '@/utils/format';
import { themed, useTheme } from '@/theme';

interface AnalyticsData {
  overview: { date: string; users: number; injections: number; side_effects: number }[];
  retention: { day: number; rate: number }[];
  funnel: { step: string; count: number; conversion: number }[];
  medications: { name: string; count: number; percentage: number }[];
  sideEffects: { name: string; count: number; severity: 'low' | 'medium' | 'high' }[];
}

export default function AdminAnalytics() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<'7d' | '30d' | '90d'>('30d');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        // Mock data for now
        setData({
          overview: Array.from({ length: 30 }, (_, i) => ({
            date: new Date(Date.now() - (29 - i) * 86400000).toISOString().split('T')[0],
            users: Math.floor(Math.random() * 50) + 100,
            injections: Math.floor(Math.random() * 200) + 50,
            side_effects: Math.floor(Math.random() * 20),
          })),
          retention: [
            { day: 1, rate: 0.72 }, { day: 3, rate: 0.58 }, { day: 7, rate: 0.45 },
            { day: 14, rate: 0.38 }, { day: 30, rate: 0.28 },
          ],
          funnel: [
            { step: 'Visitantes', count: 10000, conversion: 100 },
            { step: 'Cadastros', count: 3200, conversion: 32 },
            { step: 'Primeira Injeção', count: 2100, conversion: 21 },
            { step: 'Semana 1', count: 1450, conversion: 14.5 },
            { step: 'Mês 1', count: 890, conversion: 8.9 },
          ],
          medications: [
            { name: 'Ozempic', count: 1250, percentage: 38 },
            { name: 'Wegovy', count: 890, percentage: 27 },
            { name: 'Mounjaro', count: 650, percentage: 20 },
            { name: 'Zepbound', count: 320, percentage: 10 },
            { name: 'Outros', count: 180, percentage: 5 },
          ],
          sideEffects: [
            { name: 'Náusea', count: 450, severity: 'high' },
            { name: 'Dor de cabeça', count: 320, severity: 'medium' },
            { name: 'Fadiga', count: 280, severity: 'medium' },
            { name: 'Diarreia', count: 190, severity: 'high' },
            { name: 'Constipação', count: 150, severity: 'low' },
            { name: 'Tontura', count: 90, severity: 'low' },
          ],
        });
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [period]);

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#16a34a" />
        <Text style={styles.loadingText}>Carregando analytics...</Text>
      </View>
    );
  }

  if (!data) return null;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={<>Analytics</>}
        subtitle={<>Métricas detalhadas de uso</>}
      />

      <View style={styles.periodPicker}>
        <Text style={styles.periodLabel}>Período:</Text>
        <View style={styles.segmented}>
          {(['7d', '30d', '90d'] as const).map(p => (
            <Button
              key={p}
              variant={period === p ? 'primary' : 'outline'}
              size="small"
              onPress={() => setPeriod(p)}
            >
              {p}
            </Button>
          ))}
        </View>
      </View>

      <View style={styles.grid}>
        <ChartCard
          title="Usuários Ativos Diários"
          value={formatNumber(data.overview[data.overview.length - 1]?.users || 0)}
          subtitle={`Média de 30d: ${formatNumber(Math.round(data.overview.reduce((a, b) => a + b.users, 0) / 30))}`}
          trend="up"
        />
        <ChartCard
          title="Injeções Registradas"
          value={formatNumber(data.overview[data.overview.length - 1]?.injections || 0)}
          subtitle={`Média de 30d: ${formatNumber(Math.round(data.overview.reduce((a, b) => a + b.injections, 0) / 30))}`}
          trend="up"
        />
        <ChartCard
          title="Efeitos Colaterais"
          value={formatNumber(data.overview[data.overview.length - 1]?.side_effects || 0)}
          subtitle={`Média de 30d: ${formatNumber(Math.round(data.overview.reduce((a, b) => a + b.side_effects, 0) / 30))}`}
          trend="neutral"
        />
        <ChartCard
          title="Taxa Retenção D30"
          value={`${(data.retention.find(r => r.day === 30)?.rate || 0) * 100}%`}
          subtitle="Usuários ativos após 30 dias"
          trend="up"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Funil de Conversão</Text>
        <View style={styles.funnel}>
          {data.funnel.map((step, i) => (
            <View key={step.step} style={styles.funnelStep}>
              <View style={[styles.funnelBar, { width: `${step.conversion * 3}%` }]} />
              <View style={styles.funnelInfo}>
                <Text style={styles.funnelStepName}>{step.step}</Text>
                <Text style={styles.funnelCount}>{formatNumber(step.count)} ({step.conversion.toFixed(1)}%)</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.grid}>
        <Card style={styles.chartCard}>
          <Text style={styles.chartTitle}>Medicamentos Mais Usados</Text>
          {data.medications.map((med, i) => (
            <View key={med.name} style={styles.medRow}>
              <View style={styles.medColor} />
              <Text style={styles.medName}>{med.name}</Text>
              <Text style={styles.medCount}>{formatNumber(med.count)}</Text>
              <Text style={styles.medPct}>{med.percentage}%</Text>
              <View style={[styles.medBar, { width: `${med.percentage}%` }]} />
            </View>
          ))}
        </Card>

        <Card style={styles.chartCard}>
          <Text style={styles.chartTitle}>Efeitos Colaterais Mais Reportados</Text>
          {data.sideEffects.map((se, i) => (
            <View key={se.name} style={styles.medRow}>
              <View style={[styles.severityDot, { backgroundColor: se.severity === 'high' ? '#ef4444' : se.severity === 'medium' ? '#f97316' : '#22c55e' }]} />
              <Text style={styles.medName}>{se.name}</Text>
              <Text style={styles.medCount}>{formatNumber(se.count)}</Text>
              <Text style={[styles.medPct, { color: se.severity === 'high' ? '#ef4444' : se.severity === 'medium' ? '#f97316' : '#22c55e' }]}>
                {se.severity}
              </Text>
            </View>
          ))}
        </Card>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Retenção por Dia</Text>
        <View style={styles.retentionChart}>
          {data.retention.map(r => (
            <View key={r.day} style={styles.retentionBar}>
              <View style={[styles.retentionFill, { height: `${r.rate * 100}%` }]} />
              <Text style={styles.retentionLabel}>D{r.day}</Text>
              <Text style={styles.retentionValue}>{(r.rate * 100).toFixed(0)}%</Text>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = themed({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fafafa' },
  loadingText: { marginTop: 16, color: '#71717a' },
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40 },
  header: { marginBottom: 24 },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 16, color: '#71717a', marginTop: 4 },
  periodPicker: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  periodLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
  segmented: { flexDirection: 'row', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 24 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 18, fontWeight: '600', color: '#18181b', marginBottom: 12 },
  funnel: { gap: 8 },
  funnelStep: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  funnelBar: { height: 24, backgroundColor: '#16a34a', borderRadius: 4 },
  funnelInfo: { flex: 1, minWidth: 120 },
  funnelStepName: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  funnelCount: { fontSize: 12, color: '#71717a' },
  chartCard: { flex: 1, minWidth: 300 },
  chartTitle: { fontSize: 16, fontWeight: '600', color: '#18181b', marginBottom: 16 },
  medRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  medColor: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#16a34a' },
  severityDot: { width: 12, height: 12, borderRadius: 6 },
  medName: { fontSize: 14, fontWeight: '500', color: '#18181b', width: 100 },
  medCount: { fontSize: 14, color: '#3f3f46', width: 60, textAlign: 'right' },
  medPct: { fontSize: 12, fontWeight: '600', color: '#16a34a', width: 50 },
  medBar: { flex: 1, height: 6, backgroundColor: '#e4e4e7', borderRadius: 3, overflow: 'hidden' },
  retentionChart: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, height: 150, paddingTop: 20 },
  retentionBar: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  retentionFill: { width: '100%', backgroundColor: '#16a34a', borderRadius: 4 },
  retentionLabel: { fontSize: 12, color: '#71717a', marginTop: 8 },
  retentionValue: { fontSize: 11, fontWeight: '600', color: '#16a34a', marginTop: 2 },
});