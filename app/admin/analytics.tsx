import { ScrollView, Text, View } from 'react-native';
import { Badge, Card, ScreenHeader } from '@/components/ui';
import { themed, useTheme } from '@/theme';

/**
 * Analytics de usuários.
 *
 * A versão anterior desta tela exibia números **inventados** (Math.random).
 * Enquanto não houver contas e sincronização no servidor, não existe dado real
 * para mostrar — então a tela declara isso em vez de fabricar métricas.
 */
export default function AdminAnalytics() {
  useTheme();

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader title={<>Analytics</>} subtitle={<>Uso e engajamento</>} />

      <Card style={styles.card}>
        <Badge variant="info" size="small">Modo local-first</Badge>
        <Text style={styles.title}>Sem métricas de usuários no servidor</Text>
        <Text style={styles.text}>
          O Shotsy guarda os registros de tratamento no próprio dispositivo. O servidor não
          recebe injeções, pesos nem efeitos, então não há como calcular funil, retenção ou
          uso por medicamento sem inventar números.
        </Text>
        <Text style={styles.text}>
          Para ter analytics real seria necessário criar contas e sincronização na nuvem —
          uma mudança de arquitetura com implicações de privacidade (LGPD), planejada em
          IMPLEMENTATION_PLAN.md.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.subtitle}>O que o painel mostra hoje</Text>
        <Text style={styles.text}>• Saúde da API, tempo no ar, memória e tamanho do banco.</Text>
        <Text style={styles.text}>• Sessões administrativas ativas e auditoria de acessos.</Text>
        <Text style={styles.text}>• Nenhum dado pessoal de usuário.</Text>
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
});
