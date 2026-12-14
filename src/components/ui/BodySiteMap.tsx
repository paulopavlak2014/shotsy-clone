import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useTheme } from '@/theme';

export type BodyArea = 'abdomen' | 'thigh' | 'arm';

export interface BodySite {
  id: string;
  label: string;
  area: BodyArea;
  /** Coordenadas no desenho (viewBox 200×360). */
  cx: number;
  cy: number;
}

/**
 * Seis locais de aplicação, com nomes simples.
 * Abdômen fica ao lado do umbigo (não no peito).
 */
export const BODY_SITES: BodySite[] = [
  { id: 'abdomen_left', label: 'Abdômen esquerdo', area: 'abdomen', cx: 88, cy: 156 },
  { id: 'abdomen_right', label: 'Abdômen direito', area: 'abdomen', cx: 112, cy: 156 },
  { id: 'thigh_left', label: 'Coxa esquerda', area: 'thigh', cx: 86, cy: 262 },
  { id: 'thigh_right', label: 'Coxa direita', area: 'thigh', cx: 114, cy: 262 },
  { id: 'arm_left', label: 'Braço esquerdo', area: 'arm', cx: 52, cy: 140 },
  { id: 'arm_right', label: 'Braço direito', area: 'arm', cx: 148, cy: 140 },
];

interface Props {
  height?: number;
  selectedId?: string | null;
  recommendedId?: string | null;
  lastUsedId?: string | null;
  onSelect?: (site: BodySite) => void;
}

/**
 * Corpo inteiro em linha única (SVG), com os pontos de aplicação.
 * O sugerido fica preenchido; o último usado tem anel.
 */
export function BodySiteMap({
  height = 220,
  selectedId,
  recommendedId,
  lastUsedId,
  onSelect,
}: Props) {
  const { colors } = useTheme();
  const width = Math.round(height * 0.56);
  const line = '#c7ccd4';

  const body = [
    // pescoço
    'M100 56 L100 70',
    // tronco (ombros até o quadril)
    'M64 80 C70 116 74 168 80 206 C88 214 112 214 120 206 C126 168 130 116 136 80 Z',
    // braço esquerdo
    'M66 82 C60 112 54 152 49 198 L61 200 C66 160 68 120 72 90',
    // braço direito
    'M134 82 C140 112 146 152 151 198 L139 200 C134 160 132 120 128 90',
    // perna esquerda
    'M82 208 C80 250 80 292 80 330 L95 330 C95 292 96 250 98 212',
    // perna direita
    'M118 208 C120 250 120 292 120 330 L105 330 C105 292 104 250 102 212',
    // pés
    'M78 330 L97 330',
    'M103 330 L122 330',
  ].join(' ');

  return (
    <View style={{ alignSelf: 'center' }}>
      <Svg width={width} height={height} viewBox="0 0 200 360">
        {/* cabeça */}
        <Circle cx={100} cy={34} r={22} stroke={line} strokeWidth={3} fill="none" />
        {/* corpo */}
        <Path
          d={body}
          stroke={line}
          strokeWidth={3}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* umbigo (referência visual para o abdômen) */}
        <Circle cx={100} cy={156} r={2.5} fill={line} />

        {BODY_SITES.map((site) => {
          const isRecommended = site.id === recommendedId;
          const isSelected = site.id === selectedId;
          const isLastUsed = site.id === lastUsedId;
          const filled = isRecommended || isSelected;

          return (
            <G key={site.id} onPress={() => onSelect?.(site)}>
              <Circle
                cx={site.cx}
                cy={site.cy}
                r={9}
                fill={filled ? colors.primary : isLastUsed ? colors.primarySoft : colors.surface}
                stroke={filled || isLastUsed ? colors.primary : line}
                strokeWidth={isSelected ? 3.5 : 2.5}
                onPress={() => onSelect?.(site)}
              />
              {isRecommended && (
                <Circle cx={site.cx} cy={site.cy} r={3} fill="#fff" onPress={() => onSelect?.(site)} />
              )}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

/** Nome do local par(a) legenda. */
export function bodySiteLabel(site?: BodySite | null): string {
  return site ? site.label : 'Nenhum local';
}
