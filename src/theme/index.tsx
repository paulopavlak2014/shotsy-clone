/**
 * Sistema de tema (claro / escuro / sistema).
 *
 * Como os arquivos usam `StyleSheet.create` com cores fixas, `themed()` recebe o
 * objeto de estilos cru e resolve as cores no momento do acesso, de acordo com o
 * tema ativo. Assim não é preciso reescrever todas as telas: troca-se
 * `StyleSheet.create(` por `themed(` e o dark mode funciona por completo.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, StyleSheet, useColorScheme } from 'react-native';
import { db, settings, eq } from '@/db';

export type ThemeScheme = 'system' | 'light' | 'dark';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textBody: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primaryDark: string;
  primarySoft: string;
  primaryBorder: string;
  info: string;
  infoSoft: string;
  infoDark: string;
  successSoft: string;
  successDark: string;
  danger: string;
  dangerSoft: string;
  dangerDark: string;
  warning: string;
  warningSoft: string;
  warningDark: string;
  purple: string;
  shadow: string;
}

const light: ThemeColors = {
  background: '#fafafa',
  surface: '#ffffff',
  surfaceAlt: '#f4f4f5',
  border: '#e4e4e7',
  borderStrong: '#d4d4d8',
  text: '#18181b',
  textSecondary: '#3f3f46',
  textBody: '#52525b',
  textMuted: '#71717a',
  textFaint: '#a1a1aa',
  primary: '#16a34a',
  primaryDark: '#166534',
  primarySoft: '#f0fdf4',
  primaryBorder: '#bbf7d0',
  info: '#3b82f6',
  infoSoft: '#dbeafe',
  infoDark: '#1e40af',
  successSoft: '#dcfce7',
  successDark: '#166534',
  danger: '#ef4444',
  dangerSoft: '#fef2f2',
  dangerDark: '#991b1b',
  warning: '#f97316',
  warningSoft: '#fff7ed',
  warningDark: '#9a3412',
  purple: '#8b5cf6',
  shadow: '#000000',
};

const dark: ThemeColors = {
  background: '#0f1216',
  surface: '#171b21',
  surfaceAlt: '#1f252c',
  border: '#2b323b',
  borderStrong: '#3a424c',
  text: '#f4f4f5',
  textSecondary: '#d4d4d8',
  textBody: '#c0c8d1',
  textMuted: '#9aa4b0',
  textFaint: '#6b7684',
  primary: '#4ade80',
  primaryDark: '#86efac',
  primarySoft: '#10241a',
  primaryBorder: '#1f5133',
  info: '#60a5fa',
  infoSoft: '#132337',
  infoDark: '#93c5fd',
  successSoft: '#12291d',
  successDark: '#86efac',
  danger: '#f87171',
  dangerSoft: '#2a1416',
  dangerDark: '#fca5a5',
  warning: '#fb923c',
  warningSoft: '#2a1a0d',
  warningDark: '#fdba74',
  purple: '#a78bfa',
  shadow: '#000000',
};

/** Mapa cor clara -> cor escura, usado para recolorir os StyleSheet existentes. */
const LIGHT_TO_DARK: Record<string, string> = (() => {
  const pairs: [keyof ThemeColors, keyof ThemeColors][] = [
    ['background', 'background'],
    ['surface', 'surface'],
    ['surfaceAlt', 'surfaceAlt'],
    ['border', 'border'],
    ['borderStrong', 'borderStrong'],
    ['text', 'text'],
    ['textSecondary', 'textSecondary'],
    ['textBody', 'textBody'],
    ['textMuted', 'textMuted'],
    ['textFaint', 'textFaint'],
    ['primary', 'primary'],
    ['primaryDark', 'primaryDark'],
    ['primarySoft', 'primarySoft'],
    ['primaryBorder', 'primaryBorder'],
    ['info', 'info'],
    ['infoSoft', 'infoSoft'],
    ['infoDark', 'infoDark'],
    ['successSoft', 'successSoft'],
    ['successDark', 'successDark'],
    ['danger', 'danger'],
    ['dangerSoft', 'dangerSoft'],
    ['dangerDark', 'dangerDark'],
    ['warning', 'warning'],
    ['warningSoft', 'warningSoft'],
    ['warningDark', 'warningDark'],
    ['purple', 'purple'],
  ];
  const map: Record<string, string> = {};
  for (const [l, d] of pairs) {
    map[light[l].toLowerCase()] = dark[d];
  }
  // Aliases comuns escritos à mão nas telas.
  map['#15803d'] = dark.primary;
  map['#27272a'] = dark.textSecondary;
  map['#6b7280'] = dark.textMuted;
  map['#8b8b93'] = dark.textMuted;
  map['#9a3412'] = dark.warningDark;
  map['#7c2d12'] = dark.warningDark;
  map['#b91c1c'] = dark.dangerDark;
  map['#0d9488'] = '#2dd4bf';
  map['#db2777'] = '#f472b6';
  map['#65a30d'] = '#a3e635';
  map['#10b981'] = '#34d399';
  map['#f59e0b'] = '#fbbf24';
  return map;
})();

