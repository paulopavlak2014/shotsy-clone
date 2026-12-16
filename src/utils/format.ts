export function formatDate(timestamp: number, relative = false): string {
  const date = new Date(timestamp);
  const now = new Date();

  if (relative) {
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'agora';
    if (diffMins < 60) return `${diffMins}min`;
    if (diffHours < 24) return `${diffHours}h`;
    if (diffDays < 7) return `${diffDays}d`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)}sem`;
    if (diffDays < 365) return `${Math.floor(diffDays / 30)}mes`;
    return `${Math.floor(diffDays / 365)}a`;
  }

  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Data curta (dd/mm/aaaa), sem hora e sem a vírgula que sobrava no split(' ')[0]. */
export function formatDateOnly(timestamp: number | null | undefined): string {
  if (timestamp == null || !Number.isFinite(Number(timestamp))) return '';
  return new Date(Number(timestamp)).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Converte "dd/mm/aaaa" em timestamp local.
 * Devolve null para data vazia ou impossível (31/02) — nunca NaN, que antes
 * virava data-fim inválida e gerava uma agenda com zero injeções.
 */
export function parseDateInput(text: string | null | undefined): number | null {
  const digits = String(text ?? '').replace(/\D/g, '');
  if (digits.length !== 8) return null;
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

/** Máscara progressiva dd/mm/aaaa aplicada enquanto o usuário digita. */
export function maskDateInput(text: string | null | undefined): string {
  const digits = String(text ?? '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function formatNumber(num: number): string {
  if (num >= 1_000_000) return (num / 1_000_000).toFixed(1) + 'M';
  if (num >= 1_000) return (num / 1_000).toFixed(1) + 'K';
  return num.toString();
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`;
}

/**
 * Duração entre dois timestamps (em milissegundos).
 * Quando `end` não é informado, usa o momento atual.
 */
export function formatDurationBetween(start: number, end?: number | null): string {
  const seconds = Math.max(0, Math.round(((end ?? Date.now()) - start) / 1000));
  return formatDuration(seconds);
}

export function formatCurrency(value: number, currency = 'BRL', locale = 'pt-BR'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
}

export function formatPercentage(value: number, decimals = 1): string {
  return `${value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length - 3) + '...';
}

export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

/**
 * Parse seguro de JSON armazenado em coluna TEXT.
 * Retorna o fallback quando o valor for nulo ou inválido.
 */
export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** Frequência em português, incluindo os casos que não são semanais/diárias. */
export function frequencyLabel(frequency: string | null | undefined): string {
  switch (frequency) {
    case 'weekly':
      return 'Semanal';
    case 'daily':
      return 'Diária';
    case 'twice-daily':
      return '2× ao dia';
    case 'custom':
      return 'Personalizada';
    default:
      return frequency ? String(frequency) : '—';
  }
}

/**
 * Rótulo de uma etapa de titulação.
 * Injetáveis de dose semanal titulam por semana; comprimidos titulam a cada 30 dias.
 */
export function titrationStepLabel(step: { week?: number; day?: number }): string {
  if (step.day != null) return `Dia ${step.day}`;
  if (step.week != null) return `Semana ${step.week}`;
  return 'Etapa';
}

/** Dose no padrão brasileiro: 2.5 -> "2,5". */
export function formatDose(value: number | null | undefined, unit?: string | null): string {
  if (value == null || Number.isNaN(Number(value))) return '—';
  const text = String(value).replace('.', ',');
  return unit ? `${text} ${unit}` : text;
}

export function debounce<T extends (...args: any[]) => any>(fn: T, ms: number): T {
  let timeoutId: ReturnType<typeof setTimeout>;
  return ((...args: any[]) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), ms);
  }) as T;
}

export function throttle<T extends (...args: any[]) => any>(fn: T, ms: number): T {
  let lastCall = 0;
  return ((...args: any[]) => {
    const now = Date.now();
    if (now - lastCall >= ms) {
      lastCall = now;
      fn(...args);
    }
  }) as T;
}

/** Tempo relativo curto: "agora", "há 16 min", "há 12 h", "há 3 dias". */
export function formatTimeAgo(timestamp: number, now = Date.now()): string {
  if (!Number.isFinite(timestamp)) return '';
  const diffMs = Math.max(0, now - timestamp);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return days === 1 ? 'há 1 dia' : `há ${days} dias`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? 'há 1 mês' : `há ${months} meses`;
  const years = Math.floor(days / 365);
  return years <= 1 ? 'há 1 ano' : `há ${years} anos`;
}
