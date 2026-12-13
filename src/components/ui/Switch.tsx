import { Switch as RNSwitch, StyleSheet } from 'react-native';
import { themed } from '@/theme';

interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  thumbColor?: string;
  trackColor?: { true: string; false: string } | string;
  style?: any;
}

export function Switch({
  value,
  onValueChange,
  disabled = false,
  thumbColor,
  trackColor,
  style,
}: SwitchProps) {
  return (
    <RNSwitch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      thumbColor={thumbColor || (value ? '#16a34a' : '#fff')}
      trackColor={{ false: '#e4e4e7', true: '#86efac', ...(typeof trackColor === 'object' ? trackColor : {}) }}
      style={style}
    />
  );
}

const styles = themed({});