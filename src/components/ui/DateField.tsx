import { useEffect, useState } from 'react';
import { Input } from './Input';
import { formatDateOnly, maskDateInput, parseDateInput } from '@/utils/format';

interface DateFieldProps {
  label?: string;
  /** Timestamp em ms. */
  value: number | null | undefined;
  /** Chamado apenas quando a data digitada é válida. */
  onChange: (timestamp: number) => void;
  style?: any;
  helperText?: string;
}

/**
 * Campo de data dd/mm/aaaa com máscara e validação.
 *
 * Antes as telas exibiam a data em um Input `editable={false}`, então era
 * impossível registrar um tratamento/peso que começou no passado. Aqui o
 * usuário digita, a máscara é aplicada e só valores reais disparam onChange.
 */
export function DateField({ label, value, onChange, style, helperText }: DateFieldProps) {
  const [text, setText] = useState(() => formatDateOnly(value));

  // Sincroniza quando outra parte da tela muda a data (ex.: reset do formulário).
  useEffect(() => {
    const formatted = formatDateOnly(value);
    setText((current) => (parseDateInput(current) === value ? current : formatted));
  }, [value]);

  const digits = text.replace(/\D/g, '');
  const invalid = digits.length === 8 && parseDateInput(text) == null;

  const handleChange = (raw: string) => {
    const masked = maskDateInput(raw);
    setText(masked);
    const parsed = parseDateInput(masked);
    if (parsed != null) onChange(parsed);
  };

  return (
    <Input
      label={label}
      value={text}
      onChangeText={handleChange}
      placeholder="dd/mm/aaaa"
      keyboardType="numeric"
      maxLength={10}
      error={invalid ? 'Data inválida' : undefined}
      helperText={helperText}
      style={style}
    />
  );
}
