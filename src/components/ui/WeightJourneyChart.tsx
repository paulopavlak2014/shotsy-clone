import { View, Text } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { themed, useTheme } from '@/theme';
import { formatDateOnly, formatDose } from '@/utils/format';

interface WeightPoint {
  date: number;
  weight: number;
}

interface DosePoint {
  date: number;
  dose: number;
}

interface Props {
  weights: WeightPoint[];
  doses: DosePoint[];
  height?: number;
  weightUnit?: string;
  doseUnit?: string;
  /** Meta de peso: desenha uma linha tracejada. */
  goal?: number | null;
}

/** Paleta das faixas de dose (uma cor por dose distinta). */
const DOSE_COLORS = ['#14b8a6', '#a855f7', '#3b82f6', '#f97316', '#ec4899', '#eab308', '#10b981'];

/**
 * Jornada de peso + doses no estilo "Results": a linha do peso muda de cor a
 * cada faixa de dose e recebe uma etiqueta com a dose vigente. A meta aparece
 * como linha tracejada e o ponto atual é destacado.
 */
export function WeightJourneyChart({
  weights,
  doses,
  height = 210,
  weightUnit = 'kg',
  doseUnit = 'mg',
  goal = null,
}: Props) {
  useTheme();

  const validWeights = weights
    .filter((point) => Number.isFinite(point.date) && Number.isFinite(point.weight) && point.weight > 0)
    .sort((a, b) => a.date - b.date);
  const validDoses = doses
    .filter((point) => Number.isFinite(point.date) && Number.isFinite(point.dose) && point.dose > 0)
    .sort((a, b) => a.date - b.date);

  if (validWeights.length === 0) return null;

  const allTimes = [...validWeights, ...validDoses].map((point) => point.date);
  const minT = Math.min(...allTimes);
  const maxT = Math.max(...allTimes);
  const spanT = Math.max(1, maxT - minT);

  const values = validWeights.map((point) => point.weight);
  const wMin = Math.min(...values, goal ?? Infinity);
  const wMax = Math.max(...values, goal ?? -Infinity);
  const pad = Math.max(0.6, (wMax - wMin) * 0.18);
  const low = wMin - pad;
  const high = wMax + pad;

  const W = 340;
  const H = height;
  const PAD_X = 16;
  const PAD_TOP = 26;
  const PAD_BOTTOM = 26;

  const x = (time: number) => PAD_X + ((time - minT) / spanT) * (W - PAD_X * 2);
  const y = (weight: number) => PAD_TOP + (1 - (weight - low) / Math.max(0.1, high - low)) * (H - PAD_TOP - PAD_BOTTOM);

  const distinctDoses = Array.from(new Set(validDoses.map((dose) => dose.dose))).sort((a, b) => a - b);
  const colorFor = (dose: number) =>
    DOSE_COLORS[Math.max(0, distinctDoses.indexOf(dose)) % DOSE_COLORS.length];

  const doseAt = (time: number): DosePoint | null => {
    let current: DosePoint | null = null;
    for (const dose of validDoses) {
      if (dose.date <= time) current = dose;
      else break;
    }
    return current;
  };

  // Segmenta a linha do peso pelas faixas de dose.
  const segments: { color: string; points: WeightPoint[] }[] = [];
  validWeights.forEach((point, index) => {
    const dose = doseAt(point.date);
    const color = dose ? colorFor(dose.dose) : '#9ca3af';
    const last = segments[segments.length - 1];
    if (last && last.color === color) {
      last.points.push(point);
      return;
    }
    // A faixa nova come?a no ponto anterior para n?o abrir buraco na linha
    // quando a dose muda entre duas medi??es.
    const previous = index > 0 ? validWeights[index - 1] : null;
    segments.push({ color, points: previous ? [previous, point] : [point] });
  });

  const pathFor = (points: WeightPoint[]) =>
    points
      .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.date).toFixed(1)} ${y(point.weight).toFixed(1)}`)
      .join(' ');

  const lastWeight = validWeights[validWeights.length - 1];
  const monthLabels = buildMonthLabels(minT, maxT);
  const doseLabels = validDoses.filter((dose, index, list) => index === 0 || list[index - 1].dose !== dose.dose);

  return (
    <View style={styles.container}>
      <View style={styles.legendRow}>
        {distinctDoses.slice(-4).map((dose) => (
          <View key={dose} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colorFor(dose) }]} />
            <Text style={styles.legendText}>
              {formatDose(dose, doseUnit)}
            </Text>
          </View>
        ))}
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#9ca3af' }]} />
          <Text style={styles.legendText}>Sem dose</Text>
        </View>
      </View>

      <Svg width="100%" height={height} viewBox={`0 0 ${W} ${H}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const lineY = PAD_TOP + ratio * (H - PAD_TOP - PAD_BOTTOM);
          return <Line key={ratio} x1={PAD_X} y1={lineY} x2={W - PAD_X} y2={lineY} stroke="#ececec" strokeWidth={1} />;
        })}

        {goal != null && goal >= low && goal <= high && (
          <>
            <Line
              x1={PAD_X}
              y1={y(goal)}
              x2={W - PAD_X}
              y2={y(goal)}
              stroke="#16a34a"
              strokeWidth={1.5}
              strokeDasharray="6 5"
              strokeOpacity={0.7}
            />
            <SvgText x={W - PAD_X} y={y(goal) - 4} fontSize={8.5} fill="#15803d" textAnchor="end" fontWeight="600">
              meta {formatDose(goal, weightUnit)}
            </SvgText>
          </>
        )}

        {segments.map((segment, index) =>
          segment.points.length > 1 ? (
            <Path
              key={`seg-${index}`}
              d={pathFor(segment.points)}
              stroke={segment.color}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ) : null
        )}

        {validWeights.map((point) => {
          const dose = doseAt(point.date);
          return (
            <Circle
              key={`w-${point.date}`}
              cx={x(point.date)}
              cy={y(point.weight)}
              r={3}
              fill="#ffffff"
              stroke={dose ? colorFor(dose.dose) : '#9ca3af'}
              strokeWidth={2}
            />
          );
        })}

        {doseLabels.slice(0, 4).map((dose) => {
          const weightPoint = [...validWeights].reverse().find((point) => point.date >= dose.date) ?? lastWeight;
          const labelX = Math.min(W - 44, Math.max(36, x(dose.date)));
          const labelY = Math.max(14, y(weightPoint.weight) - 16);
          return (
            <G key={`dose-label-${dose.date}`}>
              <Rect
                x={labelX - 24}
                y={labelY - 12}
                width={48}
                height={17}
                rx={8.5}
                fill={colorFor(dose.dose)}
              />
              <SvgText x={labelX} y={labelY} fontSize={9} fill="#ffffff" textAnchor="middle" fontWeight="700">
                {formatDose(dose.dose, doseUnit)}
              </SvgText>
            </G>
          );
        })}

        <Line
          x1={x(lastWeight.date)}
          y1={y(lastWeight.weight)}
          x2={x(lastWeight.date)}
          y2={H - PAD_BOTTOM}
          stroke="#171717"
          strokeOpacity={0.15}
          strokeDasharray="3 4"
        />
        <Circle cx={x(lastWeight.date)} cy={y(lastWeight.weight)} r={6} fill="#171717" />
        <Circle cx={x(lastWeight.date)} cy={y(lastWeight.weight)} r={2.4} fill="#ffffff" />

        <SvgText x={W - PAD_X} y={PAD_TOP - 6} fontSize={8.5} fill="#9ca3af" textAnchor="end">
          {`${high.toFixed(1)} ${weightUnit}`}
        </SvgText>
        <SvgText x={W - PAD_X} y={H - PAD_BOTTOM + 10} fontSize={8.5} fill="#9ca3af" textAnchor="end">
          {`${low.toFixed(1)} ${weightUnit}`}
        </SvgText>
        {monthLabels.map((label) => (
          <SvgText
            key={label.key}
            x={x(label.time)}
            y={H - 8}
            fontSize={8.5}
            fill="#9ca3af"
            textAnchor={label.anchor}
          >
            {label.label}
          </SvgText>
        ))}
      </Svg>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          {formatDose(lastWeight.weight, weightUnit)} · {formatDateOnly(lastWeight.date)}
        </Text>
        {validDoses.length > 0 && (
          <Text style={styles.footerText}>
            Última dose: {formatDose(validDoses[validDoses.length - 1].dose, doseUnit)}
          </Text>
        )}
      </View>
    </View>
  );
}

function buildMonthLabels(minT: number, maxT: number) {
  const start = new Date(minT);
  const end = new Date(maxT);
  const labels: { key: string; time: number; label: string; anchor: 'start' | 'middle' | 'end' }[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  const step = months > 8 ? 3 : months > 4 ? 2 : 1;

  for (let index = 0; index <= months; index += step) {
    const date = new Date(cursor.getFullYear(), cursor.getMonth() + index, 1);
    if (date.getTime() < minT || date.getTime() > maxT) continue;
    labels.push({
      key: `${date.getFullYear()}-${date.getMonth()}`,
      time: date.getTime(),
      label: date.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
      anchor: index === 0 ? 'start' : 'middle',
    });
  }
  return labels;
}

const styles = themed({
  container: { width: '100%', gap: 8 },
  legendRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, color: '#737373', fontWeight: '600' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  footerText: { fontSize: 11.5, color: '#737373' },
});
