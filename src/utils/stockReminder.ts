/**
 * Planejamento do lembrete local de estoque acabando/validade.
 * O app não decide reposição nem dose: só avisa no horário escolhido pelo
 * usuário quando o saldo estimado chega a 2 doses ou um lote se aproxima
 * da validade.
 */

const DAY = 24 * 60 * 60 * 1000;

export interface StockReminderItem {
  dosesRemaining?: number | null;
  expiryDate?: number | null;
  archivedAt?: number | null;
}

export interface StockReminderPlan {
  at: number;
  kind: 'low' | 'expiry' | 'empty';
  title: string;
  body: string;
}

export interface StockReminderInput {
  items: StockReminderItem[];
  now?: number;
  /** "HH:mm" do aviso. */
  reminderTime?: string | null;
  /** Intervalo entre aplicações em dias (quando conhecido). */
  intervalDays?: number | null;
  frequency?: string | null;
  /** Próximas doses pendentes (ms), em qualquer ordem. */
  pendingTimes?: number[];
  /** Quantidade de doses restantes que dispara o aviso (1 a 30; padrão 2). */
  lowStockDoses?: number | null;
  /** Dias de antecedência para avisar da validade (padrão 30). */
  expiryDays?: number | null;
}

function parseTime(value: string | null | undefined, fallback = '09:00'): [number, number] {
  const match = /^(\d{2}):(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) {
    const [h, m] = fallback.split(':').map(Number);
    return [h, m];
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return [9, 0];
  return [hour, minute];
}

function nextOccurrenceFrom(baseMs: number, time: string | null | undefined, now: number): number {
  const [hour, minute] = parseTime(time);
  const date = new Date(baseMs);
  date.setHours(hour, minute, 0, 0);
  let at = date.getTime();
  // Garante pelo menos 1 minuto no futuro; se o horário já passou no dia-base, vai para o próximo dia.
  let guard = 0;
  while (at <= now + 60_000 && guard < 3660) {
    at += DAY;
    guard++;
  }
  return at;
}

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function planStockReminder(input: StockReminderInput): StockReminderPlan | null {
  const now = input.now ?? Date.now();
  const active = (input.items ?? []).filter(
    (item) => item && item.archivedAt == null && item.dosesRemaining != null && Number.isFinite(Number(item.dosesRemaining))
  );
  if (active.length === 0) return null;

  const total = active.reduce((sum, item) => sum + Math.max(0, Number(item.dosesRemaining) || 0), 0);
  const reminderTime = input.reminderTime ?? '09:00';
  const thresholdRaw = Number(input.lowStockDoses);
  const threshold =
    Number.isFinite(thresholdRaw) && thresholdRaw >= 1
      ? Math.min(30, Math.round(thresholdRaw))
      : 2;

  let lowCandidate: StockReminderPlan | null = null;
  if (total <= threshold) {
    const at = nextOccurrenceFrom(now, reminderTime, now);
    lowCandidate = {
      at,
      kind: total === 0 ? 'empty' : 'low',
      title: 'Estoque acabando',
      body:
        total === 0
          ? 'Seu estoque está sem doses. Providencie a reposição.'
          : `Restam apenas ${total} dose(s) no estoque. Providencie a reposição.`,
    };
  } else {
    const pending = (input.pendingTimes ?? [])
      .filter((value) => Number.isFinite(value) && value > 0)
      .sort((a, b) => a - b);
    const intervalRaw = Number(input.intervalDays);
    const interval =
      Number.isFinite(intervalRaw) && intervalRaw > 0
        ? intervalRaw
        : input.frequency === 'daily'
        ? 1
        : 7;
    const index = Math.max(0, total - threshold);
    const base =
      pending.length > index
        ? Math.max(now, pending[index])
        : now + Math.max(0, total - threshold) * interval * DAY;
    const at = nextOccurrenceFrom(base, reminderTime, now);
    lowCandidate = {
      at,
      kind: 'low',
      title: 'Estoque acabando',
      body: `Seu estoque deve chegar a ${threshold} dose(s) restantes. Planeje a reposição.`,
    };
  }

  let expiryCandidate: StockReminderPlan | null = null;
  const expiryDaysRaw = Number(input.expiryDays);
  const expiryWindow = Number.isFinite(expiryDaysRaw) && expiryDaysRaw > 0 ? expiryDaysRaw : 30;
  for (const item of active) {
    const expiry = Number(item.expiryDate);
    if (!Number.isFinite(expiry) || expiry <= 0) continue;
    const threshold = expiry - expiryWindow * DAY;
    const base = threshold > now ? threshold : now;
    const at = nextOccurrenceFrom(base, reminderTime, now);
    if (!expiryCandidate || at < expiryCandidate.at) {
      expiryCandidate = {
        at,
        kind: 'expiry',
        title: 'Validade do estoque',
        body: `Um lote do estoque vence em ${formatDay(expiry)}. Confira a validade.`,
      };
    }
  }

  if (lowCandidate && expiryCandidate) {
    return lowCandidate.at <= expiryCandidate.at ? lowCandidate : expiryCandidate;
  }
  return lowCandidate ?? expiryCandidate;
}
