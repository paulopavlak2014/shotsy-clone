import { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';
import { themed, useTheme } from '@/theme';
import { category, type as typography } from '@/theme/tokens';
import { formatDateOnly } from '@/utils/format';
import { movingAverage } from '@/utils/weight';

interface WeightPoint {
  measuredAt: number;
  weight: number;
}

interface Props {
  entries: WeightPoint[];
  height?: number;
  goal?: number | null;
  unit?: string;
  color?: string;
}

/**
 * Evolução do peso em linha: média móvel (3 pontos), meta como linha de
 * referência e toque em um ponto para ver data + peso.
 */
export function WeightTrendChart({
  entries,
  height = 190,
  goal = null,
  unit = 'kg',
  color = category.weight,
}: Props) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const points = useMemo(
    () =>
      entries
        .filter((entry) => Number.isFinite(entry.measuredAt) && Number.isFinite(entry.weight))
        .sort((a, b) => a.measuredAt - b.measuredAt),
    [entries]
  );
  const [selected, setSelected] = useState<number | null>(null);

  if (points.length === 0) return null;

  const activeIndex = selected ?? points.length - 1;
  const values = points.map((point) => point.weight);
  const average = movingAverage(values, 3);
  const minT = points[0].measuredAt;
  const maxT = points[points.length - 1].measuredAt;
  const spanT = Math.max(1, maxT - minT);

  const allValues = [...values, ...(goal != null ? [goal] : [])];
  const dataMin = Math.min(...allValues);
  const dataMax = Math.max(...allValues);
  const pad = Math.max(0.6, (dataMax - dataMin) * 0.18);
  const low = dataMin - pad;
  const high = dataMax + pad;

  const PAD_X = 14;
  const PAD_TOP = 26;
  const PAD_BOTTOM = 22;
  const plotW = Math.max(1, width - PAD_X * 2);
  const plotH = Math.max(1, height - PAD_TOP - PAD_BOTTOM);

  const x = (time: number) =>
    points.length === 1 ? PAD_X + plotW / 2 : PAD_X + ((time - minT) / spanT) * plotW;
  const y = (weight: number) => PAD_TOP + (1 - (weight - low) / Math.max(0.1, high - low)) * plotH;

  const linePath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.measuredAt).toFixed(1)} ${y(point.weight).toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${x(points[points.length - 1].measuredAt).toFixed(1)} ${height - PAD_BOTTOM} L ${x(points[0].measuredAt).toFixed(1)} ${height - PAD_BOTTOM} Z`
      : '';
  const avgPath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.measuredAt).toFixed(1)} ${y(average[index]).toFixed(1)}`)
    .join(' ');

  const active = points[Math.max(0, Math.min(points.length - 1, activeIndex))];
  const activeValue = active.weight;
  const tooltipW = 92;
  const tooltipX = Math.min(Math.max(4, x(active.measuredAt) - tooltipW / 2), Math.max(4, width - tooltipW - 4));

  return (
    <View style={{ width: '100%' }}>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendLine, { backgroundColor: color }]} />
          <Text style={styles.legendText}>Peso</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDash, { borderColor: colors.textMuted }]} />
          <Text style={styles.legendText}>Média móvel</Text>
        </View>
        {goal != null && (
          <View style={styles.legendItem}>
            <View style={[styles.legendDash, { borderColor: category.dose }]} />
            <Text style={styles.legendText}>Meta</Text>
          </View>
        )}
      </View>

      <View
        style={{ width: '100%', height }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0 && (
          <Pressable
            onPress={(event) => {
              const locationX = event.nativeEvent.locationX;
              if (!Number.isFinite(locationX) || points.length < 2) return;
              const ratio = Math.max(0, Math.min(1, (locationX - PAD_X) / plotW));
              const time = minT + ratio * spanT;
              let best = 0;
              let bestDiff = Infinity;
              points.forEach((point, index) => {
                const diff = Math.abs(point.measuredAt - time);
                if (diff < bestDiff) {
                  bestDiff = diff;
                  best = index;
                }
              });
              setSelected(best);
            }}
            accessibilityRole="button"
            accessibilityLabel="Toque no gráfico para ver o peso de um dia"
          >
            <Svg width={width} height={height}>
              <Defs>
                <LinearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={color} stopOpacity={0.18} />
                  <Stop offset="1" stopColor={color} stopOpacity={0} />
                </LinearGradient>
              </Defs>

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

              {goal != null && goal >= low && goal <= high && (
                <Line
                  x1={PAD_X}
                  y1={y(goal)}
                  x2={width - PAD_X}
                  y2={y(goal)}
                  stroke={category.dose}
                  strokeWidth={1.5}
                  strokeDasharray="6 5"
                />
              )}

              {areaPath ? <Path d={areaPath} fill="url(#weightFill)" /> : null}
              {points.length > 1 && (
                <>
                  <Path d={linePath} stroke={color} strokeWidth={2.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  <Path d={avgPath} stroke={colors.textMuted} strokeWidth={1.4} strokeDasharray="4 4" fill="none" />
                </>
              )}

              {points.map((point, index) => (
                <Circle
                  key={`pt-${point.measuredAt}-${index}`}
                  cx={x(point.measuredAt)}
                  cy={y(point.weight)}
                  r={index === Math.min(points.length - 1, activeIndex) ? 4.5 : 3}
                  fill={index === Math.min(points.length - 1, activeIndex) ? color : '#ffffff'}
                  stroke={color}
                  strokeWidth={2}
                />
              ))}

              <Line
                x1={x(active.measuredAt)}
                y1={y(activeValue)}
                x2={x(active.measuredAt)}
                y2={height - PAD_BOTTOM}
                stroke={color}
                strokeOpacity={0.25}
                strokeWidth={1.5}
                strokeDasharray="3 4"
              />

              <SvgText x={PAD_X} y={PAD_TOP - 8} fontSize={9} fill={colors.textMuted}>
                {`${high.toFixed(1)} ${unit}`}
              </SvgText>
              <SvgText x={width - PAD_X} y={height - 6} fontSize={9} fill={colors.textMuted} textAnchor="end">
                {`${low.toFixed(1)} ${unit}`}
              </SvgText>

              <Rect x={tooltipX} y={2} width={tooltipW} height={30} rx={9} fill={colors.text} opacity={0.94} />
              <SvgText x={tooltipX + tooltipW / 2} y={14} fontSize={8.5} fill="#ffffff" textAnchor="middle" opacity={0.8}>
                {formatDateOnly(active.measuredAt).slice(0, 5)}
              </SvgText>
              <SvgText x={tooltipX + tooltipW / 2} y={26} fontSize={10.5} fill="#ffffff" textAnchor="middle" fontWeight="700">
                {`${activeValue.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${unit}`}
              </SvgText>
            </Svg>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = themed({
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginBottom: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendLine: { width: 14, height: 3, borderRadius: 2 },
  legendDash: { width: 14, height: 0, borderTopWidth: 2, borderStyle: 'dashed' },
  legendText: { fontSize: typography.caption.fontSize, color: '#737373', fontWeight: '600' },
});
