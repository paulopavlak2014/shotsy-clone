/** Nomes registrados no plugin (app.json) e usados pelo handler/updater. */
export const WIDGET_NAMES = {
  nextDose: 'NextDose',
  estimatedLevel: 'EstimatedLevel',
} as const;

export type WidgetName = (typeof WIDGET_NAMES)[keyof typeof WIDGET_NAMES];
