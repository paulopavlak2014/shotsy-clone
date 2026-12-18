import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export interface ReportSection {
  title: string;
  /** Cabeçalhos da tabela, na ordem das células. */
  columns: string[];
  rows: (string | number | null | undefined)[][];
}

export interface ReportData {
  title: string;
  subtitle?: string;
  sections: ReportSection[];
}

const UA_DATE = (value: number | null | undefined) =>
  value ? new Date(value).toLocaleDateString('pt-BR') : '—';

/** Data curta (dd/mm/aaaa), sem hora nem vírgula sobrando. */
export function dateOnly(value: number | null | undefined): string {
  return value ? new Date(value).toLocaleDateString('pt-BR') : '—';
}

const cell = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === '') return '—';
  // Números no padrão pt-BR (vírgula decimal), para abrir certo no Excel.
  if (typeof value === 'number') return String(value).replace('.', ',');
  return String(value);
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Documento HTML do relatório — usado na impressão em PDF. */
export function buildReportHtml(data: ReportData): string {
  const sections = data.sections
    .map((section) => {
      const head = section.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
      const body = section.rows.length
        ? section.rows
            .map(
              (row) =>
                `<tr>${row.map((c) => `<td>${escapeHtml(cell(c))}</td>`).join('')}</tr>`
            )
            .join('')
        : `<tr><td colspan="${section.columns.length}" class="empty">Sem registros</td></tr>`;
      return `
        <section>
          <h2>${escapeHtml(section.title)}</h2>
          <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
        </section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #18181b; margin: 32px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .sub { color: #71717a; font-size: 13px; margin: 0 0 24px; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: .5px; color: #3f3f46; margin: 24px 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { text-align: left; background: #eef2f7; color: #3f3f46; padding: 8px; border-bottom: 1px solid #e4e9f0; }
  td { padding: 8px; border-bottom: 1px solid #eef2f7; }
  .empty { text-align: center; color: #a1a1aa; padding: 16px; }
  footer { margin-top: 28px; font-size: 10px; color: #a1a1aa; }
</style>
</head>
<body>
  <h1>${escapeHtml(data.title)}</h1>
  ${data.subtitle ? `<p class="sub">${escapeHtml(data.subtitle)}</p>` : ''}
  ${sections}
  <footer>Gerado pelo VITRACK em ${new Date().toLocaleString('pt-BR')}. Documento de acompanhamento — não substitui avaliação médica.</footer>
</body>
</html>`;
}

/** Gera o PDF e abre a folha de compartilhamento/salvamento. */
export async function exportReportPdf(data: ReportData): Promise<void> {
  const html = buildReportHtml(data);

  if (Platform.OS === 'web') {
    // Na web não há sistema de arquivos: abre a caixa de impressão
    // (o usuário escolhe "Salvar como PDF").
    const win = window.open('', '_blank');
    if (!win) throw new Error('O navegador bloqueou a janela. Permita pop-ups para exportar.');
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
    return;
  }

  const { uri } = await Print.printToFileAsync({ html });
  const target = `${FileSystem.cacheDirectory}${sanitize(data.title)}-${Date.now()}.pdf`;
  await FileSystem.moveAsync({ from: uri, to: target });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(target, { mimeType: 'application/pdf', dialogTitle: 'Salvar relatório' });
  }
}

/** Gera CSV (separador ; e BOM, para abrir corretamente no Excel pt-BR). */
export function buildReportCsv(data: ReportData): string {
  const lines: string[] = [];
  for (const section of data.sections) {
    lines.push(`"${section.title.replace(/"/g, '""')}"`);
    lines.push(section.columns.map((c) => `"${c.replace(/"/g, '""')}"`).join(';'));
    if (section.rows.length === 0) lines.push('"Sem registros"');
    for (const row of section.rows) {
      lines.push(row.map((c) => `"${cell(c).replace(/"/g, '""')}"`).join(';'));
    }
    lines.push('');
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function exportReportCsv(data: ReportData): Promise<void> {
  const csv = buildReportCsv(data);
  const fileName = `${sanitize(data.title)}-${Date.now()}.csv`;

  if (Platform.OS === 'web') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  const target = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(target, csv);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(target, { mimeType: 'text/csv', dialogTitle: 'Salvar planilha' });
  }
}

function sanitize(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'relatorio';
}

export { UA_DATE };
