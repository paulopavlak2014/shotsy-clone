/**
 * Insights descritivos calculados a partir do que o usuário registrou.
 *
 * Regras do produto:
 * - só aparecem com um mínimo de registros;
 * - linguagem de **correlação** ("tende a"), nunca de causa;
 * - cada insight mostra a base de cálculo;
 * - nada aqui é recomendação médica.
 *
 * Funções puras (sem banco/relógio), para poder testar.
 */
import { dateKey } from './dailyLog';

export const MIN_DAILY_LOGS = 5;
export const MIN_WEIGHT_POINTS = 3;
export const MIN_EFFECT_EVENTS = 2;

export type InsightTone = 'neutral' | 'positive' | 'attention';

export interface Insight {
  id: string;
  title: string;
  detail: string;
  /** De onde veio o número (transparência). */
  basis: string;
  tone: InsightTone;
}

export interface InjectionPoint {
  at: number;
  dose: number;
  status: string;
}

export interface SideEffectPoint {
  startedAt: number;
  name: string;
  severity: 'mild' | 'moderate' | 'severe';
  endedAt?: number | null;
}

export interface WeightPoint {
  measuredAt: number;
  weight: number;
}

export interface DailyLogPoint {
  logDate: string;
  appetite?: number | null;
  foodNoise?: number | null;
  energy?: number | null;
  mood?: number | null;
  waterMl?: number | null;
  proteinG?: number | null;
}

export interface InsightsInput {
  injections: InjectionPoint[];
  sideEffects: SideEffectPoint[];
  weights: WeightPoint[];
  dailyLogs: DailyLogPoint[];
}

const DAY = 24 * 60 * 60 * 1000;

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/** Dias inteiros entre dois dias locais (YYYY-MM-DD). */
function daysBetweenKeys(from: string, to: string): number | null {
  const parse = (key: string) => {
    const [year, month, day] = key.split('-').map(Number);
    if (!year || !month || !day) return null;
    return Date.UTC(year, month - 1, day) / DAY;
  };
  const a = parse(from);
  const b = parse(to);
  if (a == null || b == null) return null;
  return Math.round(b - a);
}

/** Aplicações realmente feitas (ignora puladas/perdidas). */
function appliedInjections(injections: InjectionPoint[]): InjectionPoint[] {
  return injections
    .filter((injection) => injection.status === 'administered')
    .filter((injection) => Number.isFinite(injection.at))
    .sort((a, b) => a.at - b.at);
}

/** Dias desde a última aplicação antes do dia do diário. */
function daysSinceLastDose(logDate: string, injections: InjectionPoint[]): number | null {
  const target = dateKey(Date.parse(`${logDate}T12:00:00`));
  let last: InjectionPoint | null = null;
  for (const injection of injections) {
    if (dateKey(injection.at) <= target) last = injection;
    else break;
  }
  if (!last) return null;
  return daysBetweenKeys(dateKey(last.at), logDate);
}

