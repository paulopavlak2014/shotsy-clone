import { useState } from 'react';
import { View, Text } from 'react-native';
import Svg, { Path, Circle, Line, Defs, LinearGradient, Stop } from 'react-native-svg';
import { themed } from '@/theme';
import { category, type as typography } from '@/theme/tokens';

interface LineChartProps {
  values: number[];
  height?: number;
  color?: string;
  /** Índice em destaque (padrão: último ponto, o "atual"). */
  highlightIndex?: number;
  showDots?: boolean;
  /** Texto curto exibido acima do ponto em destaque. */
  highlightLabel?: string;
  accessibilityLabel?: string;
}

/**
 * Gráfico de linha simples com pontos e destaque do item atual.
 * Eixo Y normalizado entre mínimo e máximo (com folga quando todos são iguais).
 */
export function LineChart({
  values,
  height = 110,
  color = category.weight,
  highlightIndex,
  showDots = true,
  highlightLabel,
  accessibilityLabel,
}: LineChartProps) {
  const [width, setWidth] = useState(0);
  const points = values.filter((value) => Number.isFinite(value));
  const activeIndex = highlightIndex ?? points.length - 1;

  const padX = 10;
  const padTop = highlightLabel ? 20 : 10;
  const padBottom = 10;
  const chartW = Math.max(0, width - padX * 2);
  const chartH = Math.max(1, height - padTop - padBottom);

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || Math.max(1, Math.abs(max) * 0.05);
  const low = min - span * 0.15;
  const high = max + span * 0.15;

  const coords = points.map((value, index) => {
    const x = points.length === 1 ? padX + chartW / 2 : padX + (chartW * index) / (points.length - 1);
    const y = padTop + chartH - ((value - low) / (high - low)) * chartH;
    return { x, y, value };
  });

  const active = coords[Math.max(0, Math.min(coords.length - 1, activeIndex))];

  return (
    <View
      style={{ width: '100%', height }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      {width > 0 && points.length > 0 && (
        <>
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="lineFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.18} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Line x1={padX} y1={height - padBottom} x2={width - padX} y2={height - padBottom} stroke="#e5e5e5" strokeWidth={1} />
            {active && (
              <Line
                x1={active.x}
                y1={active.y}
                x2={active.x}
                y2={height - padBottom}
                stroke={color}
                strokeOpacity={0.25}
                strokeWidth={2}
                strokeDasharray="3 4"
              />
            )}
            {coords.length > 1 && (
              <Path
                d={`${coords.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')} L ${coords[coords.length - 1].x} ${height - padBottom} L ${coords[0].x} ${height - padBottom} Z`}
                fill="url(#lineFill)"
              />
            )}
            {coords.length > 1 && (
              <Path
                d={coords.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')}
                stroke={color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="none"
              />
            )}
            {showDots &&
              coords.map((point, index) => (
                <Circle
                  key={`dot-${index}`}
                  cx={point.x}
                  cy={point.y}
                  r={index === coords.length - 1 || index === highlights(points.length, activeIndex) ? 4 : 2.5}
                  fill={index === coords.length - 1 || index === highlights(points.length, activeIndex) ? color : '#ffffff'}
                  stroke={color}
                  strokeWidth={2}
                />
              ))}
            {active && <Circle cx={active.x} cy={active.y} r={6} fill={color} opacity={0.18} />}
          </Svg>
          {active && highlightLabel ? (
            <Text style={[styles.activeLabel, { color }]} numberOfLines={1}>
              {highlightLabel}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

function highlights(length: number, index: number): number {
  return Math.max(0, Math.min(length - 1, index));
}

const styles = themed({
  activeLabel: {
    position: 'absolute',
    top: 0,
    left: 8,
    fontSize: typography.caption.fontSize,
    fontWeight: '700',
  },
});

