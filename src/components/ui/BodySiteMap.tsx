import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useTheme } from '@/theme';
import { BODY_PATH, HEAD_PATH } from './bodySilhouette';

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
  { id: 'abdomen_left', label: 'Abdômen esquerdo', area: 'abdomen', cx: 86, cy: 136 },
  { id: 'abdomen_right', label: 'Abdômen direito', area: 'abdomen', cx: 114, cy: 136 },
  { id: 'thigh_left', label: 'Coxa esquerda', area: 'thigh', cx: 82, cy: 214 },
  { id: 'thigh_right', label: 'Coxa direita', area: 'thigh', cx: 118, cy: 214 },
  { id: 'arm_left', label: 'Braço esquerdo', area: 'arm', cx: 49, cy: 118 },
  { id: 'arm_right', label: 'Braço direito', area: 'arm', cx: 151, cy: 118 },
];

interface Props {
  height?: number;
  selectedId?: string | null;
  recommendedId?: string | null;
  lastUsedId?: string | null;
  onSelect?: (site: BodySite) => void;
}

/**
 * Silhueta humana frontal com os pontos de aplicação.
 *
 * O desenho é uma silhueta anatômica em domínio público (ver
 * `bodySilhouette.ts`), sem contorno, na cor da superfície — discreta e
 * legível nos temas claro e escuro.
 */
export function BodySiteMap({
  height = 220,
  selectedId,
  recommendedId,
  lastUsedId,
  onSelect,
}: Props) {
  const { colors, isDark } = useTheme();
  const width = Math.round(height * 0.56);

  const body = isDark ? '#2a3441' : '#dfe6ef';
  const detail = isDark ? '#415064' : '#c2ccda';

  return (
    <View style={{ alignSelf: 'center' }}>
      <Svg width={width} height={height} viewBox="0 0 200 360">
        {/* silhueta: escala uniforme e centralizada no viewBox */}
        <G transform="translate(16.5 0) scale(1.131)">
          <G transform="translate(-5 -20.526)">
            <Path d={BODY_PATH} fill={body} />
            <Path d={HEAD_PATH} fill={body} />
          </G>
        </G>

        {/* umbigo: referência do abdômen */}
        <Circle cx={100} cy={136} r={2.2} fill={detail} />

        {BODY_SITES.map((site) => {
          const isRecommended = site.id === recommendedId;
          const isSelected = site.id === selectedId;
          const isLastUsed = site.id === lastUsedId;
          const filled = isRecommended || isSelected;

          return (
            <G key={site.id} onPress={() => onSelect?.(site)}>
              {/* halo branco recorta o ponto do corpo */}
              <Circle
                cx={site.cx}
                cy={site.cy}
                r={isRecommended ? 13 : 11}
                fill={colors.surface}
                onPress={() => onSelect?.(site)}
              />
              <Circle
                cx={site.cx}
                cy={site.cy}
                r={isRecommended ? 10 : 8.5}
                fill={filled ? colors.primary : isLastUsed ? colors.primarySoft : colors.surface}
                stroke={filled || isLastUsed ? colors.primary : colors.textMuted}
                strokeWidth={isSelected ? 3.2 : 2}
                onPress={() => onSelect?.(site)}
              />
              {isRecommended && (
                <Circle
                  cx={site.cx}
                  cy={site.cy}
                  r={3}
                  fill={colors.surface}
                  onPress={() => onSelect?.(site)}
                />
              )}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

/** Nome do local para legenda. */
export function bodySiteLabel(site?: BodySite | null): string {
  return site ? site.label : 'Nenhum local';
}
