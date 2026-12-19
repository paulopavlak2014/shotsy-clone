import type { WidgetThemeMode } from '@/utils/widgetData';

/**
 * Paleta dos widgets Android espelhando os tokens do tema do app
 * (claro/escuro). O modo é resolvido por `resolveWidgetTheme` na leitura dos
 * dados (Ajustes → Tema ou tema do sistema).
 */
export interface WidgetPalette {
  background: `#${string}`;
  border: `#${string}`;
  title: `#${string}`;
  body: `#${string}`;
  muted: `#${string}`;
  accent: `#${string}`;
  accentSoft: `#${string}`;
}

export const WIDGET_PALETTES: Record<WidgetThemeMode, WidgetPalette> = {
  light: {
    background: '#ffffff',
    border: '#e6e9ee',
    title: '#14243b',
    body: '#344862',
    muted: '#5c6b7f',
    accent: '#1a6cd3',
    accentSoft: '#eaf3ff',
  },
  dark: {
    background: '#141c27',
    border: '#263242',
    title: '#eef3fa',
    body: '#d5deea',
    muted: '#93a3b8',
    accent: '#4ba3ff',
    accentSoft: '#0f2542',
  },
};
