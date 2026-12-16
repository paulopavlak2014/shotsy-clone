import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppAlert, Badge, Button, Card, DateField, Input, ScreenHeader, AppIcon, ToneIcon, HistoryFooter, useProgressiveList } from '@/components/ui';
import { formatCurrency, formatDateOnly } from '@/utils/format';
import {
  costPerAppliedDose,
  costPerDose,
  restockAlerts,
  spendingInMonth,
  stockCoverage,
  type RestockAlert,
  totalDoses,
  totalSpent,
} from '@/utils/inventory';
import { useActiveMedication, useDeleteInventoryItem, useInjections, useInventory, useSaveInventoryItem, useSetInventoryArchived, useSettings } from '@/hooks';
import { normalizePhase } from '@/utils/treatmentPhase';
import { themed, useTheme } from '@/theme';
import { categoryInk, type CategoryTone } from '@/theme/tokens';

const DAY_MS = 24 * 60 * 60 * 1000;

const emptyForm = {
  id: '',
  dosesTotal: '',
  dosesRemaining: '',
  doseAmount: '',
  price: '',
  purchaseDate: Date.now(),
  expiryDate: null as number | null,
  notes: '',
};

export default function InventoryScreen() {
  const { colors, isDark } = useTheme();
  const softTrack = isDark ? colors.cardPressed : '#ffffff';
  const { data: activeMed } = useActiveMedication();
  const { data: items = [] } = useInventory(activeMed?.id);
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: settings } = useSettings();
  const setArchived = useSetInventoryArchived();
  const isOffPhase = normalizePhase(activeMed?.phase) === 'off';
  const activeItems = items.filter((item) => item.archivedAt == null);
  const archivedItems = items.filter((item) => item.archivedAt != null);
  const archivedPage = useProgressiveList(archivedItems, { pageSize: 6 });
  const saveItem = useSaveInventoryItem();
  const deleteItem = useDeleteInventoryItem();

  const [visible, setVisible] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const intervalDays = activeMed
    ? activeMed.intervalDays ?? (activeMed.frequency === 'weekly' ? 7 : activeMed.frequency === 'daily' ? 1 : null)
    : null;
  const pendingInjections = useMemo(
    () =>
      injections
        .filter((injection) => injection.status === 'pending')
        .sort((a, b) => a.scheduledAt - b.scheduledAt),
    [injections]
  );
  const appliedCount = useMemo(
    () => injections.filter((injection) => injection.status === 'administered').length,
    [injections]
  );
  const expiryDays = Number(settings?.expiryAlertDays) > 0 ? Number(settings?.expiryAlertDays) : 30;
  const upcomingDoses = Number(settings?.lowStockUpcomingDoses) > 0 ? Number(settings?.lowStockUpcomingDoses) : 3;
  const alertOptions = useMemo(
    () => ({
      expiryDays,
      upcomingDoses,
      pendingTimes: pendingInjections.map((injection) => injection.scheduledAt),
      pendingDoses: pendingInjections.map((injection) => ({ scheduledAt: injection.scheduledAt, dose: injection.dose })),
      doseUnit: activeMed?.doseUnit ?? 'mg',
    }),
    [expiryDays, upcomingDoses, pendingInjections, activeMed?.doseUnit]
  );
  const warnings = useMemo(
    () => (isOffPhase ? [] : restockAlerts(items, intervalDays, Date.now(), alertOptions)),
    [items, intervalDays, alertOptions, isOffPhase]
  );
  const coverage = useMemo(
    () => stockCoverage(items, alertOptions.pendingTimes, Date.now(), intervalDays),
    [items, alertOptions.pendingTimes, intervalDays]
  );
  const spent = totalSpent(items);
  const doses = totalDoses(items);
  const averageCost = doses > 0 && spent > 0 ? spent / doses : null;
  const monthSpent = spendingInMonth(items);
  const appliedCost = costPerAppliedDose(items, appliedCount);
  const coverageDate = coverage.until
    ? new Date(coverage.until).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    : null;

  useEffect(() => {
    if (!visible) setForm(emptyForm);
  }, [visible]);

  if (!activeMed) {
    return (
      <View style={styles.emptyContainer}>
        <AppIcon name="cube" size={44} />
        <Text style={styles.emptyTitle}>Nenhum tratamento ativo</Text>
        <Text style={styles.emptyDesc}>Cadastre um tratamento em Ajustes para controlar o estoque.</Text>
      </View>
    );
  }

  const openNew = () => {
    setForm({ ...emptyForm, purchaseDate: Date.now() });
    setVisible(true);
  };

  const openEdit = (item: (typeof items)[number]) => {
    setForm({
      id: item.id,
      dosesTotal: item.dosesTotal != null ? String(item.dosesTotal) : '',
      dosesRemaining: String(item.dosesRemaining),
      doseAmount: item.doseAmount != null ? String(item.doseAmount).replace('.', ',') : '',
      price: item.price != null ? String(item.price).replace('.', ',') : '',
      purchaseDate: item.purchaseDate,
      expiryDate: item.expiryDate ?? null,
      notes: item.notes ?? '',
    });
    setVisible(true);
  };

  const handleSave = async () => {
    const total = form.dosesTotal.trim() ? Number(form.dosesTotal.replace(',', '.')) : null;
    const remaining = Number(form.dosesRemaining.replace(',', '.'));
    const price = form.price.trim() ? Number(form.price.replace(',', '.')) : null;
    const doseAmountRaw = form.doseAmount.trim() ? Number(form.doseAmount.replace(',', '.')) : null;

    if (!Number.isFinite(remaining) || remaining < 0 || !Number.isInteger(remaining)) {
      AppAlert.alert('Doses inválidas', 'Informe quantas doses restam (número inteiro, 0 ou mais).');
      return;
    }
    if (total != null && (!Number.isFinite(total) || total <= 0 || total < remaining)) {
      AppAlert.alert('Doses inválidas', 'O total comprado precisa ser maior ou igual às doses restantes.');
      return;
    }
    if (doseAmountRaw != null && (!Number.isFinite(doseAmountRaw) || doseAmountRaw <= 0)) {
      AppAlert.alert('Dosagem inválida', 'Informe a dosagem do lote em ' + (activeMed?.doseUnit ?? 'mg') + ' ou deixe em branco.');
      return;
    }
    if (price != null && (!Number.isFinite(price) || price < 0)) {
      AppAlert.alert('Preço inválido', 'Informe um preço válido ou deixe em branco.');
      return;
    }

    try {
      await saveItem.mutateAsync({
        id: form.id || undefined,
        userMedicationId: activeMed.id,
        dosesTotal: total != null ? Math.round(total) : null,
        dosesRemaining: Math.round(remaining),
        expiryDate: form.expiryDate,
        doseAmount: doseAmountRaw,
        doseUnit: doseAmountRaw != null ? activeMed?.doseUnit ?? 'mg' : null,
        price,
        purchaseDate: form.purchaseDate,
        notes: form.notes.trim() || null,
      });
      setVisible(false);
      AppAlert.alert('Salvo', 'Estoque atualizado.');
    } catch (error) {
      AppAlert.alert('Erro ao salvar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  };

  const handleDelete = (item: (typeof items)[number]) => {
    AppAlert.alert('Excluir item', 'Remover este item do estoque?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => deleteItem.mutate(item.id) },
    ]);
  };

  const warningLabel = (warning: RestockAlert) =>
    warning.kind === 'expired' ? 'Vencido' : warning.kind === 'expiring' ? 'Validade' : warning.kind === 'refill-soon' ? 'Repor' : warning.kind === 'dosage' ? 'Dosagem' : 'Estoque';

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={<>Estoque e custo</>}
        subtitle={<>Doses disponíveis, validade e gasto do tratamento</>}
        action={
          <Button variant="primary" size="small" onPress={openNew}>
            <Ionicons name="add-outline" size={16} color="#fff" />
            <Text> Adicionar</Text>
          </Button>
        }
      />

      <View style={styles.grid}>
        <Card style={styles.statCard} tone="stock">
          <View style={[styles.statIcon, { width: 38, height: 38, backgroundColor: categoryInk.stock }]}>
            <AppIcon name="cube" size={19} color="#ffffff" />
          </View>
          <Text style={[styles.statValue, { color: colors.text }]}>{doses}</Text>
          <Text style={[styles.statLabel, { color: categoryInk.stock }]}>Doses restantes</Text>
          {coverageDate ? <Text style={[styles.statHint, { color: colors.textBody }]}>dura até ~{coverageDate}</Text> : null}
        </Card>
        <Card style={styles.statCard} tone="money">
          <View style={[styles.statIcon, { width: 38, height: 38, backgroundColor: categoryInk.money }]}>
            <AppIcon name="card" size={19} color="#ffffff" />
          </View>
          <Text style={[styles.statValue, { color: colors.text }]}>{formatCurrency(monthSpent)}</Text>
          <Text style={[styles.statLabel, { color: categoryInk.money }]}>Gasto no mês</Text>
          <Text style={[styles.statHint, { color: colors.textBody }]}>total: {formatCurrency(spent)}</Text>
        </Card>
        <Card style={styles.statCard} tone="pressure">
          <View style={[styles.statIcon, { width: 38, height: 38, backgroundColor: categoryInk.pressure }]}>
            <AppIcon name="wallet" size={19} color="#ffffff" />
          </View>
          <Text style={[styles.statValue, { color: colors.text }]}>{appliedCost != null ? formatCurrency(appliedCost) : '—'}</Text>
          <Text style={[styles.statLabel, { color: categoryInk.pressure }]}>Custo por dose aplicada</Text>
          <Text style={[styles.statHint, { color: colors.textBody }]}>{appliedCount} aplicada(s)</Text>
        </Card>
        <Card style={styles.statCard} tone="glucose">
          <View style={[styles.statIcon, { width: 38, height: 38, backgroundColor: categoryInk.glucose }]}>
            <AppIcon name="pricetag" size={19} color="#ffffff" />
          </View>
          <Text style={[styles.statValue, { color: colors.text }]}>{averageCost != null ? formatCurrency(averageCost) : '—'}</Text>
          <Text style={[styles.statLabel, { color: categoryInk.glucose }]}>Custo médio/dose do lote</Text>
        </Card>
      </View>

      {warnings.length > 0 && (
        <Card style={styles.warningCard} tone="effect">
          <View style={styles.warningHeader}>
            <ToneIcon name="alert-circle" tone="effect" size={16} boxSize={30} />
            <Text style={[styles.warningTitle, { color: categoryInk.effect }]}>Avisos de reposição</Text>
          </View>
          {warnings.map((warning, index) => (
            <View key={`${warning.itemId}-${warning.kind}-${index}`} style={styles.warningRow}>
              <Text style={styles.warningTag}>{warningLabel(warning)}</Text>
              <Text style={[styles.warningText, { color: colors.textBody }]}>{warning.message}</Text>
            </View>
          ))}
          <Text style={[styles.warningHint, { color: colors.textBody }]}>
            Cada aplicação registrada desconta 1 dose do lote com validade mais próxima.
          </Text>
        </Card>
      )}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <ToneIcon name="cube" tone="stock" />
            <Text style={styles.sectionTitle}>Itens</Text>
          </View>
          <Text style={styles.sectionCount}>{items.length}</Text>
        </View>
        {items.length === 0 ? (
          <Card style={styles.emptyCard} tone="stock">
            <View style={[styles.emptyIconBox, { backgroundColor: categoryInk.stock }]}>
              <AppIcon name="cube" size={26} color="#ffffff" />
            </View>
            <Text style={styles.emptyText}>Nenhum item de estoque</Text>
            <Text style={styles.emptyDesc}>
              Registre a compra para acompanhar doses, validade e custo por aplicação.
            </Text>
            <Button variant="primary" size="small" onPress={openNew}>
              Adicionar item
            </Button>
          </Card>
        ) : (
          <View style={styles.list}>
            {activeItems.map((item) => {
              const perDose = costPerDose(item);
              const isLow = item.dosesRemaining <= 2;
              const expired = item.expiryDate != null && item.expiryDate < Date.now();
              const expiring =
                !expired &&
                item.expiryDate != null &&
                item.expiryDate < Date.now() + expiryDays * DAY_MS;
              const expiryDaysLeft = item.expiryDate != null ? Math.ceil((item.expiryDate - Date.now()) / DAY_MS) : null;
              const total = item.dosesTotal ?? Math.max(item.dosesRemaining, 1);
              const ratio = total > 0 ? Math.min(1, item.dosesRemaining / total) : 0;
              const accent = expired ? '#ef4444' : isLow ? '#f97316' : '#16a34a';
              const itemTone: CategoryTone = expired ? 'alert' : isLow ? 'glucose' : 'stock';

              return (
                <Card
                  key={item.id}
                  tone={itemTone}
                  style={[styles.itemCard, { borderLeftWidth: 4, borderLeftColor: accent }]}
                >
                  <View style={styles.itemHeader}>
                    <View style={styles.itemTitleWrap}>
                      <Text style={[styles.itemTitle, { color: colors.text }]}>
                        {item.dosesRemaining}
                        {item.dosesTotal != null ? ` de ${item.dosesTotal}` : ''}{' '}
                        {item.dosesRemaining === 1 ? 'dose' : 'doses'}
                      </Text>
                      <View style={styles.itemBadges}>
                        {isLow && (
                          <Badge variant={item.dosesRemaining === 0 ? 'danger' : 'warning'} size="small">
                            {item.dosesRemaining === 0 ? 'Sem doses' : 'Baixo'}
                          </Badge>
                        )}
                        {expired && (
                          <Badge variant="danger" size="small">
                            {expiryDaysLeft != null && expiryDaysLeft < 0
                              ? `Vencido há ${Math.abs(expiryDaysLeft)} dia(s)`
                              : 'Vencido'}
                          </Badge>
                        )}
                        {expiring && expiryDaysLeft != null && (
                          <Badge variant="warning" size="small">
                            {expiryDaysLeft === 0 ? 'Vence hoje' : `Vence em ${expiryDaysLeft} dia(s)`}
                          </Badge>
                        )}
                        {item.doseAmount != null && (
                          <Badge variant="info" size="small">
                            {String(item.doseAmount).replace('.', ',')} {item.doseUnit ?? activeMed?.doseUnit ?? 'mg'}
                          </Badge>
                        )}
                      </View>
                    </View>
                    <View style={styles.itemActions}>
                      <TouchableOpacity
                        style={styles.iconButton}
                        onPress={() => openEdit(item)}
                        accessibilityRole="button"
                        accessibilityLabel="Editar item de estoque"
                      >
                        <Ionicons name="create-outline" size={17} color="#3b82f6" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.iconButton}
                        onPress={() => handleDelete(item)}
                        accessibilityRole="button"
                        accessibilityLabel="Excluir item de estoque"
                      >
                        <Ionicons name="trash-outline" size={17} color="#ef4444" />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={[styles.progressTrack, { backgroundColor: softTrack }]}>
                    <View style={[styles.progressFill, { width: `${Math.round(ratio * 100)}%`, backgroundColor: accent }]} />
                  </View>
                  <Text style={[styles.progressLabel, { color: colors.textBody }]}>
                    {item.dosesTotal != null
                      ? `${Math.round(ratio * 100)}% do lote disponível`
                      : `${item.dosesRemaining} dose(s) em estoque`}
                  </Text>

                  <View style={styles.metaGrid}>
                    <View style={styles.metaItem}>
                      <Text style={styles.metaLabel}>Compra</Text>
                      <Text style={styles.metaValue}>{formatDateOnly(item.purchaseDate)}</Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Text style={styles.metaLabel}>Validade</Text>
                      <Text style={styles.metaValue}>
                        {item.expiryDate ? formatDateOnly(item.expiryDate) : '—'}
                      </Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Text style={styles.metaLabel}>Pago</Text>
                      <Text style={styles.metaValue}>
                        {item.price != null ? formatCurrency(item.price) : '—'}
                      </Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Text style={styles.metaLabel}>Por dose</Text>
                      <Text style={styles.metaValue}>
                        {perDose != null ? formatCurrency(perDose) : '—'}
                      </Text>
                    </View>
                  </View>

                  {item.notes ? <Text style={styles.itemNotes}>{item.notes}</Text> : null}
                </Card>
              );
            })}
          </View>
        )}
      </View>

      {archivedItems.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <ToneIcon name="archive" tone="calendar" />
              <Text style={styles.sectionTitle}>Lotes arquivados</Text>
            </View>
            <Text style={styles.sectionCount}>{archivedItems.length}</Text>
          </View>
          <Card padding={0} tone="calendar">
            {archivedPage.visibleItems.map((item, index) => (
              <View key={item.id} style={[styles.historyRowCompact, index > 0 && styles.rowBorder]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.historyDoseCompact}>
                    {item.dosesRemaining} dose(s) · {item.price != null ? formatCurrency(item.price) : 'sem preço'}
                  </Text>
                  <Text style={styles.historyMetaCompact}>
                    Arquivado · fora dos alertas e do saldo; continua no gasto total
                  </Text>
                </View>
                <Button variant="ghost" size="small" onPress={() => setArchived.mutate({ ids: [item.id], archived: false })}>
                  Reativar
                </Button>
              </View>
            ))}
          </Card>
          <HistoryFooter
            shown={archivedPage.shownCount}
            total={archivedPage.total}
            onShowMore={archivedPage.showMore}
            onCollapse={archivedPage.collapse}
            pageSize={6}
          />
        </View>
      )}

      <Modal visible={visible} animationType="slide" transparent onRequestClose={() => setVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={{ flex: 1 }} onPress={() => setVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{form.id ? 'Editar item' : 'Novo item de estoque'}</Text>
              <TouchableOpacity onPress={() => setVisible(false)} hitSlop={12}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.modalBody}>
              <View style={styles.formRow}>
                <Input
                  label="Doses compradas"
                  value={form.dosesTotal}
                  onChangeText={(value) => setForm({ ...form, dosesTotal: value })}
                  keyboardType="numeric"
                  placeholder="Ex.: 4"
                  style={{ flex: 1 }}
                />
                <Input
                  label="Doses restantes *"
                  value={form.dosesRemaining}
                  onChangeText={(value) => setForm({ ...form, dosesRemaining: value })}
                  keyboardType="numeric"
                  placeholder="Ex.: 3"
                  style={{ flex: 1 }}
                />
              </View>
              <Input
                label={`Dosagem do lote (${activeMed?.doseUnit ?? 'mg'}, opcional)`}
                value={form.doseAmount}
                onChangeText={(value) => setForm({ ...form, doseAmount: value })}
                keyboardType="decimal-pad"
                placeholder="Ex.: 2,5"
                helperText="Ajuda a avisar quando uma dose agendada não tiver lote nessa dosagem."
              />
              <Input
                label="Preço pago (total)"
                value={form.price}
                onChangeText={(value) => setForm({ ...form, price: value })}
                keyboardType="decimal-pad"
                placeholder="Ex.: 350,00"
              />
              <DateField
                label="Data da compra"
                value={form.purchaseDate}
                onChange={(ms) => setForm({ ...form, purchaseDate: ms })}
              />
              <DateField
                label="Validade (opcional)"
                value={form.expiryDate}
                onChange={(ms) => setForm({ ...form, expiryDate: ms })}
              />
              <Input
                label="Observações"
                value={form.notes}
                onChangeText={(value) => setForm({ ...form, notes: value })}
                placeholder="Lote, farmácia, desconto..."
                multiline
                numberOfLines={2}
              />
              <Text style={styles.modalHint}>
                Cada aplicação registrada desconta 1 dose do lote com validade mais próxima.
              </Text>
            </ScrollView>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setVisible(false)}>Cancelar</Button>
              <Button variant="primary" onPress={handleSave} loading={saveItem.isPending}>Salvar</Button>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  statCard: { flexBasis: '30%', flexGrow: 1, minWidth: 140, padding: 14, gap: 4 },
  statIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  statValue: { fontSize: 20, fontWeight: '800', color: '#18181b' },
  statLabel: { fontSize: 10.5, fontWeight: '600', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  statHint: { fontSize: 10.5, color: '#737373', marginTop: 2, textAlign: 'center' },
  historyRowCompact: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#ececec' },
  historyDoseCompact: { fontSize: 13.5, fontWeight: '600', color: '#171717' },
  historyMetaCompact: { fontSize: 11.5, color: '#737373', marginTop: 1 },
  warningCard: { padding: 14, gap: 8, backgroundColor: '#fff7ed', borderColor: '#fed7aa', borderWidth: 1 },
  warningHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  warningTitle: { fontSize: 14, fontWeight: '700', color: '#9a3412' },
  warningRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  warningTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#9a3412',
    backgroundColor: '#ffedd5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
    textTransform: 'uppercase',
  },
  warningText: { flex: 1, fontSize: 12.5, color: '#7c2d12', lineHeight: 18 },
  warningHint: { fontSize: 11, color: '#9a3412' },
  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  sectionCount: {
    fontSize: 11,
    fontWeight: '700',
    color: '#52525b',
    backgroundColor: '#eef2f7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  list: { gap: 10 },
  itemCard: { padding: 14, gap: 8 },
  itemHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  itemTitleWrap: { flex: 1, gap: 4 },
  itemTitle: { fontSize: 15.5, fontWeight: '700', color: '#18181b' },
  itemBadges: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  itemNotes: { fontSize: 12, color: '#52525b', fontStyle: 'italic' },
  itemActions: { flexDirection: 'row', gap: 6 },
  iconButton: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, borderColor: '#e4e9f0', alignItems: 'center', justifyContent: 'center' },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: '#eef2f7', overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
  progressLabel: { fontSize: 10.5, color: '#71717a' },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 2 },
  metaItem: { minWidth: 80, flexGrow: 1 },
  metaLabel: { fontSize: 10, fontWeight: '700', color: '#a1a1aa', textTransform: 'uppercase', letterSpacing: 0.4 },
  metaValue: { fontSize: 12.5, fontWeight: '600', color: '#3f3f46', marginTop: 1 },
  emptyCard: { padding: 28, alignItems: 'center', gap: 6 },
  emptyIconBox: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#f0fdf4', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyText: { fontSize: 15, fontWeight: '600', color: '#3f3f46' },
  emptyDesc: { fontSize: 12.5, color: '#71717a', textAlign: 'center', maxWidth: 320 },
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8, backgroundColor: '#f2f5f9' },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '90%', width: '100%', maxWidth: 620, alignSelf: 'center' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#18181b' },
  modalBody: { padding: 20, gap: 14 },
  formRow: { flexDirection: 'row', gap: 12 },
  modalHint: { fontSize: 11.5, color: '#71717a' },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: '#e4e9f0' },
});
