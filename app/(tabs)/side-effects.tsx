'use client';

import { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, AppAlert, AppIcon } from '@/components/ui';
import { formatDate, generateId } from '@/utils/format';
import { useActiveMedication, useSideEffects, useActiveSideEffects, useCreateSideEffect, useUpdateSideEffect, useDeleteSideEffect, useResolveSideEffect, useCommonSideEffects } from '@/hooks';
import { themed, useTheme } from '@/theme';

const SEVERITY_COLORS = {
  mild: { bg: '#dcfce7', text: '#166534', label: 'Leve' },
  moderate: { bg: '#fff7ed', text: '#9a3412', label: 'Moderado' },
  severe: { bg: '#fef2f2', text: '#991b1b', label: 'Severo' },
};

export default function SideEffectsScreen() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: sideEffects = [] } = useSideEffects(activeMed?.id);
  const { data: activeSE = [] } = useActiveSideEffects(activeMed?.id);
  const { data: commonEffects } = useCommonSideEffects();
  const createSE = useCreateSideEffect();
  const updateSE = useUpdateSideEffect();
  const deleteSE = useDeleteSideEffect();
  const resolveSE = useResolveSideEffect();

  const [showModal, setShowModal] = useState(false);
  const [editingSE, setEditingSE] = useState<typeof sideEffects[0] | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [resolvedLimit, setResolvedLimit] = useState(10);
  const [formData, setFormData] = useState({
    name: '',
    severity: 'mild' as 'mild' | 'moderate' | 'severe',
    notes: '',
  });

  const resolvedEffects = sideEffects.filter(se => se.endedAt).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));

  const resetForm = () => {
    setFormData({ name: '', severity: 'mild', notes: '' });
    setEditingSE(null);
  };

  const handleSave = async () => {
    if (!activeMed) return;
    if (!formData.name.trim()) {
      AppAlert.alert('Campo obrigatório', 'Informe o nome do efeito.');
      return;
    }
    if (editingSE) {
      await updateSE.mutateAsync({ id: editingSE.id, data: formData });
    } else {
      await createSE.mutateAsync({
        id: generateId(),
        userMedicationId: activeMed.id,
        injectionId: null,
        name: formData.name.trim(),
        severity: formData.severity,
        startedAt: Date.now(),
        endedAt: null,
        notes: formData.notes || null,
      });
    }
    setShowModal(false);
    resetForm();
  };

  const handleResolve = (se: typeof sideEffects[0]) => {
    AppAlert.alert('Resolver efeito', `Marcar "${se.name}" como resolvido?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Resolver', onPress: () => resolveSE.mutate(se.id), style: 'destructive' },
    ]);
  };

  const handleDelete = (se: typeof sideEffects[0]) => {
    AppAlert.alert('Excluir', `Excluir "${se.name}" permanentemente?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', onPress: () => deleteSE.mutate(se.id), style: 'destructive' },
    ]);
  };

  const openEditModal = (se: typeof sideEffects[0]) => {
    setEditingSE(se);
    setFormData({ name: se.name, severity: se.severity, notes: se.notes || '' });
    setShowModal(true);
  };

  if (!activeMed) {
    return (
      <View style={styles.emptyContainer}>
        <AppIcon name="alert-circle" size={44} />
        <Text style={styles.emptyTitle}>Nenhum medicamento ativo</Text>
        <Text style={styles.emptyDesc}>Configure seu medicamento em Ajustes</Text>
        <Button variant="primary" onPress={() => router.push('/settings')}>
          Ir para Ajustes
        </Button>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.pageTitle}>Efeitos Colaterais</Text>
          <Text style={styles.pageSubtitle}>Registre e acompanhe sintomas</Text>
        </View>
        <Button variant="primary" onPress={() => setShowModal(true)}>
          <Ionicons name="add-outline" size={18} color="#fff" />
          <Text> Novo</Text>
        </Button>
      </View>

      {/* Filtros rápidos */}
      <View style={styles.filterRow}>
        {([
          { id: 'all', label: `Todos (${sideEffects.length})` },
          { id: 'active', label: `Ativos (${activeSE.length})` },
          { id: 'resolved', label: `Resolvidos (${resolvedEffects.length})` },
        ] as const).map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[styles.filterChip, filter === item.id && styles.filterChipActive]}
            onPress={() => setFilter(item.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === item.id }}
          >
            <Text style={[styles.filterChipText, filter === item.id && styles.filterChipTextActive]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Efeitos Ativos */}
      {filter !== 'resolved' && (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Ativos ({activeSE.length})</Text>
        </View>
        {activeSE.length === 0 ? (
          <Card style={styles.emptyCard}>
            <AppIcon name="checkmark-circle" size={44} />
            <Text style={styles.emptyText}>Nenhum efeito ativo no momento</Text>
            <Text style={styles.emptyDesc}>Ótimo! Continue acompanhando</Text>
          </Card>
        ) : (
          <View style={styles.list}>
            {activeSE.map(se => (
              <Card key={se.id} style={styles.seCard}>
                <View style={styles.seHeader}>
                  <View style={styles.seInfo}>
                    <Text style={styles.seName}>{se.name}</Text>
                    <Text style={styles.seDate}>Iniciado: {formatDate(se.startedAt)}</Text>
                  </View>
                  <Badge variant={se.severity === 'severe' ? 'danger' : se.severity === 'moderate' ? 'warning' : 'success'} size="medium">
                    {SEVERITY_COLORS[se.severity].label}
                  </Badge>
                </View>
                {se.notes && <Text style={styles.seNotes}>{se.notes}</Text>}
                <View style={styles.seActions}>
                  <Button variant="outline" size="small" onPress={() => handleResolve(se)}>
                    <Ionicons name="checkmark-circle-outline" size={16} color="#16a34a" />
                    <Text> Resolver</Text>
                  </Button>
                  <Button variant="outline" size="small" onPress={() => openEditModal(se)}>
                    <Ionicons name="create-outline" size={16} color="#3b82f6" />
                    <Text> Editar</Text>
                  </Button>
                  <Button variant="outline" size="small" onPress={() => handleDelete(se)}>
                    <Ionicons name="trash-outline" size={16} color="#ef4444" />
                    <Text> Excluir</Text>
                  </Button>
                </View>
              </Card>
            ))}
          </View>
        )}
      </View>
      )}

      {/* Efeitos Resolvidos */}
      {(filter === 'resolved' || resolvedEffects.length > 0) && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Resolvidos ({resolvedEffects.length})</Text>
          {resolvedEffects.length === 0 ? (
            <Card style={styles.emptyCard}>
              <AppIcon name="time" size={44} />
              <Text style={styles.emptyText}>Nenhum efeito resolvido ainda</Text>
            </Card>
          ) : (
          <View style={styles.list}>
            {resolvedEffects.slice(0, resolvedLimit).map(se => (
              <Card key={se.id} style={styles.seCardResolved}>
                <View style={styles.seResolvedRow}>
                  <View style={styles.seInfo}>
                    <Text style={styles.seNameResolved}>{se.name}</Text>
                    <View style={styles.seMeta}>
                      <Text style={styles.seDate}>Início: {formatDate(se.startedAt)}</Text>
                      <Text style={styles.seDate}>Fim: {formatDate(se.endedAt || 0)}</Text>
                      {se.durationHours && <Text style={styles.seDate}>Duração: {se.durationHours}h</Text>}
                    </View>
                  </View>
                  <Badge variant={se.severity === 'severe' ? 'danger' : se.severity === 'moderate' ? 'warning' : 'success'} size="small">
                    {SEVERITY_COLORS[se.severity].label}
                  </Badge>
                  <TouchableOpacity
                    onPress={() => handleDelete(se)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Excluir ${se.name}`}
                  >
                    <Ionicons name="trash-outline" size={18} color="#ef4444" />
                  </TouchableOpacity>
                </View>
              </Card>
            ))}
            {resolvedEffects.length > resolvedLimit && (
              <Button
                variant="ghost"
                size="small"
                onPress={() => setResolvedLimit((limit) => limit + 20)}
              >
                Mostrar mais ({resolvedEffects.length - resolvedLimit})
              </Button>
            )}
          </View>
          )}
        </View>
      )}

      {/* Efeitos Comuns Sugeridos */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Efeitos Comuns (toque para adicionar)</Text>
        <View style={styles.commonGrid}>
          {commonEffects.map(effect => (
            <TouchableOpacity
              key={effect}
              style={styles.commonChip}
              onPress={() => {
                setFormData({ name: effect, severity: 'mild', notes: '' });
                setShowModal(true);
              }}
            >
              <Text style={styles.commonChipText}>{effect}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Modal Novo/Editar */}
      <Modal visible={showModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setShowModal(false);
              resetForm();
            }}
          />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingSE ? 'Editar Efeito' : 'Novo Efeito Colateral'}</Text>
              <TouchableOpacity onPress={() => { setShowModal(false); resetForm(); }}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <Input
                label="Nome do efeito"
                value={formData.name}
                onChangeText={v => setFormData({ ...formData, name: v })}
                placeholder="Ex: Náusea, Dor de cabeça..."
                autoCapitalize="words"
              />

              <Text style={styles.modalSectionTitle}>Severidade</Text>
              <View style={styles.severityOptions}>
                {(['mild', 'moderate', 'severe'] as const).map(sev => (
                  <TouchableOpacity
                    key={sev}
                    style={[
                      styles.severityOption,
                      formData.severity === sev && styles.severityOptionSelected,
                    ]}
                    onPress={() => setFormData({ ...formData, severity: sev })}
                  >
                    <View style={[styles.severityDot, { backgroundColor: SEVERITY_COLORS[sev].text }]} />
                    <Text style={[
                      styles.severityLabel,
                      formData.severity === sev && styles.severityLabelSelected,
                    ]}>
                      {SEVERITY_COLORS[sev].label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Observações (opcional)"
                value={formData.notes}
                onChangeText={v => setFormData({ ...formData, notes: v })}
                placeholder="Detalhes, horário, intensidade..."
                multiline
                numberOfLines={4}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => { setShowModal(false); resetForm(); }}>
                Cancelar
              </Button>
              <Button variant="primary" onPress={handleSave} loading={createSE.isPending || updateSE.isPending}>
                {editingSE ? 'Salvar' : 'Adicionar'}
              </Button>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = themed({
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#f2f5f9' },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center', marginBottom: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 14, color: '#71717a', marginTop: 2 },
  section: { gap: 12 },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#e4e9f0',
    backgroundColor: '#fff',
  },
  filterChipActive: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  filterChipText: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  filterChipTextActive: { color: '#16a34a' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  emptyCard: { padding: 30, alignItems: 'center' },
  emptyText: { fontSize: 16, fontWeight: '600', color: '#3f3f46', marginTop: 8, marginBottom: 4 },
  list: { gap: 10 },
  seCard: { padding: 16 },
  seHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  seInfo: { flex: 1 },
  seName: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  seDate: { fontSize: 12, color: '#71717a', marginTop: 2 },
  seNotes: { fontSize: 13, color: '#52525b', marginBottom: 12, fontStyle: 'italic' },
  seActions: { flexDirection: 'row', gap: 8 },
  seCardResolved: { padding: 16, backgroundColor: '#f2f5f9' },
  seResolvedRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  seNameResolved: { fontSize: 15, fontWeight: '600', color: '#52525b' },
  seMeta: { flexDirection: 'row', gap: 12, marginTop: 4, flexWrap: 'wrap' },
  commonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  commonChip: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e9f0', borderRadius: 20 },
  commonChipText: { fontSize: 13, color: '#3f3f46' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20, alignSelf: 'stretch', },
  modalContent: { backgroundColor: '#fff', borderRadius: 20, width: '100%', maxHeight: '85%', maxWidth: 520, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 16 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  severityOptions: { flexDirection: 'row', gap: 12 },
  severityOption: { 
    flex: 1, 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 8, 
    padding: 16, 
    borderWidth: 2, 
    borderColor: '#e4e9f0', 
    borderRadius: 12,
  },
  severityOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  severityDot: { width: 12, height: 12, borderRadius: 6 },
  severityLabel: { fontSize: 14, fontWeight: '600', color: '#3f3f46' },
  severityLabelSelected: { color: '#16a34a' },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: '#e4e9f0' },
});