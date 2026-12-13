import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert, Switch } from 'react-native';
import { Card, Button, Input, ScreenHeader, AppAlert } from '@/components/ui';
import { themed, useTheme } from '@/theme';

interface Settings {
  general: { siteName: string; adminEmail: string; maintenanceMode: boolean; registrationEnabled: boolean };
  api: { rateLimit: number; corsOrigins: string; webhookUrl: string };
  security: { sessionTimeout: number; passwordMinLength: number; twoFactorRequired: boolean; ipWhitelist: string };
  notifications: { emailAlerts: boolean; slackWebhook: string; discordWebhook: string };
}

const DEFAULT_SETTINGS: Settings = {
  general: { siteName: 'Shotsy', adminEmail: 'admin@shotsy.app', maintenanceMode: false, registrationEnabled: true },
  api: { rateLimit: 100, corsOrigins: 'https://shotsy.app', webhookUrl: '' },
  security: { sessionTimeout: 24, passwordMinLength: 8, twoFactorRequired: false, ipWhitelist: '' },
  notifications: { emailAlerts: true, slackWebhook: '', discordWebhook: '' },
};

export default function AdminSettings() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = useState<'general' | 'api' | 'security' | 'notifications'>('general');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await new Promise(r => setTimeout(r, 1000));
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      AppAlert.alert('Erro', 'Não foi possível salvar configurações');
    } finally {
      setSaving(false);
    }
  };

  const updateSetting = <K extends keyof Settings>(section: K, key: keyof Settings[K], value: any) => {
    setSettings(prev => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
  };

  const tabs = [
    { id: 'general', label: 'Geral', icon: '⚙️' },
    { id: 'api', label: 'API', icon: '🔌' },
    { id: 'security', label: 'Segurança', icon: '🔒' },
    { id: 'notifications', label: 'Notificações', icon: '🔔' },
  ];

  const renderTab = () => {
    switch (activeTab) {
      case 'general':
        return (
          <>
            <Input
              label="Nome do Site"
              value={settings.general.siteName}
              onChangeText={v => updateSetting('general', 'siteName', v)}
              placeholder="Shotsy"
            />
            <Input
              label="Email do Administrador"
              value={settings.general.adminEmail}
              onChangeText={v => updateSetting('general', 'adminEmail', v)}
              placeholder="admin@shotsy.app"
              keyboardType="email-address"
            />
            <Card style={styles.toggleCard}>
              <View style={styles.toggleRow}>
                <View>
                  <Text style={styles.toggleLabel}>Modo Manutenção</Text>
                  <Text style={styles.toggleDesc}>Desabilita acesso ao app para usuários</Text>
                </View>
                <Switch
                  value={settings.general.maintenanceMode}
                  onValueChange={v => updateSetting('general', 'maintenanceMode', v)}
                  thumbColor={settings.general.maintenanceMode ? '#ef4444' : '#e4e4e7'}
                  trackColor={{ true: '#fecaca', false: '#e4e4e7' }}
                />
              </View>
            </Card>
            <Card style={styles.toggleCard}>
              <View style={styles.toggleRow}>
                <View>
                  <Text style={styles.toggleLabel}>Registro Aberto</Text>
                  <Text style={styles.toggleDesc}>Permite novos cadastros de usuários</Text>
                </View>
                <Switch
                  value={settings.general.registrationEnabled}
                  onValueChange={v => updateSetting('general', 'registrationEnabled', v)}
                />
              </View>
            </Card>
          </>
        );
      case 'api':
        return (
          <>
            <Input
              label="Rate Limit (req/min)"
              value={String(settings.api.rateLimit)}
              onChangeText={v => updateSetting('api', 'rateLimit', parseInt(v) || 100)}
              placeholder="100"
              keyboardType="numeric"
            />
            <Input
              label="CORS Origins"
              value={settings.api.corsOrigins}
              onChangeText={v => updateSetting('api', 'corsOrigins', v)}
              placeholder="https://shotsy.app, https://admin.shotsy.app"
            />
            <Input
              label="Webhook URL"
              value={settings.api.webhookUrl}
              onChangeText={v => updateSetting('api', 'webhookUrl', v)}
              placeholder="https://hooks.example.com/webhook"
            />
          </>
        );
      case 'security':
        return (
          <>
            <Input
              label="Timeout de Sessão (horas)"
              value={String(settings.security.sessionTimeout)}
              onChangeText={v => updateSetting('security', 'sessionTimeout', parseInt(v) || 24)}
              placeholder="24"
              keyboardType="numeric"
            />
            <Input
              label="Tamanho Mínimo da Senha"
              value={String(settings.security.passwordMinLength)}
              onChangeText={v => updateSetting('security', 'passwordMinLength', parseInt(v) || 8)}
              placeholder="8"
              keyboardType="numeric"
            />
            <Card style={styles.toggleCard}>
              <View style={styles.toggleRow}>
                <View>
                  <Text style={styles.toggleLabel}>2FA Obrigatório</Text>
                  <Text style={styles.toggleDesc}>Exige autenticação de dois fatores para admin</Text>
                </View>
                <Switch
                  value={settings.security.twoFactorRequired}
                  onValueChange={v => updateSetting('security', 'twoFactorRequired', v)}
                />
              </View>
            </Card>
            <Input
              label="IP Whitelist (CIDR, separado por vírgula)"
              value={settings.security.ipWhitelist}
              onChangeText={v => updateSetting('security', 'ipWhitelist', v)}
              placeholder="192.168.1.0/24, 10.0.0.0/8"
            />
          </>
        );
      case 'notifications':
        return (
          <>
            <Card style={styles.toggleCard}>
              <View style={styles.toggleRow}>
                <View>
                  <Text style={styles.toggleLabel}>Alertas por Email</Text>
                  <Text style={styles.toggleDesc}>Receber notificações críticas por email</Text>
                </View>
                <Switch
                  value={settings.notifications.emailAlerts}
                  onValueChange={v => updateSetting('notifications', 'emailAlerts', v)}
                />
              </View>
            </Card>
            <Input
              label="Slack Webhook URL"
              value={settings.notifications.slackWebhook}
              onChangeText={v => updateSetting('notifications', 'slackWebhook', v)}
              placeholder="https://hooks.slack.com/services/..."
            />
            <Input
              label="Discord Webhook URL"
              value={settings.notifications.discordWebhook}
              onChangeText={v => updateSetting('notifications', 'discordWebhook', v)}
              placeholder="https://discord.com/api/webhooks/..."
            />
          </>
        );
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={<>Configurações</>}
        subtitle={<>Gerencie configurações do sistema</>}
      />

      <View style={styles.tabs}>
        {tabs.map(tab => (
          <Button
            key={tab.id}
            variant={activeTab === tab.id ? 'primary' : 'outline'}
            size="small"
            onPress={() => setActiveTab(tab.id as any)}
            style={styles.tabButton}
          >
            <Text style={styles.tabIcon}>{tab.icon}</Text>
            <Text>{tab.label}</Text>
          </Button>
        ))}
      </View>

      <Card style={styles.settingsCard}>
        {renderTab()}
      </Card>

      <View style={styles.saveBar}>
        {saved && <Text style={styles.savedText}>✅ Configurações salvas com sucesso!</Text>}
        <Button
          variant="primary"
          onPress={handleSave}
          disabled={saving}
          style={styles.saveButton}
        >
          {saving ? 'Salvando...' : 'Salvar Alterações'}
        </Button>
      </View>

      <Card style={styles.dangerZone}>
        <Text style={styles.dangerTitle}>⚠️ Zona de Perigo</Text>
        <Text style={styles.dangerDesc}>Ações irreversíveis que afetam todo o sistema</Text>
        <View style={styles.dangerActions}>
          <Button variant="destructive" size="small" onPress={() => AppAlert.alert('Confirmar', 'Isso vai limpar TODOS os dados. Tem certeza?')}>
            Limpar Banco de Dados
          </Button>
          <Button variant="destructive" size="small" onPress={() => AppAlert.alert('Confirmar', 'Reiniciar servidor?')}>
            Reiniciar Servidor
          </Button>
        </View>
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
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 16, flexWrap: 'wrap' },
  tabButton: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabIcon: { fontSize: 14 },
  settingsCard: { padding: 20, marginBottom: 16 },
  toggleCard: { marginBottom: 12 },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggleLabel: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  toggleDesc: { fontSize: 12, color: '#71717a', marginTop: 2 },
  saveBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 },
  savedText: { fontSize: 14, color: '#16a34a', fontWeight: '600' },
  saveButton: { minWidth: 180 },
  dangerZone: { backgroundColor: '#fef2f2', borderColor: '#fecaca' },
  dangerTitle: { fontSize: 16, fontWeight: '600', color: '#991b1b', marginBottom: 4 },
  dangerDesc: { fontSize: 14, color: '#b91c1c', marginBottom: 16 },
  dangerActions: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
});