/**
 * Documento HTML da versão web (Expo Router).
 *
 * Sem isto o `body` fica sem `font-family` e herda Times New Roman do navegador,
 * dando aquele ar de página quebrada quando algum texto escapa do estilo.
 */
import { ScrollViewStyleReset } from 'expo-router/html';

const FONT_STACK =
  "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Fonte local (variável 400–800) com licença OFL em public/fonts. */
const FONT_FACES = `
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
`;

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, shrink-to-fit=no"
        />
        <meta name="description" content="VITRACK: acompanhamento pessoal de tratamento GLP-1 — injeções, doses, efeitos e progresso, com dados só no dispositivo." />
        <meta name="theme-color" content="#2e86eb" />
        <title>VITRACK</title>
        <link rel="preload" href="/fonts/PlusJakartaSans-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <style id="app-fonts">{FONT_FACES}</style>
        <style id="app-reset">{`
          html, body { height: 100%; }
          body {
            margin: 0;
            overflow: hidden;
            font-family: ${FONT_STACK};
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            text-rendering: optimizeLegibility;
            background-color: #f4f5f7;
          }
          #root { display: flex; height: 100%; flex: 1; }
          * { -webkit-tap-highlight-color: transparent; }
          /* RN Web aplica a fonte padrão via classe de baixa especificidade;
             o seletor por id garante a fonte local em textos e campos.
             Ícones mantêm a fonte inline "ionicons". */
          #root div, #root span, #root input, #root textarea, #root button, #root select {
            font-family: ${FONT_STACK};
          }
        `}</style>
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