export function buildInsights(input: InsightsInput): Insight[] {
  const insights: Insight[] = [];
  const injections = appliedInjections(input.injections);
  const logs = input.dailyLogs
    .filter((log) => /^\d{4}-\d{2}-\d{2}$/.test(log.logDate))
    .sort((a, b) => (a.logDate < b.logDate ? -1 : 1));

  // 1) Apetite ao longo do ciclo entre aplicações.
  if (logs.length >= MIN_DAILY_LOGS && injections.length >= 2) {
    const early: number[] = [];
    const late: number[] = [];
    for (const log of logs) {
      if (log.appetite == null) continue;
      const elapsed = daysSinceLastDose(log.logDate, injections);
      if (elapsed == null) continue;
      if (elapsed <= 2) early.push(log.appetite);
      else if (elapsed >= 5) late.push(log.appetite);
    }

    const earlyAvg = average(early);
    const lateAvg = average(late);
    if (earlyAvg != null && lateAvg != null && early.length >= 2 && late.length >= 2) {
      const difference = Math.abs(lateAvg - earlyAvg);
      if (difference >= 0.5) {
        const lowerAtStart = earlyAvg < lateAvg;
        insights.push({
          id: 'appetite-cycle',
          title: lowerAtStart
            ? 'Apetite tende a ser menor no início do ciclo'
            : 'Apetite tende a ser maior no início do ciclo',
          detail: lowerAtStart
            ? `Nos primeiros dias após a aplicação, o apetite registrado tende a ser menor do que nos dias finais do intervalo (média ${round(earlyAvg)} contra ${round(lateAvg)} em uma escala de 1 a 5).`
            : `Nos primeiros dias após a aplicação, o apetite registrado tende a ser maior do que nos dias finais do intervalo (média ${round(earlyAvg)} contra ${round(lateAvg)} em uma escala de 1 a 5).`,
          basis: `${early.length} registro(s) nos dias 1–2 e ${late.length} no dia 5 ou depois, de ${logs.length} dia(s) anotados.`,
          tone: 'neutral',
        });
      }
    }
  }

  // 2) Efeito mais frequente (descritivo, sem causalidade).
  if (input.sideEffects.length >= MIN_EFFECT_EVENTS) {
    const counts = new Map<string, number>();
    for (const effect of input.sideEffects) {
      const name = effect.name.trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length > 0 && ranked[0][1] >= MIN_EFFECT_EVENTS) {
      const [name, count] = ranked[0];
      insights.push({
        id: 'frequent-effect',
        title: `“${name}” é o efeito mais registrado`,
        detail: `Você registrou “${name}” ${count} vez(es). Isso descreve o que foi anotado; não indica causa nem gravidade.`,
        basis: `${input.sideEffects.length} registro(s) de efeitos no total.`,
        tone: 'attention',
      });
    }
  }

  // 3) Tendência de peso (mínimo de pontos e período).
  if (input.weights.length >= MIN_WEIGHT_POINTS) {
    const sorted = [...input.weights]
      .filter((point) => Number.isFinite(point.weight) && Number.isFinite(point.measuredAt))
      .sort((a, b) => a.measuredAt - b.measuredAt);
    if (sorted.length >= MIN_WEIGHT_POINTS) {
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const elapsedDays = (last.measuredAt - first.measuredAt) / DAY;
      if (elapsedDays >= 7) {
        const perWeek = ((last.weight - first.weight) / elapsedDays) * 7;
        const rounded = round(perWeek);
        if (Math.abs(rounded) >= 0.1) {
          insights.push({
            id: 'weight-trend',
            title: rounded < 0 ? 'Peso tende a cair' : 'Peso tende a subir',
            detail:
              rounded < 0
                ? `A tendência recente é de queda de cerca de ${Math.abs(rounded)} kg por semana, comparando a primeira e a última medição do período.`
                : `A tendência recente é de aumento de cerca de ${rounded} kg por semana, comparando a primeira e a última medição do período.`,
            basis: `${sorted.length} medições entre ${dateKey(first.measuredAt)} e ${dateKey(last.measuredAt)}.`,
            tone: rounded < 0 ? 'positive' : 'attention',
          });
        }
      }
    }
  }

  // 4) Água x energia (correlação descritiva).
  if (logs.length >= MIN_DAILY_LOGS) {
    const withWater = logs.filter(
      (log) => log.waterMl != null && log.waterMl > 0 && log.energy != null
    );
    if (withWater.length >= MIN_DAILY_LOGS) {
      const values = withWater.map((log) => log.waterMl as number).sort((a, b) => a - b);
      const median = values[Math.floor(values.length / 2)];
      const higher = withWater.filter((log) => (log.waterMl as number) >= median);
      const lower = withWater.filter((log) => (log.waterMl as number) < median);
      const higherAvg = average(higher.map((log) => log.energy as number));
      const lowerAvg = average(lower.map((log) => log.energy as number));

      if (
        higherAvg != null &&
        lowerAvg != null &&
        higher.length >= 2 &&
        lower.length >= 2 &&
        Math.abs(higherAvg - lowerAvg) >= 0.5
      ) {
        insights.push({
          id: 'water-energy',
          title:
            higherAvg > lowerAvg
              ? 'Dias com mais água tenderam a ter mais energia'
              : 'Dias com mais água tenderam a ter menos energia',
          detail: `Associação observada nos seus registros: energia média ${round(higherAvg)} nos dias com mais água (a partir de ${median} ml) contra ${round(lowerAvg)} nos demais.`,
          basis: `${withWater.length} dia(s) com água e energia anotadas.`,
          tone: 'neutral',
        });
      }
    }
  }

  // 5) Aderência (descritiva).
  const past = input.injections.filter((injection) => injection.at <= Date.now());
  const done = past.filter((injection) => injection.status === 'administered').length;
  const missed = past.filter(
    (injection) => injection.status === 'skipped' || injection.status === 'missed'
  ).length;
  if (done + missed >= MIN_DAILY_LOGS) {
    const adherence = Math.round((done / (done + missed)) * 100);
    insights.push({
      id: 'adherence',
      title: `Aderência registrada: ${adherence}%`,
      detail: `${done} aplicação(ões) registradas e ${missed} pulada(s)/perdida(s) no período com dados.`,
      basis: `${done + missed} doses com registro de status.`,
      tone: adherence >= 80 ? 'positive' : adherence >= 50 ? 'neutral' : 'attention',
    });
  }

  return insights;
}