const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
const HEX_SHORT = /^#([0-9a-f]{3})$/i;

/** Pilha de fontes usada no body (web) e em diálogos. */
export const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function normalizeHex(hex: string): string | null {
  const short = HEX_SHORT.exec(hex);
  if (short) {
    const [, p] = short;
    return `#${p[0]}${p[0]}${p[1]}${p[1]}${p[2]}${p[2]}`.toLowerCase();
  }
  const full = HEX.exec(hex);
  if (full) return `#${full[1]}`.toLowerCase();
  return null;
}

function recolorValue(value: unknown, isDark: boolean, key?: string): unknown {
  if (typeof value === 'string') {
    if (!isDark) return value;
    // Aceita #abc, #aabbcc e #aabbccdd. Antes a checagem exigia 6 dígitos e
    // "#fff" era devolvido sem conversão (era a causa dos cartões brancos).
    const base = normalizeHex(value);
    if (!base) return value;
    const alpha = value.length === 9 ? value.slice(7) : value.length === 5 ? value.slice(4) : '';

    const isText = key === 'color' || key === 'tintColor';
    if (base === '#ffffff') {
      return (isText ? dark.background : dark.surface) + alpha;
    }

    const mapped = LIGHT_TO_DARK[base];
    if (!mapped) return value;
    return mapped + alpha;
  }
  if (Array.isArray(value)) return value.map((v) => recolorValue(v, isDark, key));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = recolorValue(v, isDark, k);
    return out;
  }
  return value;
}

type RawStyles = Record<string, object>;

/**
 * Substitui `StyleSheet.create` mantendo a mesma API, mas resolvendo as cores
 * conforme o tema vigente no momento em que `styles.x` é acessado.
 */
export function themed<T extends RawStyles>(raw: T): Record<keyof T, any> {
  const cache = new Map<string, Record<keyof T, any>>();

  const build = (isDark: boolean) => {
    const key = isDark ? 'dark' : 'light';
    const cached = cache.get(key);
    if (cached) return cached;
    const sheet = StyleSheet.create(recolorValue(raw, isDark) as RawStyles) as unknown as Record<keyof T, any>;
    cache.set(key, sheet);
    return sheet;
  };

  return new Proxy({} as Record<keyof T, any>, {
    get(_target, prop: string | symbol) {
      if (typeof prop !== 'string') return undefined;
      return build(isDarkNow())[prop as keyof T];
    },
    ownKeys() {
      return Reflect.ownKeys(raw);
    },
    getOwnPropertyDescriptor() {
      return { enumerable: true, configurable: true };
    },
  });
}

// ---------------------------------------------------------------------------
// Estado global do tema
// ---------------------------------------------------------------------------

interface ThemeContextValue {
  colors: ThemeColors;
  isDark: boolean;
  /** Preferência do usuário: system | light | dark */
  scheme: ThemeScheme;
  /** Tema efetivo depois de resolver "system". */
  resolved: 'light' | 'dark';
  setScheme: (scheme: ThemeScheme) => void;
}

