import { Switch as RNSwitch } from 'react-native';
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
      thumbColor={thumbColor || (value ? '#ffffff' : '#ffffff')}
      trackColor={{ false: '#d4d4d4', true: '#0284c7', ...(typeof trackColor === 'object' ? trackColor : {}) }}
      style={style}
    />
  );
}
