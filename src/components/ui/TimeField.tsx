import { createElement, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { themed, useTheme } from '@/theme';

interface TimeFieldProps {
  label?: string;
  /** "HH:mm" */
  value: string;
  onChange: (time: string) => void;
  /** Intervalo entre as opções, em minutos. */
  step?: number;
  helperText?: string;
  style?: any;
}

function buildTimes(step: number): string[] {
  const safeStep = step > 0 && step <= 60 ? step : 30;
  const out: string[] = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += safeStep) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    out.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  }
  return out;
}

/**
 * Seletor de horário.
 *
 * Antes era um campo de texto livre: dava para digitar "9" ou "25:00" e isso
 * ia para a agenda. Agora tocar no campo abre a lista de horários válidos.
 *
 * Na web o seletor é um `<select>` nativo: abre a lista do sistema, funciona
 * com teclado e não sofre com modal sobre modal (o picker em Modal abria
 * atrás do modal do formulário). No app nativo continua sendo um Modal.
 */
export function TimeField({ label, value, onChange, step = 30, helperText, style }: TimeFieldProps) {
  const { isDark } = useTheme();
  const [open, setOpen] = useState(false);
  const times = useMemo(() => buildTimes(step), [step]);
  const current = /^\d{2}:\d{2}$/.test(value) ? value : '09:00';

  const pick = (time: string) => {
    onChange(time);
    setOpen(false);
  };

  if (Platform.OS === 'web') {
    const select = createElement(
      'select',
      {
        value: current,
        onChange: (event: any) => onChange(event.target.value),
        'aria-label': label ?? 'Horário',
        style: {
          appearance: 'none',
          WebkitAppearance: 'none',
          width: '100%',
          height: 48,
          paddingLeft: 14,
          paddingRight: 36,
          fontSize: 15,
          fontFamily: 'inherit',
          color: isDark ? '#f4f4f5' : '#18181b',
          backgroundColor: isDark ? '#171b21' : '#ffffff',
          border: `1.5px solid ${isDark ? '#2b323b' : '#e4e4e7'}`,
          borderRadius: 14,
          cursor: 'pointer',
          outline: 'none',
        },
      },
      times.map((time) => createElement('option', { key: time, value: time }, time))
    );

    return (
      <View style={[styles.container, style]}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <View style={styles.webWrap}>
          {select}
          <View pointerEvents="none" style={styles.webIcon}>
            <Ionicons name="chevron-down" size={16} color={isDark ? '#9aa4b0' : '#71717a'} />
          </View>
        </View>
        {helperText ? <Text style={styles.helper}>{helperText}</Text> : null}
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label ?? 'Horário'}: ${current}. Toque para escolher.`}
        style={({ pressed }) => [styles.field, pressed && styles.fieldPressed]}
      >
        <Text style={styles.value}>{current}</Text>
        <Ionicons name="time-outline" size={18} color={isDark ? '#9aa4b0' : '#71717a'} />
      </Pressable>
      {helperText ? <Text style={styles.helper}>{helperText}</Text> : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{label ? `Escolher ${label.toLowerCase()}` : 'Escolher horário'}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Fechar">
                <Ionicons name="close-outline" size={22} color={isDark ? '#9aa4b0' : '#71717a'} />
              </Pressable>
            </View>
            <ScrollView style={styles.list} contentContainerStyle={styles.grid}>
              {times.map((time) => {
                const selected = time === current;
                return (
                  <Pressable
                    key={time}
                    onPress={() => pick(time)}
                    style={[styles.option, selected && styles.optionSelected]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={time}
                  >
                    <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{time}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themed({
  container: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: '#3f3f46', letterSpacing: 0.1 },
  webWrap: { position: 'relative', justifyContent: 'center' },
  webIcon: { position: 'absolute', right: 12 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#e4e4e7',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 48,
  },
  fieldPressed: { opacity: 0.85 },
  value: { fontSize: 15, color: '#18181b' },
  helper: { fontSize: 12, color: '#71717a', marginLeft: 2 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '70%',
    backgroundColor: '#fff',
    borderRadius: 16,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e4e4e7',
  },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: '#18181b' },
  list: { maxHeight: 360 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    padding: 14,
  },
  option: {
    width: '30.5%',
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    alignItems: 'center',
  },
  optionSelected: { backgroundColor: '#16a34a', borderColor: '#16a34a' },
  optionText: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
  optionTextSelected: { color: '#fff' },
});
