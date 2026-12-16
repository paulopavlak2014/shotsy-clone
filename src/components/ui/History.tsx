import { useEffect, useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useTheme, themed } from '@/theme';
import { categoryInk, type CategoryTone } from '@/theme/tokens';
import { Button } from './Button';

interface ProgressiveListOptions {
  /** Quantos itens aparecem inicialmente e a cada "Mostrar mais". */
  pageSize?: number;
  /** Quando muda (filtro, período), volta a mostrar só a primeira página. */
  resetKey?: string | number | null;
}

/**
 * Paginação progressiva para históricos longos: evita listas gigantes,
 * mantém a rolagem leve e deixa claro quantos registros existem.
 */
export function useProgressiveList<T>(items: T[], options: ProgressiveListOptions = {}) {
  const pageSize = Math.max(1, options.pageSize ?? 6);
  const resetKey = options.resetKey ?? null;
  const [visibleCount, setVisibleCount] = useState(pageSize);

  useEffect(() => {
    setVisibleCount(pageSize);
  }, [pageSize, resetKey]);

  const total = items.length;
  const shownCount = Math.min(visibleCount, total);
  const visibleItems = useMemo(() => items.slice(0, shownCount), [items, shownCount]);
  const remaining = Math.max(0, total - shownCount);

  return {
    visibleItems,
    total,
    shownCount,
    remaining,
    hasMore: remaining > 0,
    canCollapse: shownCount > pageSize && total > pageSize,
    showMore: () => setVisibleCount((count) => Math.min(total, count + pageSize)),
    collapse: () => setVisibleCount(pageSize),
  };
}

interface HistoryFooterProps {
  shown: number;
  total: number;
  onShowMore: () => void;
  onCollapse: () => void;
  /** Tamanho da página para saber quando oferecer "Recolher". */
  pageSize?: number;
}

/** Rodapé de histórico: contagem + "Mostrar mais" + "Recolher". */
export function HistoryFooter({ shown, total, onShowMore, onCollapse, pageSize = 6 }: HistoryFooterProps) {
  const { colors } = useTheme();
  if (total <= pageSize) return null;
  const remaining = Math.max(0, total - shown);
  return (
    <View style={styles.footer}>
      <Text style={[styles.footerCount, { color: colors.textBody }]}>
        Mostrando {shown} de {total}
      </Text>
      <View style={styles.footerActions}>
        {remaining > 0 ? (
          <Button variant="outline" size="small" onPress={onShowMore}>
            Mostrar mais ({remaining})
          </Button>
        ) : null}
        {shown > pageSize ? (
          <Button variant="ghost" size="small" onPress={onCollapse}>
            Recolher
          </Button>
        ) : null}
      </View>
    </View>
  );
}

interface HistoryMonthHeaderProps {
  label: string;
  count: number;
  tone?: CategoryTone;
}

/** Cabeçalho de grupo mensal (ex.: "Dezembro de 2026 · 4"). */
export function HistoryMonthHeader({ label, count, tone = 'calendar' }: HistoryMonthHeaderProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.monthHeader}>
      <View style={[styles.monthDot, { backgroundColor: categoryInk[tone] }]} />
      <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{label}</Text>
      <View style={[styles.monthLine, { backgroundColor: colors.border }]} />
      <View style={[styles.monthPill, { backgroundColor: colors.cardAlt }]}>
        <Text style={[styles.monthCount, { color: colors.textBody }]}>{count}</Text>
      </View>
    </View>
  );
}

const styles = themed({
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
    paddingTop: 2,
    paddingBottom: 4,
  },
  footerCount: { fontSize: 12, fontWeight: '600', color: '#52525b' },
  footerActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  monthHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4, paddingBottom: 2 },
  monthDot: { width: 8, height: 8, borderRadius: 4 },
  monthLabel: { fontSize: 12.5, fontWeight: '700', letterSpacing: 0.1 },
  monthLine: { flex: 1, height: 1 },
  monthPill: { minWidth: 24, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, alignItems: 'center' },
  monthCount: { fontSize: 11, fontWeight: '700' },
});
