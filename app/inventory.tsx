import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppAlert, Badge, Button, Card, DateField, Input, ScreenHeader } from '@/components/ui';
import { formatCurrency, formatDateOnly } from '@/utils/format';
import {
  costPerDose,
  inventoryWarnings,
  totalDoses,
  totalSpent,
  type InventoryWarning,
} from '@/utils/inventory';
import { useActiveMedication, useDeleteInventoryItem, useInventory, useSaveInventoryItem } from '@/hooks';
import { themed, useTheme } from '@/theme';

const emptyForm = {
  id: '',
  dosesTotal: '',
  dosesRemaining: '',
  price: '',
  purchaseDate: Date.now(),
  expiryDate: null as number | null,
  notes: '',
};

export default function InventoryScreen() {
  useTheme();
  const { data: activeMed } = useActiveMedication();
  const { data: items = [] } = useInventory(activeMed?.id);
  const saveItem = useSaveInventoryItem();
  const deleteItem = useDeleteInventoryItem();

  const [visible, setVisible] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const warnings = useMemo(() => inventoryWarnings(items), [items]);
  const spent = totalSpent(items);
  const doses = totalDoses(items);
  const averageCost = doses > 0 && spent > 0 ? spent / doses : null;

  useEffect(() => {
    if (!visible) setForm(emptyForm);
  }, [visible]);

  if (!activeMed) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>📦</Text>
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

    if (!Number.isFinite(remaining) || remaining < 0 || !Number.isInteger(remaining)) {
      AppAlert.alert('Doses inválidas', 'Informe quantas doses restam (número inteiro, 0 ou mais).');
      return;
    }
    if (total != null && (!Number.isFinite(total) || total <= 0 || total < remaining)) {
      AppAlert.alert('Doses inválidas', 'O total comprado precisa ser maior ou igual às doses restantes.');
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

  const warningLabel = (warning: InventoryWarning) =>
    warning.kind === 'expired' ? 'Vencido' : warning.kind === 'expiring' ? 'Validade' : 'Estoque';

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
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{doses}</Text>
          <Text style={styles.statLabel}>Doses restantes</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{formatCurrency(spent)}</Text>
          <Text style={styles.statLabel}>Gasto total</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{averageCost != null ? formatCurrency(averageCost) : '—'}</Text>
          <Text style={styles.statLabel}>Custo médio/dose</Text>
        </Card>
      </View>

      {warnings.length > 0 && (
        <Card style={styles.warningCard}>
          <Text style={styles.warningTitle}>Avisos de reposição</Text>
          {warnings.map((warning, index) => (
            <Text key={`${warning.itemId}-${warning.kind}-${index}`} style={styles.warningText}>
              • {warningLabel(warning)}: {warning.message}
            </Text>
          ))}
          <Text style={styles.warningHint}>
            O aviso do sistema para reposição será agendado na etapa de lembretes.
          </Text>
        </Card>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Itens ({items.length})</Text>
        {items.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>📦</Text>
            <Text style={styles.emptyText}>Nenhum item de estoque</Text>
            <Text style={styles.emptyDesc}>Adicione a quantidade comprada para acompanhar as doses.</Text>
          </Card>
        ) : (
          <View style={styles.list}>
            {items.map((item) => {
              const perDose = costPerDose(item);
              const isLow = item.dosesRemaining <= 2;
              return (
                <Card key={item.id} style={styles.itemCard}>
                  <View style={styles.itemHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>
                        {item.dosesRemaining}
                        {item.dosesTotal != null ? ` de ${item.dosesTotal}` : ''} dose(s)
                      </Text>
                      <Text style={styles.itemMeta}>
                        Compra {formatDateOnly(item.purchaseDate)}
                        {item.expiryDate ? ` • Validade ${formatDateOnly(item.expiryDate)}` : ''}
                      </Text>
                      <Text style={styles.itemMeta}>
                        {item.price != null ? `Pago ${formatCurrency(item.price)}` : 'Preço não informado'}
                        {perDose != null ? ` • ${formatCurrency(perDose)}/dose` : ''}
                      </Text>
                      {item.notes ? <Text style={styles.itemNotes}>{item.notes}</Text> : null}
                    </View>
                    {isLow && <Badge variant={item.dosesRemaining === 0 ? 'danger' : 'warning'} size="small">Baixo</Badge>}
                  </View>
                  <View style={styles.itemActions}>
                    <Button variant="outline" size="small" onPress={() => openEdit(item)}>
                      <Ionicons name="create-outline" size={16} color="#3b82f6" />
                      <Text> Editar</Text>
                    </Button>
                    <Button variant="outline" size="small" onPress={() => handleDelete(item)}>
                      <Ionicons name="trash-outline" size={16} color="#ef4444" />
                      <Text> Excluir</Text>
                    </Button>
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </View>

      <Modal visible={visible} animationType="slide" transparent onRequestClose={() => setVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={{ flex: 1 }} onPress={() => setVisible(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{form.id ? 'Editar item' : 'Novo item de estoque'}</Text>
              <TouchableOpacity onPress={() => setVisible(false)} hitSlop={12}>
                <Ionicons name="close-outline" size={24} color="#71717a" />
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
                Cada aplicação registrada desconta 1 dose do item mais antigo com saldo.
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
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flex: 1, minWidth: 140, paddingVertical: 16, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 18, fontWeight: '800', color: '#18181b' },
  statLabel: { fontSize: 10.5, fontWeight: '600', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  warningCard: { padding: 16, gap: 4, backgroundColor: '#fff7ed', borderColor: '#fed7aa', borderWidth: 1 },
  warningTitle: { fontSize: 14, fontWeight: '700', color: '#9a3412' },
  warningText: { fontSize: 12.5, color: '#7c2d12', lineHeight: 18 },
  warningHint: { fontSize: 11, color: '#9a3412', marginTop: 4 },
  section: { gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  list: { gap: 10 },
  itemCard: { padding: 16, gap: 10 },
  itemHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: '#18181b' },
  itemMeta: { fontSize: 12, color: '#71717a', marginTop: 2 },
  itemNotes: { fontSize: 12, color: '#52525b', marginTop: 4, fontStyle: 'italic' },
  itemActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  emptyCard: { padding: 32, alignItems: 'center', gap: 6 },
  emptyIcon: { fontSize: 36 },
  emptyText: { fontSize: 15, fontWeight: '600', color: '#3f3f46' },
  emptyDesc: { fontSize: 12.5, color: '#71717a', textAlign: 'center' },
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8, backgroundColor: '#fafafa' },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '90%', width: '100%', maxWidth: 620, alignSelf: 'center' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e4e7' },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#18181b' },
  modalBody: { padding: 20, gap: 14 },
  formRow: { flexDirection: 'row', gap: 12 },
  modalHint: { fontSize: 11.5, color: '#71717a' },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: '#e4e4e7' },
});
