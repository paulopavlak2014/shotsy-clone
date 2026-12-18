import { Text } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { themed, useTheme } from '@/theme';

interface BrandMarkProps {
  height?: number;
  width?: number;
}

/**
 * Símbolo VITRACK: "V" em fita (verde-água → azul), pessoa em movimento e
 * barras crescentes. Vetor próprio a partir da referência da marca.
 */
export function BrandMark({ height = 40, width }: BrandMarkProps) {
  const w = width ?? Math.round((height * 460) / 300);
  return (
    <Svg width={w} height={height} viewBox="0 0 460 300" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id="vt-v-grad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#17D2B0" />
          <Stop offset="0.32" stopColor="#0EA5DE" />
          <Stop offset="0.64" stopColor="#0B6BE6" />
          <Stop offset="1" stopColor="#1E90FF" />
        </LinearGradient>
        <LinearGradient id="vt-fig-grad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#49B4FF" />
          <Stop offset="0.55" stopColor="#1E90FF" />
          <Stop offset="1" stopColor="#0B5ED7" />
        </LinearGradient>
        <LinearGradient id="vt-bar-grad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#2BE3A9" />
          <Stop offset="1" stopColor="#00B283" />
        </LinearGradient>
      </Defs>
      <Path
        d="M16 38C32 32 62 32 86 38C92 39 96 44 100 51L174 206C180 218 190 224 200 214C232 180 282 136 342 100C346 98 350 100 352 105L362 138C364 144 360 148 354 152C302 184 256 228 214 270C202 283 186 290 170 288C154 286 140 276 132 260L42 84C34 68 24 50 16 38Z"
        fill="url(#vt-v-grad)"
      />
      <Circle cx="336" cy="58" r="21" fill="url(#vt-fig-grad)" />
      <Path d="M350 94C370 70 398 44 428 22C436 16 444 24 438 34C412 60 386 88 368 118Z" fill="url(#vt-fig-grad)" />
      <Path d="M326 82C308 70 286 64 262 72C252 76 252 88 262 90C284 86 302 92 316 104Z" fill="url(#vt-fig-grad)" />
      <Path
        d="M320 76C344 76 368 100 372 134C376 162 364 188 342 200C324 210 302 202 300 186C298 176 306 168 316 162C332 152 338 132 330 114C324 100 314 90 320 76Z"
        fill="url(#vt-fig-grad)"
      />
      <Rect x="326" y="226" width="26" height="58" rx="11" fill="url(#vt-bar-grad)" />
      <Rect x="366" y="188" width="26" height="96" rx="11" fill="url(#vt-bar-grad)" />
      <Rect x="406" y="146" width="26" height="138" rx="11" fill="url(#vt-bar-grad)" />
      <Path d="M196 282C234 288 270 278 298 260C274 284 236 300 196 296Z" fill="url(#vt-v-grad)" opacity={0.9} />
    </Svg>
  );
}

interface BrandWordmarkProps {
  size?: number;
}

/** Wordmark "VITRACK" na tipografia da marca. */
export function BrandWordmark({ size = 17 }: BrandWordmarkProps) {
  const { colors, isDark } = useTheme();
  return (
    <Text style={[styles.wordmark, { fontSize: size, color: colors.text }]} accessibilityRole="header">
      VIT
      <Text style={{ color: isDark ? colors.primaryBright : '#1b6fd6' }}>RACK</Text>
    </Text>
  );
}

const styles = themed({
  wordmark: {
    fontWeight: '900',
    letterSpacing: -0.4,
  },
});