let currentDark = false;
function isDarkNow() {
  return currentDark;
}

function readStoredScheme(): ThemeScheme {
  try {
    const row = db.select().from(settings).where(eq(settings.key, 'theme')).get();
    const value = row?.value;
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch {
    // tabela ainda não criada
  }
  return 'system';
}

function persistScheme(scheme: ThemeScheme) {
  try {
    db.insert(settings)
      .values({ key: 'theme', value: scheme, type: 'string', updatedAt: Date.now() })
      .onConflictDoUpdate({ target: settings.key, set: { value: scheme, type: 'string', updatedAt: Date.now() } })
      .run();
  } catch {
    // o estado local já mudou; persistir é secundário
  }
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Estilos que o `+html.tsx` não aplica quando `web.output` é "single".
 * Aqui ficam só as barras de rolagem: as nativas do Windows/Chrome apareciam
 * grossas e com setas dentro da coluna central, chamando mais atenção que a
 * interface.
 */
const WEB_STYLE_ID = 'shotsy-web-style';

function ensureWebStyle() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(WEB_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = WEB_STYLE_ID;
  style.textContent = `
    /*
     * Desktop: nenhuma barra de rolagem. A rolagem continua pela roda, pelo
     * trackpad, pelo teclado e pelo toque — só o "trilho" cinza no meio da
     * coluna central sai. Em telas de toque, mantém a versão fina.
     */
    @media (hover: hover) and (pointer: fine) {
      * { scrollbar-width: none; }
      *::-webkit-scrollbar { width: 0; height: 0; display: none; }
    }
    @media (hover: none), (pointer: coarse) {
      * { scrollbar-width: thin; scrollbar-color: rgba(120,126,136,0.45) transparent; }
      *::-webkit-scrollbar { width: 8px; height: 8px; }
      *::-webkit-scrollbar-track, *::-webkit-scrollbar-corner { background: transparent; }
      *::-webkit-scrollbar-thumb {
        background-color: rgba(120,126,136,0.4);
        border-radius: 99px;
        border: 2px solid transparent;
        background-clip: content-box;
      }
    }
  `;
  document.head.appendChild(style);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [scheme, setSchemeState] = useState<ThemeScheme>(() => readStoredScheme());

  const resolved: 'light' | 'dark' = scheme === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : scheme;

  // Sincroniza ANTES de renderizar os filhos: `themed()` lê este valor no
  // momento em que o estilo é acessado. Se fosse só num efeito (que roda
  // depois do render), a troca de tema pintaria um render com as cores antigas.
  currentDark = resolved === 'dark';

  // Efeitos colaterais (SO, janela do navegador).
  useEffect(() => {
    try {
      if (scheme !== 'system') Appearance.setColorScheme(scheme);
    } catch {
      // nem todas as plataformas permitem sobrescrever
    }
      // Na web, pinta a janela inteira (evita borda branca ao redor da coluna).
    if (typeof document !== 'undefined') {
      ensureWebStyle();
      const bg = resolved === 'dark' ? dark.background : light.background;
      document.documentElement.style.setProperty('background-color', bg);
      document.body.style.setProperty('background-color', bg);
      // `+html.tsx` só vale com web.output "static"; aqui garantimos o reset de
      // tipografia em runtime para o body não herdar Times New Roman do navegador.
      document.documentElement.lang = 'pt-BR';
      document.body.style.fontFamily = FONT_STACK;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0f1216' : '#16a34a');
    }
  }, [resolved, scheme]);

  const setScheme = useCallback((next: ThemeScheme) => {
    setSchemeState(next);
    persistScheme(next);
  }, []);

  const value = useMemo<ThemeContextValue>(() => {
    const colors = resolved === 'dark' ? dark : light;
    return { colors, isDark: resolved === 'dark', scheme, resolved, setScheme };
  }, [resolved, scheme, setScheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (ctx) return ctx;
  // Fora do provider (ex.: testes) cai no tema claro.
  return { colors: light, isDark: false, scheme: 'system', resolved: 'light', setScheme: () => {} };
}

export { light as lightColors, dark as darkColors };
