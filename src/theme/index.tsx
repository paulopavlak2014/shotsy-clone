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
  card: string;
  cardAlt: string;
  cardPressed: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textBody: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primaryBright: string;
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
  background: '#f4f5f7',
  surface: '#ffffff',
  surfaceAlt: '#f0f2f5',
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
  primary: '#1a6cd3',
  primaryBright: '#2e86eb',
  primaryDark: '#1559b3',
  primarySoft: '#eaf3ff',
  primaryBorder: '#cfe2fb',
  info: '#1a6cd3',
  infoSoft: '#eaf3ff',
  infoDark: '#1b5fc0',
  successSoft: '#e8f7f2',
  successDark: '#007a63',
  danger: '#c6313f',
  dangerSoft: '#fff0f1',
  dangerDark: '#9f2531',
  warning: '#d07a10',
  warningSoft: '#fff4e5',
  warningDark: '#9a5709',
  purple: '#8056dd',
  shadow: '#000000',
};

const dark: ThemeColors = {
  background: '#0c121a',
  surface: '#141c27',
  surfaceAlt: '#19222f',
  card: '#151d29',
  cardAlt: '#1c2634',
  cardPressed: '#232e3e',
  border: '#263242',
  borderStrong: '#3a4a5f',
  text: '#eef3fa',
  textSecondary: '#d5deea',
  textBody: '#bfcbdb',
  textMuted: '#93a3b8',
  textFaint: '#68788d',
  primary: '#56a8ff',
  primaryBright: '#7bbcff',
  primaryDark: '#a9d4ff',
  primarySoft: '#10243d',
  primaryBorder: '#1c4370',
  info: '#56a8ff',
  infoSoft: '#10243d',
  infoDark: '#9cc9ff',
  successSoft: '#0d2a22',
  successDark: '#71e0bd',
  danger: '#ff7b85',
  dangerSoft: '#32181d',
  dangerDark: '#ffb1b8',
  warning: '#f5a94a',
  warningSoft: '#33230f',
  warningDark: '#ffc987',
  purple: '#b39bff',
  shadow: '#000000',
};

/**
 * Mapa cor clara -> cor escura, usado para recolorir os StyleSheet existentes.
 * Inclui os valores legados das vers?es anteriores para o dark mode continuar
 * funcionando mesmo em estilos ainda n?o migrados para os tokens.
 */
const LIGHT_TO_DARK: Record<string, string> = {
  '#f4f5f7': dark.background,
  '#f2f5f9': dark.background,
  '#ffffff': dark.surface,
  '#eef2f7': dark.surfaceAlt,
  '#f0f2f5': dark.surfaceAlt,
  '#e4e9f0': dark.border,
  '#e6e9ee': dark.border,
  '#d3dbe6': dark.borderStrong,
  '#cfd6df': dark.borderStrong,
  '#14243b': dark.text,
  '#18181b': dark.text,
  '#344862': dark.textSecondary,
  '#3f3f46': dark.textSecondary,
  '#52657e': dark.textBody,
  '#52525b': dark.textBody,
  '#6b7a90': dark.textMuted,
  '#71717a': dark.textMuted,
  '#98a4b5': dark.textFaint,
  '#a1a1aa': dark.textFaint,
  '#2e86eb': dark.primary,
  '#4ba3ff': dark.primaryBright,
  '#1a6cd3': dark.primary,
  '#1b6fd6': dark.primary,
  '#1b5fc0': dark.infoDark,
  '#eaf3ff': dark.primarySoft,
  '#cfe2fb': dark.primaryBorder,
  '#0369a1': dark.primary,
  '#0284c7': dark.primaryBright,
  '#075985': dark.primaryDark,
  '#e0f2fe': dark.primarySoft,
  '#bae6fd': dark.primaryBorder,
  '#7dd3fc': dark.primary,
  '#0ea5e9': dark.primaryBright,
  '#38bdf8': dark.primaryBright,
  '#f0f9ff': dark.primarySoft,
  '#16a34a': dark.primary,
  '#15803d': dark.primary,
  '#166534': dark.primaryDark,
  '#f0fdf4': dark.primarySoft,
  '#e8f7ee': dark.primarySoft,
  '#bbf7d0': dark.primaryBorder,
  '#3b82f6': dark.info,
  '#2563eb': dark.info,
  '#dbeafe': dark.infoSoft,
  '#eff6ff': dark.infoSoft,
  '#1e40af': dark.infoDark,
  '#dcfce7': dark.successSoft,
  '#ef4444': dark.danger,
  '#dc2626': dark.danger,
  '#d74955': dark.danger,
  '#fef2f2': dark.dangerSoft,
  '#fff0f1': dark.dangerSoft,
  '#991b1b': dark.dangerDark,
  '#b32633': dark.dangerDark,
  '#f97316': dark.warning,
  '#d97706': dark.warning,
  '#d07a10': dark.warning,
  '#fff7ed': dark.warningSoft,
  '#fff4e5': dark.warningSoft,
  '#9a3412': dark.warningDark,
  '#8b5cf6': dark.purple,
  '#a855f7': dark.purple,
  '#8056dd': dark.purple,
  '#f5f5f5': dark.card,
  '#efefef': dark.cardAlt,
  '#e8e8e8': dark.cardPressed,
  '#ececec': dark.border,
  '#d4d4d4': dark.borderStrong,
  '#171717': dark.text,
  '#404040': dark.textSecondary,
  '#737373': dark.textMuted,
  '#6b6b6b': dark.textMuted,
  '#a3a3a3': dark.textFaint,
  // Aliases comuns escritos à mão nas telas.
  '#27272a': dark.textSecondary,
  '#6b7280': dark.textMuted,
  '#8b8b93': dark.textMuted,
  '#7c2d12': dark.warningDark,
  '#b91c1c': dark.dangerDark,
  '#0d9488': '#2dd4bf',
  '#db2777': '#f472b6',
  '#65a30d': '#a3e635',
  '#10b981': '#34d399',
  '#f59e0b': '#fbbf24',
};

