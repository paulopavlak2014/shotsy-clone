import {
  View,
  Text,
  TextInput,
  StyleSheet,
  StyleProp,
  TextStyle,
  ViewStyle,
  KeyboardTypeOptions,
  TextInputProps,
} from 'react-native';
import { themed } from '@/theme';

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
}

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
}: InputProps) {
  const isEditable = editable ?? !disabled;

  return (
    <View style={[styles.container, style]}>
      {label && (
        <Text style={[styles.label, !!error && styles.labelError, disabled && styles.labelDisabled]}>
          {label}
          {required && <Text style={styles.asterisk}> *</Text>}
        </Text>
      )}
      <View style={[styles.inputWrapper, !!error && styles.inputError, disabled && styles.wrapperDisabled]}>
        {leftIcon && <View style={styles.iconLeft}>{leftIcon}</View>}
        <TextInput
          style={[
            styles.input,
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
          placeholderTextColor="#a1a1aa"
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          editable={isEditable}
          multiline={multiline}
          numberOfLines={numberOfLines}
          maxLength={maxLength}
          onSubmitEditing={onSubmitEditing}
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
  label: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
  asterisk: { color: '#ef4444' },
  labelError: { color: '#ef4444' },
  labelDisabled: { color: '#a1a1aa' },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 12,
    paddingHorizontal: 16,
  },
  inputError: { borderColor: '#ef4444' },
  wrapperDisabled: { backgroundColor: '#f4f4f5', borderColor: '#e4e4e7' },
  input: { flex: 1, fontSize: 16, color: '#18181b', paddingVertical: 14 },
  inputSecure: { paddingRight: 44 },
  inputWithLeftIcon: { paddingLeft: 8 },
  inputWithRightIcon: { paddingRight: 8 },
  inputMultiline: { textAlignVertical: 'top', minHeight: 80 },
  inputDisabled: { color: '#71717a' },
  iconLeft: { marginRight: 8 },
  iconRight: { marginLeft: 8 },
  helper: { fontSize: 12, color: '#71717a', marginLeft: 4 },
  errorText: { color: '#ef4444' },
});
