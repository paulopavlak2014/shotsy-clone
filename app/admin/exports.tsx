import { ScrollView, Text } from 'react-native';
import { Badge, Card, ScreenHeader } from '@/components/ui';
import { themed, useTheme } from '@/theme';

/**
 * Exportações administrativas.
 *
 * A versão anterior simulava jobs com setTimeout e listava exports fictícios.
 * O backup real é feito no próprio app (Ajustes → Backup), direto do banco
 * local. Esta tela explica o fluxo em vez de fingir um download.
 */
export default function AdminExports() {
  useTheme();

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader title={<>Exportações</>} subtitle={<>Backup e relatórios</>} />

      <Card style={styles.card}>
        <Badge variant="info" size="small">Dados no dispositivo</Badge>
        <Text style={styles.title}>Exportação é feita pelo próprio app</Text>
        <Text style={styles.text}>
          Em <Text style={styles.bold}>Ajustes → Backup & Dados</Text> o usuário exporta um JSON
          completo (medicamentos, tratamentos, pesos, injeções e efeitos) ou um CSV. Os
          relatórios em PDF/CSV ficam em <Text style={styles.bold}>Progresso → Relatórios</Text>.
        </Text>
        <Text style={styles.text}>
          O servidor não guarda cópias desses dados, então o painel administrativo não tem
          arquivos para listar ou baixar.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.subtitle}>Por que não há export centralizado</Text>
        <Text style={styles.text}>
          Centralizar backups exigiria enviar dados pessoais de saúde para o servidor. Isso
          muda o modelo de privacidade e precisa de consentimento, criptografia e política de
          retenção — está no plano como fase separada, não como atalho.
        </Text>
      </Card>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  card: { padding: 18, gap: 10, maxWidth: 760 },
  title: { fontSize: 17, fontWeight: '700', color: '#18181b' },
  subtitle: { fontSize: 15, fontWeight: '600', color: '#3f3f46' },
  text: { fontSize: 13.5, lineHeight: 20, color: '#52525b' },
  bold: { fontWeight: '700', color: '#18181b' },
});