/**
 * Remapeamento do tema claro: faz os estilos legados (fundo azulado, bordas
 * fortes, cinzas fracos) adotarem os novos neutros sem reescrever cada tela.
 */
const LIGHT_REMAP: Record<string, string> = {
  '#f2f5f9': light.background,
  '#e4e9f0': light.border,
  '#eef2f7': light.surfaceAlt,
  '#d3dbe6': light.borderStrong,
  '#18181b': light.text,
  '#171717': light.text,
  '#3f3f46': light.textSecondary,
  '#404040': light.textSecondary,
  '#52525b': light.textBody,
  '#525252': light.textBody,
  '#71717a': light.textMuted,
  '#737373': light.textMuted,
  '#6b6b6b': light.textMuted,
  '#a1a1aa': light.textFaint,
  '#a3a3a3': light.textFaint,
  '#f0fdf4': light.primarySoft,
  '#16a34a': light.primary,
  '#15803d': light.primary,
  '#bbf7d0': light.primaryBorder,
  '#166534': light.primaryDark,
  '#0369a1': light.primaryDark,
  '#0284c7': light.primary,
  '#075985': light.primaryDark,
  '#e0f2fe': light.primarySoft,
  '#bae6fd': light.primaryBorder,
  '#7dd3fc': light.primaryBright,
  '#0ea5e9': light.primary,
  '#38bdf8': light.primaryBright,
  '#f0f9ff': light.primarySoft,
  '#3b82f6': light.info,
  '#2563eb': light.info,
  '#ef4444': light.danger,
  '#dc2626': light.danger,
  '#f97316': '#e58b1b',
  '#f59e0b': '#e58b1b',
  '#8b5cf6': light.purple,
  '#a855f7': light.purple,
  '#10b981': '#00b287',
  '#0d9488': '#00b287',
  '#db2777': light.purple,
};

const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
const HEX_SHORT = /^#([0-9a-f]{3})$/i;

/** Pilha de fontes usada no body (web) e em diálogos. */
export const FONT_STACK =
  "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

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
    if (!isDark) {
      const base = normalizeHex(value);
      return (base && LIGHT_REMAP[base]) || value;
    }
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
    /* Fonte local (Plus Jakarta Sans variável 400–800, licença OFL em public/fonts). */
    @font-face {
      font-family: 'Plus Jakarta Sans';
      font-style: normal;
      font-weight: 400 800;
      font-display: swap;
      src: url('/fonts/PlusJakartaSans-latin-ext.woff2') format('woff2');
      unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF;
    }
    @font-face {
      font-family: 'Plus Jakarta Sans';
      font-style: normal;
      font-weight: 400 800;
      font-display: swap;
      src: url('/fonts/PlusJakartaSans-latin.woff2') format('woff2');
      unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
    }
    /* RN Web define a fonte padrão numa classe de baixa especificidade;
       o seletor por id aplica a fonte local em textos e campos sem afetar
       os ícones, que usam font-family inline "ionicons". */
    #root div, #root span, #root input, #root textarea, #root button, #root select {
      font-family: ${FONT_STACK};
    }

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
      if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0c121a' : '#2e86eb');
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
