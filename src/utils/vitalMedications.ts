/**
 * Remédios de uso diário cadastrados na tela de Pressão e glicemia.
 * O app só guarda nome, dose/observação, tipo e horários escolhidos pelo
 * usuário; não sugere dose nem interpreta a medicação.
 */

export type VitalMedicationKind = 'pressure' | 'glucose' | 'other';

export interface VitalMedicationKindInfo {
  id: VitalMedicationKind;
  label: string;
  /** Tom de categoria usado no card/ícone. */
  tone: 'pressure' | 'glucose' | 'diary';
  /** Nome do ícone Ionicons. */
  icon: 'pulse' | 'water' | 'medkit';
}

export const VITAL_MEDICATION_KINDS: VitalMedicationKindInfo[] = [
  { id: 'pressure', label: 'Pressão', tone: 'pressure', icon: 'pulse' },
  { id: 'glucose', label: 'Glicemia', tone: 'glucose', icon: 'water' },
  { id: 'other', label: 'Outro', tone: 'diary', icon: 'medkit' },
];

export function normalizeMedKind(value: unknown): VitalMedicationKind {
  return value === 'glucose' || value === 'other' || value === 'pressure' ? value : 'pressure';
}

export function vitalMedicationKindInfo(kind: unknown): VitalMedicationKindInfo {
  const id = normalizeMedKind(kind);
  return VITAL_MEDICATION_KINDS.find((item) => item.id === id) ?? VITAL_MEDICATION_KINDS[0];
}

export function vitalMedicationKindLabel(kind: unknown): string {
  return vitalMedicationKindInfo(kind).label;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value.trim());
}

export function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return TIME_RE.test(trimmed) ? trimmed : null;
}

/**
 * Lê os horários salvos (JSON array de "HH:mm", ou array/string legada).
 * Remove inválidos e duplicados e devolve em ordem crescente.
 */
export function parseMedTimes(raw: unknown): string[] {
  let source: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      source = JSON.parse(trimmed);
    } catch {
      source = trimmed.split(',');
    }
  }
  if (!Array.isArray(source)) return [];
  const valid = source
    .map((item) => normalizeTime(item))
    .filter((item): item is string => item != null);
  return Array.from(new Set(valid)).sort((a, b) => a.localeCompare(b));
}

export function serializeMedTimes(times: unknown): string {
  return JSON.stringify(parseMedTimes(times));
}

export interface NextReminder {
  /** Horário no formato HH:mm. */
  time: string;
  /** Instante da próxima ocorrência (ms). */
  at: number;
  /** Verdadeiro quando a próxima ocorrência é no dia seguinte. */
  tomorrow: boolean;
}

/**
 * Próximo lembrete diário a partir dos horários cadastrados.
 * Serve apenas para mostrar "próximo lembrete" na interface.
 */
export function nextReminderAt(
  times: unknown,
  now: Date = new Date()
): NextReminder | null {
  const valid = parseMedTimes(times);
  if (valid.length === 0) return null;
  const nowMs = now.getTime();
  let best: NextReminder | null = null;
  for (const time of valid) {
    const [hour, minute] = time.split(':').map(Number);
    for (const dayOffset of [0, 1]) {
      const candidate = new Date(now);
      candidate.setHours(hour, minute, 0, 0);
      candidate.setDate(candidate.getDate() + dayOffset);
      const at = candidate.getTime();
      if (at <= nowMs) continue;
      if (!best || at < best.at) {
        best = { time, at, tomorrow: dayOffset === 1 };
      }
      break;
    }
  }
  return best;
}

export function formatMedicationTimes(times: unknown): string {
  return parseMedTimes(times).join(' · ');
}
