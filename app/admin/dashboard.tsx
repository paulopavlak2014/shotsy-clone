import { useEffect, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, StatCard, ChartCard, ScreenHeader, AppAlert } from '@/components/ui';
import { formatNumber, formatDate } from '@/utils/format';
import { themed, useTheme } from '@/theme';

interface Stats {
  users: { total: number; new_this_week: number };
  engagement: { dau: number; mau: number; retention_d1: number; retention_d7: number };
  injections: { total: number; avg_per_user: number; adherence: number };
  revenue: { mrr: number; arr: number; churn: number };
  system: { uptime: number; memory: any; db_size: number };
}

export default function AdminDashboard() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchStats = async () => {
    try {
      const res = await fetch('/admin/api/stats', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      } else if (res.status === 401) {
        router.replace('/admin');
      }
    } catch (e) {
      AppAlert.alert('Erro', 'Não foi possível carregar estatísticas');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchStats(); }, []);

  const onRefresh = () => { setRefreshing(true); fetchStats(); };

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#16a34a" />
        <Text style={styles.loadingText}>Carregando dashboard...</Text>
      </View>
    );
  }

  if (!stats) return null;

  return (
    <ScrollView
      style={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#16a34a']} />}
      contentContainerStyle={styles.content}
    >
      <ScreenHeader
        title={<>Dashboard</>}
        subtitle={<>Visão geral do sistema</>}
      />

      <View style={styles.grid}>
        <StatCard
          title="Usuários Totais"
          value={formatNumber(stats.users.total)}
          delta={stats.users.new_this_week}
          deltaLabel="novos esta semana"
          icon="👥"
          color="#16a34a"
        />
        <StatCard
          title="Usuários Ativos (24h)"
          value={formatNumber(stats.engagement.dau)}
          delta={stats.engagement.mau}
          deltaLabel="ativos 30d"
          icon="📈"
          color="#3b82f6"
        />
        <StatCard
          title="Injeções Registradas"
          value={formatNumber(stats.injections.total)}
          delta={Math.round(stats.injections.adherence * 100)}
          deltaLabel="% aderência"
          icon="💉"
          color="#f97316"
        />
        <StatCard
          title="MRR"
          value={`$${formatNumber(stats.revenue.mrr)}`}
          delta={-stats.revenue.churn}
          deltaLabel="% churn"
          icon="💰"
          color="#8b5cf6"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Engajamento</Text>
        <View style={styles.grid}>
          <ChartCard
            title="Retenção D1"
            value={`${(stats.engagement.retention_d1 * 100).toFixed(1)}%`}
            subtitle="Usuários que retornam no dia seguinte"
            trend="up"
          />
          <ChartCard
            title="Retenção D7"
            value={`${(stats.engagement.retention_d7 * 100).toFixed(1)}%`}
            subtitle="Usuários ativos após 7 dias"
            trend="up"
          />
          <ChartCard
            title="Injeções/Usuário"
            value={stats.injections.avg_per_user.toFixed(1)}
            subtitle="Média por usuário ativo"
            trend="neutral"
          />
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Sistema</Text>
        <View style={styles.grid}>
          <Card>
            <Text style={styles.sysLabel}>Uptime</Text>
            <Text style={styles.sysValue}>{formatUptime(stats.system.uptime)}</Text>
          </Card>
          <Card>
            <Text style={styles.sysLabel}>Memória</Text>
            <Text style={styles.sysValue}>{(stats.system.memory.heapUsed / 1024 / 1024).toFixed(1)} MB</Text>
          </Card>
          <Card>
            <Text style={styles.sysLabel}>Banco de Dados</Text>
            <Text style={styles.sysValue}>{(stats.system.db_size / 1024 / 1024).toFixed(2)} MB</Text>
          </Card>
        </View>
      </View>

      <View style={styles.actions}>
        <Text style={styles.sectionTitle}>Ações Rápidas</Text>
        <View style={styles.grid}>
          <Card onPress={() => router.push('/admin/users')} style={styles.actionCard}>
            <Text style={styles.actionIcon}>👥</Text>
            <Text style={styles.actionTitle}>Gerenciar Usuários</Text>
            <Text style={styles.actionDesc}>Ver, editar, exportar</Text>
          </Card>
          <Card onPress={() => router.push('/admin/analytics')} style={styles.actionCard}>
            <Text style={styles.actionIcon}>📊</Text>
            <Text style={styles.actionTitle}>Analytics Detalhados</Text>
            <Text style={styles.actionDesc}>Funis, coortes, eventos</Text>
          </Card>
          <Card onPress={() => router.push('/admin/exports')} style={styles.actionCard}>
            <Text style={styles.actionIcon}>📥</Text>
            <Text style={styles.actionTitle}>Exportar Dados</Text>
            <Text style={styles.actionDesc}>CSV, JSON, relatórios</Text>
          </Card>
          <Card onPress={() => router.push('/admin/settings')} style={styles.actionCard}>
            <Text style={styles.actionIcon}>⚙️</Text>
            <Text style={styles.actionTitle}>Configurações</Text>
            <Text style={styles.actionDesc}>Sistema, API, segurança</Text>
          </Card>
        </View>
      </View>
    </ScrollView>
  );
}

function formatUptime(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${d}d ${h}h ${m}m`;
}

const styles = themed({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fafafa' },
  loadingText: { marginTop: 16, color: '#71717a' },
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40 },
  header: { marginBottom: 24 },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 16, color: '#71717a', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 24 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 18, fontWeight: '600', color: '#18181b', marginBottom: 12 },
  sysLabel: { fontSize: 12, color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  sysValue: { fontSize: 18, fontWeight: '600', color: '#18181b', marginTop: 4 },
  actions: { marginTop: 8 },
  actionCard: { flex: 1, minWidth: 160, alignItems: 'center', padding: 20 },
  actionIcon: { fontSize: 28, marginBottom: 8 },
  actionTitle: { fontSize: 14, fontWeight: '600', color: '#18181b', textAlign: 'center' },
  actionDesc: { fontSize: 12, color: '#71717a', textAlign: 'center', marginTop: 4 },
});