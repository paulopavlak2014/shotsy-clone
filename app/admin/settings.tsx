import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Badge, Button, Card, Input, ScreenHeader, AppAlert } from '@/components/ui';
import { formatDate } from '@/utils/format';
import { themed, useTheme } from '@/theme';

interface SettingsResponse {
  sessionTtlHours: number;
  server: {
    version: string;
    mode: string;
    allowedOrigins: string[];
    sessionTtlHoursEnv: number;
  };
}

interface SessionRow {
  id: string;
  current: boolean;
  created_at: number;
  expires_at: number;
  last_seen_at: number | null;
  ip: string | null;
  user_agent: string | null;
}

interface AuditRow {
  id: number;
  at: number;
  action: string;
  ip: string | null;
  user_agent: string | null;
  detail: string | null;
}

const ACTION_LABELS: Record<string, string> = {
  login_success: 'Login realizado',
  login_failed: 'Tentativa de login falhou',
  login_token_failed: 'Link de acesso inválido',
  logout: 'Sessão encerrada',
  sessions_revoked: 'Outras sessões encerradas',
  sessions_pruned: 'Sessões expiradas limpas',
  settings_updated: 'Configuração alterada',
};

const WRITE_HEADERS = {
  'Content-Type': 'application/json',
  'x-requested-with': 'shotsy-admin',
};

