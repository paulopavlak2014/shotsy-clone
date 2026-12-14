import { useCallback, useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, Platform, AccessibilityInfo } from 'react-native';
import { themed, useTheme } from '@/theme';

/**
 * Substituto multiplataforma de `Alert.alert`.
 *
 * `Alert.alert` do React Native Web é um no-op silencioso: na web nada aparece e
 * o `onPress` nunca roda. Isso quebrava todos os botões de confirmar/excluir.
 * Aqui o mesmo contrato (`title`, `message`, `buttons`) funciona nas duas
 * plataformas e mantém a aparência do app.
 */
export interface DialogButton {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

interface DialogRequest {
  id: number;
  title: string;
  message?: string;
  buttons: DialogButton[];
}

type Listener = (req: DialogRequest) => void;

let listener: Listener | null = null;
let seq = 0;
const queue: DialogRequest[] = [];

function deliver(req: DialogRequest) {
  if (listener) {
    listener(req);
    return;
  }
  if (typeof window !== 'undefined') {
    // Sem <DialogHost /> montado: não deixa o usuário sem feedback e NÃO
    // enfileira, senão o mesmo diálogo apareceria de novo depois.
    const text = req.message ? `${req.title}\n\n${req.message}` : req.title;
    // eslint-disable-next-line no-alert
    const chosen = req.buttons.length > 1 ? window.confirm(text) : true;
    const target = chosen ? req.buttons.find((b) => b.style !== 'cancel') : req.buttons.find((b) => b.style === 'cancel');
    target?.onPress?.();
    return;
  }
  queue.push(req);
}

export const AppAlert = {
  alert(title: string, message?: string, buttons?: DialogButton[]) {
    deliver({
      id: ++seq,
      title,
      message,
      buttons: buttons && buttons.length ? buttons : [{ text: 'OK' }],
    });
  },
  /** Resolve `true` quando o usuário confirma. */
  confirm(options: {
    title: string;
    message?: string;
    confirmText?: string;
    cancelText?: string;
    destructive?: boolean;
  }): Promise<boolean> {
    return new Promise((resolve) => {
      deliver({
        id: ++seq,
        title: options.title,
        message: options.message,
        buttons: [
          { text: options.cancelText ?? 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
          {
            text: options.confirmText ?? 'Confirmar',
            style: options.destructive ? 'destructive' : 'default',
            onPress: () => resolve(true),
          },
        ],
      });
    });
  },
};

export function DialogHost() {
  useTheme(); // assina mudanças de tema
  const [request, setRequest] = useState<DialogRequest | null>(null);

  useEffect(() => {
    listener = (req) => setRequest(req);
    if (queue.length) setRequest(queue.shift()!);
    return () => {
      listener = null;
    };
  }, []);

  const close = useCallback((button?: DialogButton) => {
    setRequest(null);
    if (queue.length) setRequest(queue.shift()!);
    button?.onPress?.();
  }, []);

  // Anuncia o diálogo para leitores de tela
  useEffect(() => {
    if (request && Platform.OS === 'web') {
      try {
        AccessibilityInfo.announceForAccessibility(`${request.title} ${request.message ?? ''}`);
      } catch {
        // nem sempre disponível no web
      }
    }
  }, [request]);

  const buttons = request?.buttons ?? [];
  const cancel = buttons.filter((b) => b.style === 'cancel');
  const rest = buttons.filter((b) => b.style !== 'cancel');

  return (
    <Modal visible={!!request} transparent animationType="fade" onRequestClose={() => close(undefined)}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title}>{request?.title}</Text>
          {request?.message ? (
            <ScrollView style={styles.messageScroll} bounces={false}>
              <Text style={styles.message}>{request.message}</Text>
            </ScrollView>
          ) : null}
          <View style={styles.actions}>
            {cancel.map((b) => (
              <TouchableOpacity
                key={b.text}
                style={[styles.button, styles.cancelButton]}
                onPress={() => close(b)}
                accessibilityRole="button"
                accessibilityLabel={b.text}
              >
                <Text style={styles.cancelText}>{b.text}</Text>
              </TouchableOpacity>
            ))}
            {rest.map((b) => (
              <TouchableOpacity
                key={b.text}
                style={[styles.button, b.style === 'destructive' ? styles.destructive : styles.primary]}
                onPress={() => close(b)}
                accessibilityRole="button"
                accessibilityLabel={b.text}
              >
                <Text style={b.style === 'destructive' ? styles.destructiveText : styles.primaryText}>{b.text}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = themed({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    padding: 20,
    gap: 10,
  },
  title: { fontSize: 17, fontWeight: '700', color: '#18181b' },
  messageScroll: { maxHeight: 260 },
  message: { fontSize: 14, lineHeight: 20, color: '#52525b' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6, flexWrap: 'wrap' },
  button: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    minWidth: 96,
    alignItems: 'center',
  },
  primary: { backgroundColor: '#16a34a' },
  primaryText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  destructive: { backgroundColor: '#ef4444' },
  destructiveText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  cancelButton: { backgroundColor: '#eef2f7', borderWidth: 1, borderColor: '#e4e9f0' },
  cancelText: { color: '#3f3f46', fontWeight: '600', fontSize: 14 },
});
