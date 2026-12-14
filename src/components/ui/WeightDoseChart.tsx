import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { themed, useTheme } from '@/theme';
import { formatDateOnly, formatDose } from '@/utils/format';

interface Props {
  weights: { date: number; weight: number }[];
  doses: { date: number; dose: number }[];
  height?: number;
  weightUnit?: string;
  doseUnit?: string;
}

/**
 * Peso e doses no mesmo período, com dois eixos independentes.
 * Peso em linha cheia (azul) e dose em linha tracejada (verde).
 */
export function WeightDoseChart({
  weights,
  doses,
  height = 170,
  weightUnit = 'kg',
  doseUnit = 'mg',
}: Props) {
  useTheme();

  const validWeights = weights.filter(
    (point) => Number.isFinite(point.date) && Number.isFinite(point.weight)
  );
  const validDoses = doses.filter(
    (point) => Number.isFinite(point.date) && Number.isFinite(point.dose) && point.dose > 0
  );

  if (validWeights.length < 2 || validDoses.length === 0) return null;

  const allTimes = [...validWeights, ...validDoses].map((point) => point.date);
  const minT = Math.min(...allTimes);
  const maxT = Math.max(...allTimes);

  const weightValues = validWeights.map((point) => point.weight);
  const wMin = Math.min(...weightValues);
  const wMax = Math.max(...weightValues);
  const wPad = Math.max(0.5, (wMax - wMin) * 0.2);
  const wLow = wMin - wPad;
  const wHigh = wMax + wPad;

  const dMax = Math.max(...validDoses.map((point) => point.dose)) * 1.15;

  const W = 320;
  const H = 160;
  const PAD = 16;

  const x = (time: number) =>
    PAD + ((time - minT) / Math.max(1, maxT - minT)) * (W - PAD * 2);
  const yWeight = (value: number) =>
    H - PAD - ((value - wLow) / Math.max(0.1, wHigh - wLow)) * (H - PAD * 2);
  const yDose = (value: number) =>
    H - PAD - (value / Math.max(0.1, dMax)) * (H - PAD * 2);

  const weightPath = validWeights
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.date).toFixed(1)} ${yWeight(point.weight).toFixed(1)}`)
    .join(' ');
  const dosePath = validDoses
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.date).toFixed(1)} ${yDose(point.dose).toFixed(1)}`)
    .join(' ');

  const lastWeight = validWeights[validWeights.length - 1].weight;
  const lastDose = validDoses[validDoses.length - 1];

  return (
    <View style={styles.container}>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#3b82f6' }]} />
          <Text style={styles.legendText}>Peso ({weightUnit})</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDash, { borderColor: '#16a34a' }]} />
          <Text style={styles.legendText}>Doses ({doseUnit})</Text>
        </View>
      </View>

      <Svg width="100%" height={height} viewBox={`0 0 ${W} ${H}`}>
        {/* grade horizontal suave */}
        {[0, 0.33, 0.66, 1].map((ratio) => {
          const y = PAD + ratio * (H - PAD * 2);
          return <Line key={ratio} x1={PAD} y1={y} x2={W - PAD} y2={y} stroke="#e6ebf2" strokeWidth={1} />;
        })}

        <Path d={weightPath} stroke="#3b82f6" strokeWidth={2.5} fill="none" strokeLinecap="round" />
        <Path
          d={dosePath}
          stroke="#16a34a"
          strokeWidth={2}
          fill="none"
          strokeDasharray="5 4"
          strokeLinecap="round"
        />
        {validWeights.map((point) => (
          <Circle
            key={`w-${point.date}`}
            cx={x(point.date)}
            cy={yWeight(point.weight)}
            r={2.4}
            fill="#3b82f6"
          />
        ))}
        {validDoses.map((point) => (
          <Circle
            key={`d-${point.date}`}
            cx={x(point.date)}
            cy={yDose(point.dose)}
            r={2.8}
            fill="#16a34a"
          />
        ))}

        {/* rótulos: faixa de peso (esquerda) e dose máxima (direita) */}
        <SvgText x={PAD} y={PAD - 5} fontSize={8.5} fill="#94a3b8">
          {`${wHigh.toFixed(1)}`}
        </SvgText>
        <SvgText x={PAD} y={H - 4} fontSize={8.5} fill="#94a3b8">
          {`${wLow.toFixed(1)} ${weightUnit}`}
        </SvgText>
        <SvgText x={W - PAD} y={PAD - 5} fontSize={8.5} fill="#94a3b8" textAnchor="end">
          {`${Math.max(...validDoses.map((point) => point.dose))} ${doseUnit}`}
        </SvgText>
      </Svg>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          Peso: {formatDose(lastWeight, weightUnit)} • {formatDateOnly(validWeights[validWeights.length - 1].date)}
        </Text>
        <Text style={styles.footerText}>
          Última dose: {formatDose(lastDose.dose, doseUnit)}
        </Text>
      </View>
    </View>
  );
}

const styles = themed({
  container: { width: '100%', gap: 6 },
  legendRow: { flexDirection: 'row', gap: 16, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendDash: { width: 14, height: 0, borderTopWidth: 2, borderStyle: 'dashed' },
  legendText: { fontSize: 11, color: '#71717a', fontWeight: '600' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  footerText: { fontSize: 11, color: '#71717a' },
});
