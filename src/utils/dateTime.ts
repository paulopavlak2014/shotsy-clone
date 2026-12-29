/**
 * Utilitários puros de data + horário no fuso local, usados ao registrar ou
 * editar a data/hora de uma aplicação no histórico.
 */

/** Junta a data de um timestamp (ex.: DateField) com "HH:mm" no fuso local. */
export function combineDateAndTime(dateMs: number, time: string): number {
  const date = new Date(dateMs);
  const [hourRaw, minuteRaw] = String(time || '09:00')
    .split(':')
    .map((value) => Number.parseInt(value, 10));
  const hour = Number.isFinite(hourRaw) && hourRaw >= 0 && hourRaw <= 23 ? hourRaw : 9;
  const minute = Number.isFinite(minuteRaw) && minuteRaw >= 0 && minuteRaw <= 59 ? minuteRaw : 0;
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

/**
 * "HH:mm" de um timestamp arredondado para baixo ao passo do seletor
 * (15 min por padrão), garantindo um valor que existe na lista do TimeField.
 */
export function timeValueFor(timestamp: number, stepMinutes = 15): string {
  const safeStep = stepMinutes > 0 && stepMinutes <= 60 ? Math.floor(stepMinutes) : 15;
  const date = new Date(timestamp);
  const raw = date.getHours() * 60 + date.getMinutes();
  const total = Math.min(23 * 60 + 59, Math.max(0, Math.floor(raw / safeStep) * safeStep));
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Início do dia local (00:00:00.000). */
export function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** True quando a data (dia local) é posterior a hoje. */
export function isFutureLocalDate(timestamp: number, now = Date.now()): boolean {
  return startOfLocalDay(timestamp) > startOfLocalDay(now);
}

export interface ApplicationTimestamp {
  timestamp: number;
  isFuture: boolean;
}

/**
 * Monta o timestamp de uma aplicação (data escolhida + horário escolhido) e
 * sinaliza se está no futuro (tolerância de 1 minuto).
 */
export function buildApplicationTimestamp(
  dateMs: number,
  time: string,
  now = Date.now()
): ApplicationTimestamp {
  const timestamp = combineDateAndTime(dateMs, time);
  return { timestamp, isFuture: timestamp > now + 60 * 1000 };
}
