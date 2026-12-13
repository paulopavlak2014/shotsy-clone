import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { Card, Button, Switch, ScreenHeader, AppAlert } from '@/components/ui';
import { formatDate } from '@/utils/format';
import { themed, useTheme } from '@/theme';

interface ExportJob {
  id: string;
  type: 'users' | 'injections' | 'side_effects' | 'full';
  format: 'csv' | 'json';
  status: 'pending' | 'processing' | 'completed' | 'failed';
  created_at: number;
  completed_at?: number;
  file_size?: number;
  download_url?: string;
  error?: string;
}

const MOCK_EXPORTS: ExportJob[] = [
  { id: '1', type: 'full', format: 'json', status: 'completed', created_at: Date.now() - 86400000, completed_at: Date.now() - 86350000, file_size: 2450000, download_url: '/api/exports/1/download' },
  { id: '2', type: 'users', format: 'csv', status: 'completed', created_at: Date.now() - 172800000, completed_at: Date.now() - 172750000, file_size: 125000, download_url: '/api/exports/2/download' },
  { id: '3', type: 'injections', format: 'csv', status: 'failed', created_at: Date.now() - 259200000, error: 'Timeout na query' },
];

export default function AdminExports() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const [exports, setExports] = useState<ExportJob[]>(MOCK_EXPORTS);
  const [creating, setCreating] = useState(false);
  const [newExport, setNewExport] = useState<{ type: ExportJob['type']; format: ExportJob['format'] }>({ type: 'full', format: 'json' });

  const handleCreateExport = async () => {
    setCreating(true);
    try {
      // Simulate API call
      await new Promise(r => setTimeout(r, 1500));
      const job: ExportJob = {
        id: String(Date.now()),
        type: newExport.type,
        format: newExport.format,
        status: 'completed',
        created_at: Date.now(),
        completed_at: Date.now() + 1000,
        file_size: Math.floor(Math.random() * 5000000) + 100000,
        download_url: `/api/exports/${Date.now()}/download`,
      };
      setExports([job, ...exports]);
      AppAlert.alert('Sucesso', 'Exportação criada com sucesso!');
    } catch (e) {
      AppAlert.alert('Erro', 'Não foi possível criar exportação');
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = (job: ExportJob) => {
    if (job.download_url) {
      AppAlert.alert('Download', `Iniciando download de ${job.type}.${job.format}`);
      // window.open(job.download_url) on web
    }
  };

  const handleRetry = (job: ExportJob) => {
    setExports(exports.map(e => e.id === job.id ? { ...e, status: 'processing' as const } : e));
    setTimeout(() => {
      setExports(exports.map(e => e.id === job.id ? { ...e, status: 'completed', completed_at: Date.now(), file_size: Math.floor(Math.random() * 1000000) + 50000, download_url: `/api/exports/${e.id}/download` } : e));
    }, 2000);
  };

  const formatStatus = (status: ExportJob['status']) => {
    const labels = { pending: 'Pendente', processing: 'Processando', completed: 'Concluído', failed: 'Falhou' };
    return labels[status];
  };

  const statusColor = (status: ExportJob['status']) => {
    const colors = { pending: '#f97316', processing: '#3b82f6', completed: '#16a34a', failed: '#ef4444' };
    return colors[status];
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={<>Exportar Dados</>}
        subtitle={<>Gere relatórios e backups dos dados do sistema</>}
      />

      <Card style={styles.createCard}>
        <Text style={styles.cardTitle}>Nova Exportação</Text>
        <View style={styles.formRow}>
          <View style={styles.formField}>
            <Text style={styles.fieldLabel}>Tipo de Dados</Text>
            <View style={styles.select}>
              <Text style={styles.selectValue}>{newExport.type === 'full' ? 'Dados Completos' : newExport.type === 'users' ? 'Usuários' : newExport.type === 'injections' ? 'Injeções' : 'Efeitos Colaterais'}</Text>
            </View>
          </View>
          <View style={styles.formField}>
            <Text style={styles.fieldLabel}>Formato</Text>
            <View style={styles.select}>
              <Text style={styles.selectValue}>{newExport.format.toUpperCase()}</Text>
            </View>
          </View>
        </View>
        <Button
          variant="primary"
          onPress={handleCreateExport}
          disabled={creating}
          style={styles.createButton}
        >
          {creating ? 'Gerando...' : 'Gerar Exportação'}
        </Button>
      </Card>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Histórico de Exportações</Text>
        {exports.length === 0 ? (
          <Card style={styles.empty}>
            <Text style={styles.emptyText}>Nenhuma exportação realizada</Text>
            <Text style={styles.emptySub}>Clique em "Gerar Exportação" para criar a primeira</Text>
          </Card>
        ) : (
          <View style={styles.list}>
            {exports.map(job => (
              <Card key={job.id} style={styles.exportCard}>
                <View style={styles.exportHeader}>
                  <View style={styles.exportInfo}>
                    <Text style={styles.exportType}>{job.type === 'full' ? '📦 Dados Completos' : job.type === 'users' ? '👥 Usuários' : job.type === 'injections' ? '💉 Injeções' : '⚠️ Efeitos Colaterais'}</Text>
                    <Text style={styles.exportMeta}>
                      {job.format.toUpperCase()} • {formatDate(job.created_at)} • {job.file_size ? `${(job.file_size / 1024).toFixed(1)} KB` : '—'}
                    </Text>
                  </View>
                  <View style={styles.exportStatus}>
                    <View style={[styles.statusDot, { backgroundColor: statusColor(job.status) }]} />
                    <Text style={[styles.statusText, { color: statusColor(job.status) }]}>{formatStatus(job.status)}</Text>
                  </View>
                </View>
                {job.error && (
                  <Text style={styles.errorText}>Erro: {job.error}</Text>
                )}
                <View style={styles.exportActions}>
                  {job.status === 'completed' && job.download_url && (
                    <Button variant="primary" size="small" onPress={() => handleDownload(job)}>
                      Baixar
                    </Button>
                  )}
                  {job.status === 'failed' && (
                    <Button variant="outline" size="small" onPress={() => handleRetry(job)}>
                      Tentar Novamente
                    </Button>
                  )}
                  {job.status === 'processing' && (
                    <Button variant="outline" size="small" disabled>
                      Processando...
                    </Button>
                  )}
                </View>
              </Card>
            ))}
          </View>
        )}
      </View>

      <Card style={styles.infoCard}>
        <Text style={styles.infoTitle}>ℹ️ Informações</Text>
        <Text style={styles.infoText}>
          • Exportações completas incluem todos os usuários, injeções, efeitos colaterais e configurações
          <Text style={styles.infoText}>• Formato JSON preserva estrutura completa; CSV é ideal para planilhas</Text>
          <Text style={styles.infoText}>• Arquivos ficam disponíveis por 7 dias após geração</Text>
          <Text style={styles.infoText}>• Para volumes grandes, considere agendar exportações noturnas</Text>
        </Text>
      </Card>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40 },
  header: { marginBottom: 24 },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 16, color: '#71717a', marginTop: 4 },
  createCard: { marginBottom: 24, padding: 20 },
  cardTitle: { fontSize: 18, fontWeight: '600', color: '#18181b', marginBottom: 16 },
  formRow: { flexDirection: 'row', gap: 16, marginBottom: 16, flexWrap: 'wrap' },
  formField: { flex: 1, minWidth: 150 },
  fieldLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  select: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 12, padding: 16 },
  selectValue: { fontSize: 16, color: '#18181b' },
  createButton: { marginTop: 8 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 18, fontWeight: '600', color: '#18181b', marginBottom: 12 },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { fontSize: 16, fontWeight: '600', color: '#3f3f46' },
  emptySub: { fontSize: 14, color: '#71717a', marginTop: 4, textAlign: 'center' },
  list: { gap: 12 },
  exportCard: { padding: 16 },
  exportHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  exportInfo: { flex: 1 },
  exportType: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  exportMeta: { fontSize: 12, color: '#71717a', marginTop: 4 },
  exportStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 12, fontWeight: '600' },
  errorText: { fontSize: 12, color: '#ef4444', marginBottom: 8, marginTop: 8 },
  exportActions: { flexDirection: 'row', gap: 8 },
  infoCard: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' },
  infoTitle: { fontSize: 14, fontWeight: '600', color: '#166534', marginBottom: 8 },
  infoText: { fontSize: 13, color: '#166534', lineHeight: 20, marginBottom: 4 },
});