import { TouchableOpacity, View } from 'react-native';
import { themed, useTheme } from '@/theme';

export type BodyArea = 'abdomen' | 'thigh' | 'arm';

export interface BodySite {
  id: string;
  label: string;
  area: BodyArea;
  /** Posição em % dentro do desenho. */
  x: number;
  y: number;
}

/**
 * Os seis locais de aplicação, com nomes simples.
 * A posição é relativa ao desenho do corpo (0–100%).
 */
export const BODY_SITES: BodySite[] = [
  { id: 'abdomen_left', label: 'Abdômen esquerdo', area: 'abdomen', x: 41, y: 32 },
  { id: 'abdomen_right', label: 'Abdômen direito', area: 'abdomen', x: 59, y: 32 },
  { id: 'thigh_left', label: 'Coxa esquerda', area: 'thigh', x: 41, y: 72 },
  { id: 'thigh_right', label: 'Coxa direita', area: 'thigh', x: 59, y: 72 },
  { id: 'arm_left', label: 'Braço esquerdo', area: 'arm', x: 18, y: 34 },
  { id: 'arm_right', label: 'Braço direito', area: 'arm', x: 82, y: 34 },
];

interface Props {
  height?: number;
  selectedId?: string | null;
  recommendedId?: string | null;
  lastUsedId?: string | null;
  onSelect?: (site: BodySite) => void;
}

/**
 * Desenho simples do corpo com os pontos de aplicação.
 * O ponto sugerido fica preenchido; o último usado tem anel.
 */
export function BodySiteMap({
  height = 220,
  selectedId,
  recommendedId,
  lastUsedId,
  onSelect,
}: Props) {
  const { colors } = useTheme();
  const width = Math.round(height * 0.52);

  const dotColor = (site: BodySite) => {
    if (site.id === selectedId) return colors.primary;
    if (site.id === recommendedId) return colors.primary;
    return colors.surface;
  };

  return (
    <View
      style={[styles.body, { height, width }]}
      accessibilityRole="image"
      accessibilityLabel="Desenho do corpo com os locais de aplicação"
    >
      <View style={styles.head} />
      <View style={styles.torso} />
      <View style={styles.armLeft} />
      <View style={styles.armRight} />
      <View style={styles.legLeft} />
      <View style={styles.legRight} />

      {BODY_SITES.map((site) => {
        const isRecommended = site.id === recommendedId;
        const isSelected = site.id === selectedId;
        const isLastUsed = site.id === lastUsedId;
        const filled = isRecommended || isSelected;

        return (
          <TouchableOpacity
            key={site.id}
            activeOpacity={0.8}
            disabled={!onSelect}
            onPress={() => onSelect?.(site)}
            style={[styles.pin, { left: `${site.x}%`, top: `${site.y}%` }]}
            accessibilityRole="button"
            accessibilityLabel={`${site.label}${isRecommended ? ', local sugerido' : ''}`}
            accessibilityState={{ selected: isSelected }}
          >
            <View
              style={[
                styles.dot,
                {
                  backgroundColor: filled ? dotColor(site) : colors.surface,
                  borderColor: filled ? dotColor(site) : colors.borderStrong,
                  borderWidth: isSelected ? 3 : 2,
                },
                isLastUsed && !filled && { borderColor: colors.primaryBorder },
              ]}
            >
              {isRecommended && <View style={styles.innerDot} />}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Nome curto + área, para legenda. */
export function bodySiteLabel(site?: BodySite | null): string {
  return site ? site.label : 'Nenhum local';
}

const styles = themed({
  body: { alignSelf: 'center', position: 'relative' },
  head: {
    position: 'absolute',
    top: '2%',
    left: '37%',
    width: '26%',
    height: '15%',
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#d4d4d8',
    backgroundColor: '#fff',
  },
  torso: {
    position: 'absolute',
    top: '20%',
    left: '25%',
    width: '50%',
    height: '38%',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#d4d4d8',
    backgroundColor: '#fff',
  },
  armLeft: {
    position: 'absolute',
    top: '22%',
    left: '13%',
    width: '10%',
    height: '32%',
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#d4d4d8',
    backgroundColor: '#fff',
  },
  armRight: {
    position: 'absolute',
    top: '22%',
    right: '13%',
    width: '10%',
    height: '32%',
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#d4d4d8',
    backgroundColor: '#fff',
  },
  legLeft: {
    position: 'absolute',
    top: '60%',
    left: '30%',
    width: '18%',
    height: '36%',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#d4d4d8',
    backgroundColor: '#fff',
  },
  legRight: {
    position: 'absolute',
    top: '60%',
    right: '30%',
    width: '18%',
    height: '36%',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#d4d4d8',
    backgroundColor: '#fff',
  },
  pin: {
    position: 'absolute',
    width: 26,
    height: 26,
    marginLeft: -13,
    marginTop: -13,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
});
