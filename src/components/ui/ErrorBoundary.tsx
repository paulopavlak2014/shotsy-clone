import { Component, ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { AppIcon } from './AppIcon';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  info: string;
}

/**
 * Barreira de erro da aplicação.
 *
 * Em release, uma exceção durante o render não mostra "red box": o Android
 * encerra o processo (o app "fecha sozinho"). Esta barreira intercepta o erro,
 * mantém o app aberto e mostra o que aconteceu, com opção de tentar de novo.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: '' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    // Fica no log (adb logcat) sem derrubar o processo.
    console.error('[Shotsy] erro de render:', error, info?.componentStack);
    this.setState({ info: info?.componentStack ?? '' });
  }

  private retry = () => {
    this.setState({ error: null, info: '' });
  };

  render() {
    const { error, info } = this.state;
    if (!error) return this.props.children;

    const details = `${error.name}: ${error.message}\n${info}`.trim();

    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.content}>
          <AppIcon name="alert-circle" size={44} color="#f97316" />
          <Text style={styles.title}>Algo deu errado</Text>
          <Text style={styles.message}>
            O app encontrou um erro e parou esta tela. Seus dados continuam salvos no
            dispositivo. Tente novamente; se repetir, envie os detalhes abaixo.
          </Text>
          <View style={styles.detailsBox}>
            <Text selectable style={styles.details}>{details || 'Sem detalhes.'}</Text>
          </View>
          <Button variant="primary" fullWidth onPress={this.retry}>
            Tentar novamente
          </Button>
        </ScrollView>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 12 },
  icon: { fontSize: 48, textAlign: 'center' },
  title: { fontSize: 20, fontWeight: '700', color: '#18181b', textAlign: 'center' },
  message: { fontSize: 14, lineHeight: 20, color: '#52525b', textAlign: 'center' },
  detailsBox: {
    backgroundColor: '#eef2f7',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e4e9f0',
  },
  details: { fontSize: 11, color: '#3f3f46', fontFamily: 'monospace' },
});
