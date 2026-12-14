/**
 * Tokens de design do Shotsy.
 *
 * Escala única de espaçamento, tipografia, raios e elevação. Usar os tokens em
 * vez de números soltos mantém as telas consistentes e facilita ajustar o
 * acabamento visual em um só lugar.
 */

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
} as const;

/** Raio das bordas. */
export const radius = {
  sm: 8,
  md: 10,
  lg: 12,
  xl: 16,
  '2xl': 20,
  pill: 999,
} as const;

/** Tamanhos de ícone (usar em vez de números soltos). */
export const iconSize = {
  xs: 14,
  sm: 16,
  md: 18,
  lg: 22,
  xl: 26,
  '2xl': 32,
  '3xl': 44,
  '4xl': 52,
} as const;

/** Tamanhos de fonte e altura de linha. */
export const type = {
  caption: { fontSize: 11, lineHeight: 15 },
  small: { fontSize: 12, lineHeight: 17 },
  body: { fontSize: 14, lineHeight: 20 },
  bodyStrong: { fontSize: 15, lineHeight: 21 },
  subtitle: { fontSize: 16, lineHeight: 22 },
  title: { fontSize: 18, lineHeight: 25 },
  headline: { fontSize: 20, lineHeight: 27 },
  display: { fontSize: 24, lineHeight: 31 },
  big: { fontSize: 28, lineHeight: 35 },
} as const;

/** Pesos de fonte disponíveis (RN no Android só garante alguns). */
export const weight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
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
  fast: 120,
  normal: 220,
  slow: 320,
} as const;
