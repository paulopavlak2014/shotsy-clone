import { useState } from 'react';
import { View, Text, TextInput, StyleProp, TextStyle, ViewStyle, KeyboardTypeOptions, TextInputProps } from 'react-native';
import { themed, useTheme } from '@/theme';

type AutoCapitalize = TextInputProps['autoCapitalize'];

interface InputProps {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: AutoCapitalize;
  autoCorrect?: boolean;
  disabled?: boolean;
  editable?: boolean;
  required?: boolean;
  multiline?: boolean;
  numberOfLines?: number;
  maxLength?: number;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  onSubmitEditing?: () => void;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  accessibilityLabel?: string;
}

/**
 * Campo de texto do design system: superfície cinza-clara, sem borda em
 * repouso, borda de marca no foco e mensagem de erro explicando como corrigir.
 */
export function Input({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  helperText,
  leftIcon,
  rightIcon,
  secureTextEntry = false,
  keyboardType,
  autoCapitalize = 'none',
  autoCorrect = false,
  disabled = false,
  editable,
  required = false,
  multiline = false,
  numberOfLines,
  maxLength,
  style,
  inputStyle,
  onSubmitEditing,
  autoFocus = false,
  onFocus,
  onBlur,
  accessibilityLabel,
}: InputProps) {
  const { colors, isDark } = useTheme();
  const [focused, setFocused] = useState(false);
  const isEditable = editable ?? !disabled;

  return (
    <View style={[styles.container, style]}>
      {label && (
        <Text style={[styles.label, !!error && styles.labelError, disabled && styles.labelDisabled]}>
          {label}
          {required && <Text style={styles.asterisk}> *</Text>}
        </Text>
      )}
      <View
        style={[
          styles.inputWrapper,
          { backgroundColor: isDark ? colors.card : '#f5f5f5' },
          focused && { borderColor: colors.primary, borderWidth: 1.5 },
          !!error && { borderColor: colors.danger, borderWidth: 1.5 },
          disabled && { backgroundColor: colors.cardAlt },
        ]}
      >
        {leftIcon && <View style={styles.iconLeft}>{leftIcon}</View>}
        <TextInput
          style={[
            styles.input,
            { color: colors.text },
            secureTextEntry ? styles.inputSecure : null,
            leftIcon ? styles.inputWithLeftIcon : null,
            rightIcon ? styles.inputWithRightIcon : null,
            multiline ? styles.inputMultiline : null,
            !isEditable ? styles.inputDisabled : null,
            inputStyle,
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#737373"
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          editable={isEditable}
          multiline={multiline}
          numberOfLines={numberOfLines}
          maxLength={maxLength}
          onSubmitEditing={onSubmitEditing}
          autoFocus={autoFocus}
          onFocus={() => {
            setFocused(true);
            onFocus?.();
          }}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          accessibilityLabel={accessibilityLabel ?? label}
        />
        {rightIcon && <View style={styles.iconRight}>{rightIcon}</View>}
      </View>
      {(error || helperText) && (
        <Text style={[styles.helper, !!error && styles.errorText]}>{error || helperText}</Text>
      )}
    </View>
  );
}

const styles = themed({
  container: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: '#404040' },
  asterisk: { color: '#dc2626' },
  labelError: { color: '#dc2626' },
  labelDisabled: { color: '#737373' },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  inputError: { borderColor: '#dc2626' },
  wrapperDisabled: {},
  input: { flex: 1, minWidth: 0, fontSize: 15, paddingVertical: 12 },
  inputSecure: { paddingRight: 44 },
  inputWithLeftIcon: { paddingLeft: 8 },
  inputWithRightIcon: { paddingRight: 8 },
  inputMultiline: { textAlignVertical: 'top', minHeight: 84 },
  inputDisabled: { color: '#737373' },
  iconLeft: { marginRight: 8 },
  iconRight: { marginLeft: 8 },
  helper: { fontSize: 12, color: '#737373', marginLeft: 2 },
  errorText: { color: '#dc2626' },
});
