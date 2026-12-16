/**
 * Agrupamento de históricos por mês/ano para listas longas.
 * Funções puras, sem dependência de UI.
 */

export interface MonthGroup<T> {
  key: string;
  label: string;
  items: T[];
}

export function monthYearLabel(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'Sem data';
  const text = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Agrupa itens preservando a ordem recebida (normalmente mais recente → mais
 * antigo). Itens do mesmo mês/ano ficam juntos; se a ordem não for cronológica,
 * o grupo começa quando o mês muda.
 */
export function groupByMonth<T>(items: T[], getTime: (item: T) => number): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = [];
  const index = new Map<string, MonthGroup<T>>();
  for (const item of items) {
    const time = getTime(item);
    const date = new Date(time);
    if (Number.isNaN(date.getTime())) continue;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    let group = index.get(key);
    if (!group) {
      group = { key, label: monthYearLabel(time), items: [] };
      index.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}
