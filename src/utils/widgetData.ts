/**
 * Regras puras dos widgets Android (sem banco, sem React Native).
 *
 * Os dados vêm do mesmo SQLite do app; aqui ficam a formatação e a decisão do
 * que cada widget mostra. O cálculo do nível reutiliza `levelAt` de
 * `medicationLevel.ts` (fonte única da curva estimada).
 */

export type WidgetThemeMode = 'light' | 'dark';

export interface NextDoseSnapshot {
  injectionId: string;
  medicationName: string;
  scheduledAt: number;
  dose: number;
  doseUnit: string;
}

export interface LevelSnapshot {
  hasApplications: boolean;
  hasHalfLife: boolean;
  value: number | null;
  unit: string;
}

export interface WidgetSnapshot {
  nextDose: NextDoseSnapshot | null;
  level: LevelSnapshot;
  hideMedicationName: boolean;
  themeMode: WidgetThemeMode;
  generatedAt: number;
}

export const LEVEL_WIDGET_LEGEND = 'estimado, não é medição';
export const NEXT_DOSE_HIDDEN_LABEL = 'Próxima aplicação';
export const NEXT_DOSE_EMPTY_LABEL = 'Sem próxima aplicação';

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
const pad2 = (value: number) => String(value).padStart(2, '0');

/** Resolve o tema do widget: escolha manual do app > tema do sistema. */
export function resolveWidgetTheme(
  themeSetting: string | null | undefined,
  systemScheme: string | null | undefined
): WidgetThemeMode {
  if (themeSetting === 'dark') return 'dark';
  if (themeSetting === 'light') return 'light';
  return systemScheme === 'dark' ? 'dark' : 'light';
}

/** Ex.: "Sex, 19/12 · 09:00" (inclui o ano apenas quando não é o ano atual). */
export function formatWidgetWhen(scheduledAt: number, now = Date.now()): string {
  if (!Number.isFinite(scheduledAt)) return '';
  const date = new Date(scheduledAt);
  if (Number.isNaN(date.getTime())) return '';
  const currentYear = new Date(now).getFullYear();
  const year = date.getFullYear();
  const dayMonth = `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}`;
  const datePart = year !== currentYear ? `${dayMonth}/${year}` : dayMonth;
  const timePart = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  return `${WEEKDAYS_SHORT[date.getDay()]}, ${datePart} · ${timePart}`;
}

export function formatWidgetDose(dose: number, unit?: string | null): string {
  if (!Number.isFinite(dose)) return '';
  const rounded = Math.round(dose * 100) / 100;
  const text = String(rounded).replace('.', ',');
  return unit ? `${text} ${unit}` : text;
}

/** Nível com 1 casa decimal (2 casas quando menor que 1), vírgula pt-BR. */
export function formatWidgetLevelValue(value: number): string {
  if (!Number.isFinite(value)) return '';
  const safe = Math.max(0, value);
  const digits = safe > 0 && safe < 1 ? 2 : 1;
  return safe.toFixed(digits).replace('.', ',');
}

export interface NextDoseWidgetModel {
  empty: boolean;
  /** Nome do medicamento ou "Próxima aplicação" quando oculto. */
  headline: string;
  whenText: string;
  doseText: string;
  emptyHint: string;
  uri: string;
}

export function computeNextDoseWidgetModel(snapshot: WidgetSnapshot, now = snapshot.generatedAt): NextDoseWidgetModel {
  const next = snapshot.nextDose;
  if (!next) {
    return {
      empty: true,
      headline: NEXT_DOSE_EMPTY_LABEL,
      whenText: '',
      doseText: '',
      emptyHint: 'Toque para planejar suas doses',
      uri: 'shotsy://dose-planner',
    };
  }
  return {
    empty: false,
    headline: snapshot.hideMedicationName ? NEXT_DOSE_HIDDEN_LABEL : next.medicationName,
    whenText: formatWidgetWhen(next.scheduledAt, now),
    doseText: `Dose ${formatWidgetDose(next.dose, next.doseUnit)}`.trim(),
    emptyHint: '',
    uri: `shotsy://injection/${encodeURIComponent(next.injectionId)}`,
  };
}

export interface LevelWidgetModel {
  status: 'value' | 'empty' | 'no-half-life';
  headline: string;
  valueText: string;
  unitText: string;
  legend: string;
  uri: string;
}

export function computeLevelWidgetModel(snapshot: WidgetSnapshot): LevelWidgetModel {
  const level = snapshot.level;
  const base = { legend: LEVEL_WIDGET_LEGEND, uri: 'shotsy://progress' };
  if (!level.hasApplications) {
    return {
      ...base,
      status: 'empty',
      headline: 'Sem aplicação registrada',
      valueText: '',
      unitText: '',
    };
  }
  if (!level.hasHalfLife || level.value == null || !Number.isFinite(level.value)) {
    return {
      ...base,
      status: 'no-half-life',
      headline: 'Meia-vida não cadastrada',
      valueText: '',
      unitText: '',
    };
  }
  return {
    ...base,
    status: 'value',
    headline: '',
    valueText: formatWidgetLevelValue(level.value),
    unitText: level.unit,
  };
}

export function createEmptyWidgetSnapshot(themeMode: WidgetThemeMode = 'light', generatedAt = Date.now()): WidgetSnapshot {
  return {
    nextDose: null,
    level: { hasApplications: false, hasHalfLife: false, value: null, unit: 'mg' },
    hideMedicationName: true,
    themeMode,
    generatedAt,
  };
}
