/**
 * Documento HTML da versão web (Expo Router).
 *
 * Sem isto o `body` fica sem `font-family` e herda Times New Roman do navegador,
 * dando aquele ar de página quebrada quando algum texto escapa do estilo.
 */
import { ScrollViewStyleReset } from 'expo-router/html';

const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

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
        <meta name="description" content="Acompanhamento de terapia GLP-1: injeções, doses, efeitos colaterais e progresso." />
        <meta name="theme-color" content="#16a34a" />
        <title>Shotsy</title>
        <style id="app-reset">{`
          html, body { height: 100%; }
          body {
            margin: 0;
            overflow: hidden;
            font-family: ${FONT_STACK};
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            text-rendering: optimizeLegibility;
            background-color: #fafafa;
          }
          #root { display: flex; height: 100%; flex: 1; }
          * { -webkit-tap-highlight-color: transparent; }
          input, textarea { font-family: inherit; }
        `}</style>
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
