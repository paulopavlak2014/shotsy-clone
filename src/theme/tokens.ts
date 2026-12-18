/**
 * Tokens de design do VITRACK.
 *
 * Fonte única de verdade visual: cores, escala tipográfica, espaçamento,
 * raios, elevação e movimento. Componentes e telas devem referenciar estes
 * valores em vez de espalhar números e cores soltos.
 */

/** Paleta base (light). O dark mode fica em src/theme/index.tsx. */
export const palette = {
  white: '#ffffff',
  bg: '#f4f5f7',
  card: '#f5f5f5',
  cardAlt: '#efefef',
  cardPressed: '#e8e8e8',
  border: '#e6e9ee',
  borderStrong: '#cfd6df',
  text: '#14243b',
  textSecondary: '#344862',
  textBody: '#52657e',
  textMuted: '#5c6b7f',
  textFaint: '#8b98aa',
  brand: '#1a6cd3',
  brandBright: '#2e86eb',
  brandLight: '#a8d2ff',
  brandSoft: '#eaf3ff',
  brandBorder: '#cfe2fb',
  danger: '#c6313f',
  dangerSoft: '#fff0f1',
  warning: '#d07a10',
  warningSoft: '#fff4e5',
  info: '#2e86eb',
  infoSoft: '#eaf3ff',
} as const;

/**
 * Cores semânticas por categoria de dado.
 *
 * `category` é o tom vivo usado em gráficos, barras e preenchimentos.
 * `categoryInk` é o tom escuro (contraste AA) para ícones, pílulas e textos
 * coloridos. `categoryTint`/`categoryTintDark` são os fundos pastéis dos cards.
 */
export const category = {
  dose: '#2e86eb',
  weight: '#3b8ff0',
  effect: '#f59a22',
  mood: '#8056dd',
  pressure: '#7f5cf0',
  glucose: '#e58b1b',
  goal: '#8056dd',
  diary: '#2e86eb',
  stock: '#00b287',
  money: '#00a985',
  calendar: '#5b7cf0',
  alert: '#d74955',
} as const;

export const categoryInk = {
  dose: '#1a6cd3',
  weight: '#1a6cd3',
  effect: '#a35c08',
  mood: '#6640c4',
  pressure: '#5d3bc9',
  glucose: '#a35c08',
  goal: '#6640c4',
  diary: '#1a6cd3',
  stock: '#007c62',
  money: '#007a63',
  calendar: '#3753c4',
  alert: '#b32633',
} as const;

/** Fundos pastéis (tema claro) para cards e ícones por categoria. */
export const categoryTint = {
  dose: '#eaf3ff',
  weight: '#e9f2ff',
  effect: '#fff4e5',
  mood: '#f1edfc',
  pressure: '#f1edfc',
  glucose: '#fff4e5',
  goal: '#f1edfc',
  diary: '#eaf3ff',
  stock: '#e8f7f2',
  money: '#e8f7f2',
  calendar: '#edf0ff',
  alert: '#fff0f1',
} as const;

/** Fundos pastéis (tema escuro) para cards coloridos por categoria. */
export const categoryTintDark = {
  dose: '#0f2542',
  weight: '#0f2542',
  effect: '#3a2410',
  mood: '#271c47',
  pressure: '#221a45',
  glucose: '#3a2610',
  goal: '#251a42',
  diary: '#0f2542',
  stock: '#0b3027',
  money: '#0b2e24',
  calendar: '#161d45',
  alert: '#3a171c',
} as const;

export type CategoryTone = keyof typeof category;

/** Cor de fundo suave (12%) para o ícone de uma categoria. */
export function categorySoft(tone: CategoryTone): string {
  return `${category[tone]}1f`;
}

/** Fundo pastel do card conforme categoria e tema. */
export function categoryTintFor(tone: CategoryTone, isDark: boolean): string {
  return (isDark ? categoryTintDark : categoryTint)[tone];
}

/** Escala de espaçamento (múltiplos de 4). */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 48,
  '6xl': 64,
} as const;

/** Raio das bordas. */
export const radius = {
  sm: 8,
  md: 10,
  lg: 12,
  xl: 16,
  '2xl': 20,
  card: 22,
  '3xl': 24,
  pill: 999,
} as const;

/** Tamanhos de ícone (usar em vez de números soltos). */
export const iconSize = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 22,
  xl: 24,
  '2xl': 32,
  '3xl': 44,
  '4xl': 52,
} as const;

/** Tamanhos de fonte e altura de linha. */
export const type = {
  caption: { fontSize: 11, lineHeight: 15 },
  small: { fontSize: 12, lineHeight: 17 },
  compact: { fontSize: 13, lineHeight: 19 },
  body: { fontSize: 14, lineHeight: 20 },
  bodyStrong: { fontSize: 15, lineHeight: 21 },
  subtitle: { fontSize: 16, lineHeight: 22 },
  title: { fontSize: 18, lineHeight: 25 },
  headline: { fontSize: 20, lineHeight: 27 },
  display: { fontSize: 24, lineHeight: 31 },
  big: { fontSize: 28, lineHeight: 35 },
  metric: { fontSize: 32, lineHeight: 36, letterSpacing: -0.8 },
  unit: { fontSize: 14, lineHeight: 18 },
  pageTitle: { fontSize: 28, lineHeight: 34, letterSpacing: -0.5 },
  sectionTitle: { fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
} as const;

/** Pesos de fonte disponíveis (RN no Android só garante alguns). */
export const weight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
} as const;

/** Elevação: sombra suave para cartões e botões. */
export const elevation = {
  none: {},
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  raised: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  floating: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 8,
  },
} as const;

/** Duração das transições (ms). */
export const duration = {
  fast: 150,
  normal: 220,
  slow: 320,
  ring: 600,
} as const;

/** Curvas de animação (usar com Easing.bezier quando animado em JS). */
export const easing = {
  out: [0.16, 1, 0.3, 1] as const,
  micro: [0, 0, 0.2, 1] as const,
};

/** Breakpoints usados pelo WebShell e pelas telas. */
export const breakpoint = {
  tablet: 600,
  desktop: 960,
  wide: 1280,
} as const;