export default function AdminSettings() {
  useTheme();

  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [ttl, setTtl] = useState('12');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [settingsRes, sessionsRes, auditRes] = await Promise.all([
        fetch('/admin/api/settings', { credentials: 'include' }),
        fetch('/admin/api/sessions', { credentials: 'include' }),
        fetch('/admin/api/audit?limit=50', { credentials: 'include' }),
      ]);

      if (settingsRes.status === 401) return;

      if (settingsRes.ok) {
        const data: SettingsResponse = await settingsRes.json();
        setSettings(data);
        setTtl(String(data.sessionTtlHours));
      }
      if (sessionsRes.ok) {
        const data = await sessionsRes.json();
        setSessions(data.sessions ?? []);
      }
      if (auditRes.ok) {
        const data = await auditRes.json();
        setAudit(data.entries ?? []);
      }
    } catch {
      AppAlert.alert('Erro', 'Não foi possível carregar os dados de segurança.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    const value = Number(ttl);
    if (!Number.isFinite(value) || value < 1 || value > 168) {
      AppAlert.alert('Valor inválido', 'O tempo de sessão deve estar entre 1 e 168 horas.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/admin/api/settings', {
        method: 'PUT',
        headers: WRITE_HEADERS,
        credentials: 'include',
        body: JSON.stringify({ sessionTtlHours: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao salvar');
      AppAlert.alert('Salvo', 'O novo tempo de sessão vale para os próximos logins.');
      await load();
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const revokeOthers = () => {
    AppAlert.alert('Encerrar outras sessões', 'Todos os outros acessos administrativos serão desconectados.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Encerrar',
        style: 'destructive',
        onPress: async () => {
          setBusy('revoke');
          try {
            const res = await fetch('/admin/api/sessions/revoke-others', {
              method: 'POST',
              headers: WRITE_HEADERS,
              credentials: 'include',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Falha ao encerrar');
            AppAlert.alert('Pronto', `${data.revoked ?? 0} sessão(ões) encerrada(s).`);
            await load();
          } catch (error) {
            AppAlert.alert('Erro', error instanceof Error ? error.message : 'Tente novamente.');
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  const prune = async () => {
    setBusy('prune');
    try {
      const res = await fetch('/admin/api/sessions/prune', {
        method: 'POST',
        headers: WRITE_HEADERS,
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao limpar');
      AppAlert.alert('Pronto', `${data.pruned ?? 0} sessão(ões) expirada(s) removida(s).`);
      await load();
    } catch (error) {
      AppAlert.alert('Erro', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#16a34a" />
        <Text style={styles.loadingText}>Carregando segurança...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader title={<>Segurança</>} subtitle={<>Sessões, tempo de acesso e auditoria</>} />

      {settings && (
        <Card style={styles.card}>
          <Text style={styles.cardTitle}>Servidor</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Versão da API</Text>
            <Text style={styles.infoValue}>{settings.server.version}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Modo</Text>
            <Badge variant={settings.server.mode === 'local-first' ? 'info' : 'success'} size="small">
              {settings.server.mode}
            </Badge>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Origens CORS</Text>
            <Text style={styles.infoValue} numberOfLines={2}>
              {settings.server.allowedOrigins.length
                ? settings.server.allowedOrigins.join(', ')
                : 'Somente a própria origem'}
            </Text>
          </View>
          <Text style={styles.hint}>
            Origens e modo são definidos por variáveis de ambiente no servidor.
          </Text>
        </Card>
      )}

      <Card style={styles.card}>
        <Text style={styles.cardTitle}>Tempo de sessão</Text>
        <Text style={styles.hint}>Quanto tempo um login do painel permanece válido (1 a 168 horas).</Text>
        <Input
          label="Horas"
          value={ttl}
          onChangeText={setTtl}
          keyboardType="numeric"
          style={{ maxWidth: 160 }}
        />
        <Button variant="primary" onPress={handleSave} loading={saving} style={styles.saveButton}>
          Salvar
        </Button>
      </Card>

      <Card style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Sessões ativas ({sessions.length})</Text>
          <Button variant="outline" size="small" onPress={prune} loading={busy === 'prune'}>
            Limpar expiradas
          </Button>
        </View>
        {sessions.map((session) => (
          <View key={session.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>
                {session.ip || 'IP desconhecido'} {session.current ? '· esta sessão' : ''}
              </Text>
              <Text style={styles.rowSub}>
                Início {formatDate(session.created_at)} · Expira {formatDate(session.expires_at)}
              </Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {session.user_agent || 'Dispositivo não identificado'}
              </Text>
            </View>
            {session.current && <Badge variant="success" size="small">Atual</Badge>}
          </View>
        ))}
        {sessions.length > 0 && (
          <Button
            variant="destructive"
            size="small"
            onPress={revokeOthers}
            loading={busy === 'revoke'}
            style={styles.revokeButton}
          >
            Encerrar outras sessões
          </Button>
        )}
      </Card>

      <Card style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Auditoria</Text>
          <Button variant="ghost" size="small" onPress={load}>
            Atualizar
          </Button>
        </View>
        {audit.length === 0 && <Text style={styles.empty}>Nenhuma ação registrada ainda.</Text>}
        {audit.map((entry) => (
          <View key={entry.id} style={styles.auditRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.auditAction}>{ACTION_LABELS[entry.action] ?? entry.action}</Text>
              <Text style={styles.rowSub}>
                {formatDate(entry.at)} · {entry.ip || 'IP desconhecido'}
                {entry.detail ? ` · ${entry.detail}` : ''}
              </Text>
            </View>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f2f5f9' },
  loadingText: { marginTop: 12, color: '#71717a' },
  card: { padding: 16, gap: 10 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#18181b' },
  hint: { fontSize: 12, color: '#71717a' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  infoLabel: { fontSize: 13, color: '#71717a' },
  infoValue: { fontSize: 13, fontWeight: '600', color: '#18181b', flexShrink: 1, textAlign: 'right' },
  saveButton: { alignSelf: 'flex-start', minWidth: 140 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#eef2f7',
  },
  rowTitle: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  rowSub: { fontSize: 11.5, color: '#71717a', marginTop: 2 },
  revokeButton: { alignSelf: 'flex-start', marginTop: 4 },
  auditRow: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#eef2f7' },
  auditAction: { fontSize: 13.5, fontWeight: '600', color: '#3f3f46' },
  empty: { fontSize: 13, color: '#71717a', paddingVertical: 8 },
});
