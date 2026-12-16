/**
 * Tokens de design do Shotsy.
 *
 * Fonte única de verdade visual: cores, escala tipográfica, espaçamento,
 * raios, elevação e movimento. Componentes e telas devem referenciar estes
 * valores em vez de espalhar números e cores soltos.
 */

/** Paleta base (light). O dark mode fica em src/theme/index.tsx. */
export const palette = {
  white: '#ffffff',
  bg: '#ffffff',
  card: '#f5f5f5',
  cardAlt: '#efefef',
  cardPressed: '#e8e8e8',
  border: '#ececec',
  borderStrong: '#d4d4d4',
  text: '#171717',
  textSecondary: '#404040',
  textBody: '#525252',
  textMuted: '#6b6b6b',
  textFaint: '#a3a3a3',
  brand: '#0369a1',
  brandBright: '#0284c7',
  brandLight: '#7dd3fc',
  brandSoft: '#e0f2fe',
  brandBorder: '#bae6fd',
  danger: '#dc2626',
  dangerSoft: '#fef2f2',
  warning: '#d97706',
  warningSoft: '#fff7ed',
  info: '#2563eb',
  infoSoft: '#eff6ff',
} as const;

/**
 * Cores semânticas por categoria de dado.
 *
 * `category` é o tom vivo usado em gráficos, barras e preenchimentos.
 * `categoryInk` é o tom escuro (contraste AA) para ícones, pílulas e textos
 * coloridos. `categoryTint`/`categoryTintDark` são os fundos pastéis dos cards.
 */
export const category = {
  dose: '#0284c7',
  weight: '#3b82f6',
  effect: '#f97316',
  mood: '#d946ef',
  pressure: '#8b5cf6',
  glucose: '#f59e0b',
  goal: '#a855f7',
  diary: '#0ea5e9',
  stock: '#10b981',
  money: '#059669',
  calendar: '#6366f1',
  alert: '#ef4444',
} as const;

export const categoryInk = {
  dose: '#0369a1',
  weight: '#1d4ed8',
  effect: '#c2410c',
  mood: '#a21caf',
  pressure: '#6d28d9',
  glucose: '#b45309',
  goal: '#7e22ce',
  diary: '#0e7490',
  stock: '#047857',
  money: '#047857',
  calendar: '#4338ca',
  alert: '#b91c1c',
} as const;

/** Fundos pastéis (tema claro) para cards coloridos por categoria. */
export const categoryTint = {
  dose: '#e0f2fe',
  weight: '#dbeafe',
  effect: '#ffedd5',
  mood: '#fae8ff',
  pressure: '#ede9fe',
  glucose: '#fef3c7',
  goal: '#f3e8ff',
  diary: '#cffafe',
  stock: '#d1fae5',
  money: '#dcfce7',
  calendar: '#e0e7ff',
  alert: '#fee2e2',
} as const;

/** Fundos pastéis (tema escuro) para cards coloridos por categoria. */
export const categoryTintDark = {
  dose: '#0c2a3d',
  weight: '#10233f',
  effect: '#3a1f0b',
  mood: '#33163a',
  pressure: '#241c44',
  glucose: '#3a2a07',
  goal: '#2c1845',
  diary: '#0b2c36',
  stock: '#0b2e22',
  money: '#0c2f1f',
  calendar: '#1c2147',
  alert: '#3a1416',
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
