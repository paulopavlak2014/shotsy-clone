import { useState } from 'react';
import { View, Text } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme, themed } from '@/theme';
import { type as typography } from '@/theme/tokens';
import { formatDateOnly } from '@/utils/format';

export interface VitalsSeries {
  label: string;
  color: string;
  points: { at: number; value: number }[];
}

interface Props {
  series: VitalsSeries[];
  /** Faixa de referência (min/max) desenhada como banda suave + linhas tracejadas. */
  range?: { min: number; max: number } | null;
  height?: number;
  unit?: string;
  emptyLabel?: string;
}

/**
 * Gráfico de tendência para sinais vitais (uma ou duas linhas) com faixa de
 * referência ao fundo. Não interpreta valores: só mostra a série e a faixa
 * configurada pelo usuário.
 */
export function VitalsChart({ series, range = null, height = 180, unit }: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);

  const validSeries = series
    .map((s) => ({
      ...s,
      points: s.points
        .filter((p) => Number.isFinite(p.at) && Number.isFinite(p.value))
        .sort((a, b) => a.at - b.at),
    }))
    .filter((s) => s.points.length > 0);

  const allTimes = validSeries.flatMap((s) => s.points.map((p) => p.at));
  const allValues = [
    ...validSeries.flatMap((s) => s.points.map((p) => p.value)),
    ...(range ? [range.min, range.max] : []),
  ];

  if (allTimes.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Sem medições no período.</Text>
      </View>
    );
  }

  const minT = Math.min(...allTimes);
  const maxT = Math.max(...allTimes);
  const spanT = Math.max(1, maxT - minT);
  const dataMin = Math.min(...allValues);
  const dataMax = Math.max(...allValues);
  const padY = Math.max(1, (dataMax - dataMin) * 0.15);
  const low = dataMin - padY;
  const high = dataMax + padY;

  const PAD_X = 18;
  const PAD_TOP = 16;
  const PAD_BOTTOM = 22;
  const plotW = Math.max(1, width - PAD_X * 2);
  const plotH = Math.max(1, height - PAD_TOP - PAD_BOTTOM);

  const x = (time: number) =>
    validSeries.reduce((acc, s) => acc + s.points.length, 0) === 1 || minT === maxT
      ? PAD_X + plotW / 2
      : PAD_X + ((time - minT) / spanT) * plotW;
  const y = (value: number) => PAD_TOP + (1 - (value - low) / Math.max(0.1, high - low)) * plotH;

  return (
    <View style={{ width: '100%' }}>
      <View style={styles.legendRow}>
        {validSeries.map((s) => (
          <View key={s.label} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: s.color }]} />
            <Text style={styles.legendText}>{s.label}</Text>
          </View>
        ))}
        {range && (
          <View style={styles.legendItem}>
            <View style={[styles.legendBand, { backgroundColor: '#16a34a22' }]} />
            <Text style={styles.legendText}>Faixa de referência</Text>
          </View>
        )}
      </View>

      <View style={{ width: '100%', height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {[0, 0.5, 1].map((ratio) => {
              const lineY = PAD_TOP + ratio * plotH;
              return (
                <Line
                  key={ratio}
                  x1={PAD_X}
                  y1={lineY}
                  x2={width - PAD_X}
                  y2={lineY}
                  stroke={colors.border}
                  strokeWidth={1}
                />
              );
            })}

            {range && (
              <>
                <Rect
                  x={PAD_X}
                  y={y(Math.max(range.max, range.min))}
                  width={plotW}
                  height={Math.max(1, Math.abs(y(range.min) - y(range.max)))}
                  fill="#16a34a"
                  opacity={0.1}
                />
                <Line x1={PAD_X} y1={y(range.max)} x2={width - PAD_X} y2={y(range.max)} stroke="#16a34a" strokeWidth={1} strokeDasharray="5 4" opacity={0.7} />
                <Line x1={PAD_X} y1={y(range.min)} x2={width - PAD_X} y2={y(range.min)} stroke="#16a34a" strokeWidth={1} strokeDasharray="5 4" opacity={0.7} />
                <SvgText x={width - PAD_X} y={y(range.max) - 4} fontSize={8.5} fill="#15803d" textAnchor="end">
                  {range.max}
                </SvgText>
                <SvgText x={width - PAD_X} y={y(range.min) + 11} fontSize={8.5} fill="#15803d" textAnchor="end">
                  {range.min}
                </SvgText>
              </>
            )}

            {validSeries.map((s) => {
              const path = s.points
                .map((p, index) => `${index === 0 ? 'M' : 'L'}${x(p.at).toFixed(1)} ${y(p.value).toFixed(1)}`)
                .join(' ');
              const last = s.points[s.points.length - 1];
              return (
                <G key={s.label}>
                  {s.points.length > 1 && (
                    <Path d={path} stroke={s.color} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  )}
                  {s.points.map((p, index) => (
                    <Circle
                      key={`${s.label}-${index}`}
                      cx={x(p.at)}
                      cy={y(p.value)}
                      r={index === s.points.length - 1 ? 4 : 2.8}
                      fill={index === s.points.length - 1 ? s.color : '#ffffff'}
                      stroke={s.color}
                      strokeWidth={2}
                    />
                  ))}
                  <SvgText
                    x={Math.min(width - 4, x(last.at) + 7)}
                    y={Math.max(12, y(last.value) - 6)}
                    fontSize={9.5}
                    fill={s.color}
                    fontWeight="700"
                    textAnchor={x(last.at) > width - 50 ? 'end' : 'start'}
                  >
                    {`${last.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ''}`}
                  </SvgText>
                </G>
              );
            })}

            <SvgText x={PAD_X} y={height - 6} fontSize={9} fill={colors.textMuted}>
              {formatDateOnly(minT)}
            </SvgText>
            {maxT !== minT && (
              <SvgText x={width - PAD_X} y={height - 6} fontSize={9} fill={colors.textMuted} textAnchor="end">
                {formatDateOnly(maxT)}
              </SvgText>
            )}
          </Svg>
        )}
      </View>
    </View>
  );
}

const styles = themed({
  emptyBox: { paddingVertical: 18, alignItems: 'center' },
  emptyText: { fontSize: typography.compact.fontSize, color: '#737373' },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginBottom: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendBand: { width: 14, height: 9, borderRadius: 3 },
  legendText: { fontSize: typography.caption.fontSize, color: '#737373', fontWeight: '600' },
});
