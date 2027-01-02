'use client';

import { useState, useEffect, useRef } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, Pressable, TouchableOpacity } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Button, Input, Badge, AppAlert, AppIcon, DateField, TimeField } from '@/components/ui';
import { formatDate, formatDose, generateId, parseJson } from '@/utils/format';
import { buildApplicationTimestamp, combineDateAndTime, timeValueFor } from '@/utils/dateTime';
import { ALL_FRONT_SITE_IDS, recommendedSiteId, resolveRotationCycle } from '@/utils/rotation';
import { useActiveMedication, useInjections, useInjection, useSideEffects, useCreateSideEffect, useAdministerInjection, useSkipInjection, useDeleteInjection, useResolveSideEffect, useUpdateInjection, useSettings } from '@/hooks';
import { themed, useTheme } from '@/theme';

const INJECTION_SITES = [
  { id: 'abdomen_left', label: 'Abdômen Esquerdo' },
  { id: 'abdomen_right', label: 'Abdômen Direito' },
  { id: 'thigh_left', label: 'Coxa Esquerda' },
  { id: 'thigh_right', label: 'Coxa Direita' },
  { id: 'arm_left', label: 'Braço Esquerdo' },
  { id: 'arm_right', label: 'Braço Direito' },
];

const STATUS_CONFIG = {
  pending: { label: 'Pendente', color: '#f97316', bg: '#fff7ed' },
  administered: { label: 'Realizada', color: '#16a34a', bg: '#dcfce7' },
  skipped: { label: 'Pulada', color: '#6b7280', bg: '#eef2f7' },
  missed: { label: 'Perdida', color: '#ef4444', bg: '#fef2f2' },
};

export default function InjectionDetailScreen() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const params = useLocalSearchParams();
  const injectionId = params.id as string;
  
  const { data: activeMed } = useActiveMedication();
  const { data: injectionsList = [] } = useInjections(activeMed?.id);
  const { data: sideEffects = [] } = useSideEffects(activeMed?.id, injectionId);
  const administerInjection = useAdministerInjection();
  const skipInjection = useSkipInjection();
  const deleteInjection = useDeleteInjection();
  const updateInjection = useUpdateInjection();
  const { data: settings } = useSettings();
  const [savingDose, setSavingDose] = useState(false);
  const resolveSE = useResolveSideEffect();
  const createSE = useCreateSideEffect();

  const rotationAllowed = (() => {
    const fromCatalog = parseJson<string[]>(activeMed?.injectionSites ?? null, []);
    const source = Array.isArray(fromCatalog) && fromCatalog.length > 0 ? fromCatalog : [...ALL_FRONT_SITE_IDS];
    return source.filter((id) => (ALL_FRONT_SITE_IDS as readonly string[]).includes(id));
  })();
  const rotationCycle = resolveRotationCycle(
    rotationAllowed,
    Array.isArray(settings?.rotationCycle) ? (settings.rotationCycle as string[]) : null
  );
  const recommendedRotationSite = recommendedSiteId(
    rotationCycle,
    rotationCycle.map((id) => {
      const used = injectionsList.filter((i) => i.status === 'administered' && i.site === id);
      return {
        id,
        count: used.length,
        lastUsed: used.reduce((max, i) => Math.max(max, i.administeredAt ?? 0), 0),
      };
    })
  );

  const [injection, setInjection] = useState<typeof injectionsList[0] | null>(null);
  const [showAdministerModal, setShowAdministerModal] = useState(false);
  const [showSEModal, setShowSEModal] = useState(false);
  const [formData, setFormData] = useState(() => {
    const now = Date.now();
    return {
      dose: '',
      site: '',
      notes: '',
      administeredAt: now,
      administeredTime: timeValueFor(now, 15),
    };
  });
  // Edição da aplicação pendente: dose, data e horário programados.
  const [scheduledDose, setScheduledDose] = useState('');
  const [scheduledDate, setScheduledDate] = useState(() => Date.now());
  const [scheduledTime, setScheduledTime] = useState(() => timeValueFor(Date.now(), 15));
  // Edição de uma aplicação já registrada (data/horário reais, dose, local, notas).
  const [adminDose, setAdminDose] = useState('');
  const [adminSite, setAdminSite] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [adminDate, setAdminDate] = useState(() => Date.now());
  const [adminTime, setAdminTime] = useState(() => timeValueFor(Date.now(), 15));
  const [savingAdmin, setSavingAdmin] = useState(false);
  const hydratedKeyRef = useRef<string | null>(null);
  const notFoundAlertedRef = useRef(false);
  const [seFormData, setSEFormData] = useState({
    name: '',
    severity: 'mild' as 'mild' | 'moderate' | 'severe',
    notes: '',
  });

  // Busca direta por id: a lista por medicamento pode estar vazia no primeiro
  // render (ou a injeção pertencer a outro tratamento) e isso mandava voltar.
  const { data: found, isLoading: isLoadingInjection } = useInjection(injectionId);

  useEffect(() => {
    if (isLoadingInjection) return;
    if (!found) {
      if (!notFoundAlertedRef.current) {
        notFoundAlertedRef.current = true;
        AppAlert.alert('Aplicação não encontrada', 'Ela pode ter sido excluída.', [
          { text: 'OK', onPress: () => router.replace('/injections') },
        ]);
      }
      return;
    }
    notFoundAlertedRef.current = false;
    setInjection(found);
    // Só reidrata os formulários quando o registro muda de verdade (salvamento
    // ou troca de id/status), sem apagar o que está sendo digitado em refetches.
    const key = `${found.id}:${found.status}:${found.updatedAt ?? 0}:${found.administeredAt ?? 0}:${found.scheduledAt}`;
    if (hydratedKeyRef.current === key) return;
    hydratedKeyRef.current = key;
    if (found.status === 'pending') {
      setScheduledDose(String(found.dose).replace('.', ','));
      setScheduledDate(found.scheduledAt);
      setScheduledTime(timeValueFor(found.scheduledAt, 15));
      const now = Date.now();
      setFormData({
        dose: String(found.dose).replace('.', ','),
        site: found.site || recommendedRotationSite || '',
        notes: found.notes || '',
        administeredAt: now,
        administeredTime: timeValueFor(now, 15),
      });
    }
    if (found.status === 'administered') {
      setAdminDose(String(found.dose).replace('.', ','));
      setAdminSite(found.site || '');
      setAdminNotes(found.notes || '');
      const when = found.administeredAt ?? found.scheduledAt;
      setAdminDate(when);
      setAdminTime(timeValueFor(when, 15));
    }
  }, [injectionId, found, isLoadingInjection, router, recommendedRotationSite]);

  if (isLoadingInjection || !injection) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingText}>Carregando...</Text>
      </View>
    );
  }

  const statusConfig = STATUS_CONFIG[injection.status as keyof typeof STATUS_CONFIG];

  const openAdministerModal = () => {
    const now = Date.now();
    setFormData({
      dose: String(injection.dose).replace('.', ','),
      site: injection.site || recommendedRotationSite || '',
      notes: injection.notes || '',
      administeredAt: now,
      administeredTime: timeValueFor(now, 15),
    });
    setShowAdministerModal(true);
  };

  const handleAdminister = async () => {
    if (!formData.dose) {
      AppAlert.alert('Erro', 'Informe a dose');
      return;
    }
    const dose = parseFloat(String(formData.dose).replace(',', '.'));
    if (!Number.isFinite(dose) || dose <= 0) {
      AppAlert.alert('Dose inválida', 'Digite um número, por exemplo 2,5.');
      return;
    }
    const { timestamp: administeredAt, isFuture } = buildApplicationTimestamp(
      formData.administeredAt,
      formData.administeredTime
    );
    if (isFuture) {
      AppAlert.alert('Data inválida', 'A data e o horário da aplicação não podem estar no futuro.');
      return;
    }
    await administerInjection.mutateAsync({
      id: injection.id,
      administeredAt,
      site: formData.site || undefined,
      notes: formData.notes || undefined,
      // A dose aplicada editada era ignorada: o histórico mostrava a programada.
      dose,
      doseUnit: injection.doseUnit,
    });
    setShowAdministerModal(false);
  };

  // Pendente: salva dose + data/horário programados (permite reagendar/atrasar).
  const handleSaveScheduled = async () => {
    const dose = parseFloat(String(scheduledDose).replace(',', '.'));
    if (!Number.isFinite(dose) || dose <= 0) {
      AppAlert.alert('Dose inválida', 'Digite um número, por exemplo 2,5.');
      return;
    }
    const scheduledAt = combineDateAndTime(scheduledDate, scheduledTime);
    setSavingDose(true);
    try {
      await updateInjection.mutateAsync({ id: injection.id, data: { dose, scheduledAt } });
      AppAlert.alert(
        'aplicação atualizada',
        `Programada para ${formatDate(scheduledAt)} · ${formatDose(dose, injection.doseUnit)}.`
      );
    } catch (error) {
      AppAlert.alert(
        'Não foi possível salvar',
        error instanceof Error ? error.message : 'Tente novamente.'
      );
    } finally {
      setSavingDose(false);
    }
  };

  // Já aplicada: corrige a data/horário reais (inclusive retroativos), dose, local e notas.
  const handleSaveAdministered = async () => {
    const dose = parseFloat(String(adminDose).replace(',', '.'));
    if (!Number.isFinite(dose) || dose <= 0) {
      AppAlert.alert('Dose inválida', 'Digite um número, por exemplo 2,5.');
      return;
    }
    const { timestamp: administeredAt, isFuture } = buildApplicationTimestamp(adminDate, adminTime);
    if (isFuture) {
      AppAlert.alert('Data inválida', 'A data e o horário da aplicação não podem estar no futuro.');
      return;
    }
    setSavingAdmin(true);
    try {
      await updateInjection.mutateAsync({
        id: injection.id,
        data: {
          administeredAt,
          dose,
          site: adminSite || null,
          notes: adminNotes.trim() || null,
        },
      });
      AppAlert.alert(
        'aplicação atualizada',
        `Aplicada em ${formatDate(administeredAt)} · ${formatDose(dose, injection.doseUnit)}.`
      );
    } catch (error) {
      AppAlert.alert(
        'Não foi possível salvar',
        error instanceof Error ? error.message : 'Tente novamente.'
      );
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleSkip = () => {
    AppAlert.alert('Pular aplicação', 'Confirmar?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Pular', onPress: () => skipInjection.mutate(injection.id), style: 'destructive' },
    ]);
  };

  const handleDelete = () => {
    AppAlert.alert('Excluir', 'Remover esta aplicação permanentemente?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', onPress: async () => {
        await deleteInjection.mutateAsync(injection.id);
        router.replace('/injections');
      }, style: 'destructive' },
    ]);
  };

  const handleSESave = async () => {
    if (!seFormData.name.trim()) return;
    await createSE.mutateAsync({
      id: generateId(),
      injectionId: injection.id,
      userMedicationId: injection.userMedicationId,
      name: seFormData.name.trim(),
      severity: seFormData.severity,
      startedAt: Date.now(),
      endedAt: null,
      notes: seFormData.notes || null,
    });
    setShowSEModal(false);
    setSEFormData({ name: '', severity: 'mild', notes: '' });
  };

  const handleSEResolve = (se: typeof sideEffects[0]) => {
    AppAlert.alert('Resolver', `Marcar "${se.name}" como resolvido?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Resolver', style: 'destructive', onPress: () => resolveSE.mutate(se.id) },
    ]);
  };

  const formatDuration = (startedAt: number, endedAt?: number | null) => {
    const end = endedAt || Date.now();
    const diff = end - startedAt;
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}d ${hours % 24}h`;
    return `${hours}h`;
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <Ionicons name="chevron-back-outline" size={28} color="#18181b" />
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.headerTitle}>Aplicação</Text>
          <Text style={styles.headerDate}>{formatDate(injection.scheduledAt)}</Text>
        </View>
        <View style={styles.headerStatus}>
          <Badge variant={
            injection.status === 'administered' ? 'success' :
            injection.status === 'skipped' ? 'default' :
            injection.status === 'missed' ? 'danger' : 'warning'
          } size="medium">
            {statusConfig.label}
          </Badge>
        </View>
      </View>

      {/* Info Principal */}
      <Card style={styles.infoCard} tone="dose">
        <View style={styles.infoRow}>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>Dose Programada</Text>
            <Text style={styles.infoValue}>{injection.dose} {injection.doseUnit}</Text>
          </View>
          <View style={styles.infoItem}>
            <Text style={styles.infoLabel}>Horário</Text>
            <Text style={styles.infoValue}>{new Date(injection.scheduledAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Text>
          </View>
        </View>

        {injection.status === 'administered' && (
          <>
            <View style={styles.divider} />
            <View style={styles.infoRow}>
              <View style={styles.infoItem}>
                <Text style={styles.infoLabel}>Dose Aplicada</Text>
                <Text style={styles.infoValue}>{injection.dose} {injection.doseUnit}</Text>
              </View>
              <View style={styles.infoItem}>
                <Text style={styles.infoLabel}>Aplicada em</Text>
                <Text style={styles.infoValue}>{formatDate(injection.administeredAt!)}</Text>
              </View>
            </View>
            {injection.site && (
              <View style={styles.infoRow}>
                <View style={styles.infoItem}>
                  <Text style={styles.infoLabel}>Local</Text>
                  <Text style={styles.infoValue}>
                    {INJECTION_SITES.find(s => s.id === injection.site)?.label || injection.site}
                  </Text>
                </View>
              </View>
            )}
          </>
        )}

        {injection.notes && (
          <>
            <View style={[styles.divider, { marginTop: 12 }]} />
            <View style={styles.infoItem}>
              <Text style={styles.infoLabel}>Observações</Text>
              <Text style={styles.infoNotes}>{injection.notes}</Text>
            </View>
          </>
        )}
      </Card>

      {/* Editar dose e data programadas */}
      {injection.status === 'pending' && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Dose e data programadas</Text>
          <Card style={styles.doseCard} tone="dose">
            <Input
              label="Dose desta aplicação"
              value={scheduledDose}
              onChangeText={(value) => setScheduledDose(value)}
              keyboardType="decimal-pad"
              placeholder={`${injection.dose} ${injection.doseUnit}`}
            />
            <View style={styles.dateTimeRow}>
              <DateField
                label="Data programada"
                value={scheduledDate}
                onChange={setScheduledDate}
                style={styles.dateTimeField}
              />
              <TimeField
                label="Horário"
                value={scheduledTime}
                onChange={setScheduledTime}
                step={15}
                style={styles.dateTimeField}
              />
            </View>
            <Text style={styles.doseHint}>
              Altera só esta aplicação — inclusive para adiar ou antecipar o dia. Para manter a mesma
              dose por várias semanas, use “Manter a dose atual” no Planejador.
            </Text>
            <Button variant="primary" onPress={handleSaveScheduled} loading={savingDose}>
              Salvar alterações
            </Button>
          </Card>
        </View>
      )}

      {/* Editar aplicação já registrada (corrige data/horário reais, inclusive anteriores) */}
      {injection.status === 'administered' && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Editar aplicação</Text>
          <Card style={styles.doseCard} tone="dose">
            <View style={styles.dateTimeRow}>
              <DateField
                label="Data da aplicação"
                value={adminDate}
                onChange={setAdminDate}
                style={styles.dateTimeField}
              />
              <TimeField
                label="Horário"
                value={adminTime}
                onChange={setAdminTime}
                step={15}
                style={styles.dateTimeField}
              />
            </View>
            <Input
              label="Dose aplicada"
              value={adminDose}
              onChangeText={setAdminDose}
              keyboardType="decimal-pad"
              placeholder={`${injection.dose} ${injection.doseUnit}`}
            />
            <Text style={styles.modalSectionTitle}>Local da Aplicação</Text>
            <View style={styles.sitesGrid}>
              {INJECTION_SITES.map((site) => {
                const selected = adminSite === site.id;
                return (
                  <TouchableOpacity
                    key={site.id}
                    style={[styles.siteOption, selected && styles.siteOptionSelected]}
                    onPress={() => setAdminSite(selected ? '' : site.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={site.label}
                  >
                    <AppIcon name="location" size={16} color={selected ? '#16a34a' : '#71717a'} />
                    <Text style={[styles.siteLabel, selected && styles.siteLabelSelected]}>
                      {site.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Input
              label="Observações"
              value={adminNotes}
              onChangeText={setAdminNotes}
              placeholder="Como foi a aplicação..."
              multiline
              numberOfLines={3}
            />
            <Text style={styles.doseHint}>
              Corrija a data e o horário em que a aplicação foi realmente feita (inclusive dias
              anteriores). A dose já descontada do estoque não é alterada.
            </Text>
            <Button variant="primary" onPress={handleSaveAdministered} loading={savingAdmin}>
              Salvar alterações
            </Button>
          </Card>
        </View>
      )}

      {/* Ações */}
      {injection.status === 'pending' && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Ações</Text>
          <View style={styles.grid}>
            <Button variant="primary" onPress={openAdministerModal} style={styles.actionBtn}>
              <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
              <Text> Apliquei</Text>
            </Button>
            <Button variant="destructive" onPress={handleSkip} style={styles.actionBtn}>
              <Ionicons name="play-skip-forward-outline" size={18} color="#fff" />
              <Text> Pulei</Text>
            </Button>
            <Button
              variant="secondary"
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace('/injections');
              }}
              style={styles.actionBtn}
            >
              <Ionicons name="help-circle-outline" size={18} color="#404040" />
              <Text> Não sei</Text>
            </Button>
          </View>
          <Text style={styles.unknownHint}>
            “Não sei” deixa a dose como pendente (atrasada) sem descontar estoque.
          </Text>
        </View>
      )}

      {injection.status === 'administered' && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Ações</Text>
          <View style={styles.grid}>
            <Button variant="destructive" onPress={handleDelete} style={styles.actionBtn}>
              <Ionicons name="trash-outline" size={18} color="#fff" />
              <Text> Excluir</Text>
            </Button>
          </View>
        </View>
      )}

      {/* Efeitos Colaterais */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Efeitos Colaterais ({sideEffects.length})</Text>
          {injection.status === 'administered' && (
            <Button variant="outline" size="small" onPress={() => setShowSEModal(true)}>
              <Ionicons name="add-outline" size={16} color="#0284c7" />
              <Text> Adicionar</Text>
            </Button>
          )}
        </View>

        {sideEffects.length === 0 ? (
          <Card style={styles.emptyCard} tone="calendar">
            <Text style={styles.emptyText}>Nenhum efeito colateral registrado</Text>
            {injection.status === 'administered' && (
              <Button variant="outline" size="small" onPress={() => setShowSEModal(true)} style={{ marginTop: 8 }}>
                Registrar primeiro efeito
              </Button>
            )}
          </Card>
        ) : (
          <View style={styles.list}>
            {sideEffects.map(se => {
              const seConfig = {
                mild: { label: 'Leve', color: '#16a34a', bg: '#dcfce7' },
                moderate: { label: 'Moderado', color: '#f97316', bg: '#fff7ed' },
                severe: { label: 'Severo', color: '#ef4444', bg: '#fef2f2' },
              }[se.severity];
              
              return (
                <Card key={se.id} style={styles.seCard} tone="effect">
                  <View style={styles.seHeader}>
                    <View style={styles.seInfo}>
                      <Text style={styles.seName}>{se.name}</Text>
                      <Text style={styles.seMeta}>
                        Iniciado: {formatDate(se.startedAt)} • Duração: {formatDuration(se.startedAt, se.endedAt)}
                      </Text>
                    </View>
                    <Badge 
                      variant={se.severity === 'severe' ? 'danger' : se.severity === 'moderate' ? 'warning' : 'success'} 
                      size="medium"
                    >
                      {seConfig.label}
                    </Badge>
                  </View>
                  {se.notes && <Text style={styles.seNotes}>{se.notes}</Text>}
                  {!se.endedAt && injection.status === 'administered' && (
                    <View style={styles.seActions}>
                      <Button variant="outline" size="small" onPress={() => handleSEResolve(se)}>
                        <Ionicons name="checkmark-circle-outline" size={16} color="#0284c7" />
                        <Text> Resolver</Text>
                      </Button>
                    </View>
                  )}
                  {se.endedAt && (
                    <Text style={styles.seResolved}>Resolvido em {formatDate(se.endedAt)}</Text>
                  )}
                </Card>
              );
            })}
          </View>
        )}
      </View>

      {/* Modal Registrar aplicação */}
      <Modal visible={showAdministerModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowAdministerModal(false)} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Registrar aplicação</Text>
              <TouchableOpacity onPress={() => setShowAdministerModal(false)}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <Input
                label="Dose Aplicada"
                value={formData.dose}
                onChangeText={v => setFormData({ ...formData, dose: v })}
                placeholder={`${injection.dose} ${injection.doseUnit}`}
                keyboardType="decimal-pad"
              />

              <View style={styles.dateTimeRow}>
                <DateField
                  label="Data da aplicação"
                  value={formData.administeredAt}
                  onChange={(ms) => setFormData((prev) => ({ ...prev, administeredAt: ms }))}
                  style={styles.dateTimeField}
                />
                <TimeField
                  label="Horário"
                  value={formData.administeredTime}
                  onChange={(time) => setFormData((prev) => ({ ...prev, administeredTime: time }))}
                  step={15}
                  style={styles.dateTimeField}
                />
              </View>
              <Text style={styles.doseHint}>
                Se a aplicação foi em outro dia (por exemplo, atrasada e registrada depois), escolha a
                data e o horário em que ela foi realmente aplicada.
              </Text>

              <Text style={styles.modalSectionTitle}>Local da Aplicação</Text>
              <View style={styles.sitesGrid}>
                {INJECTION_SITES.map(site => (
                  <TouchableOpacity
                    key={site.id}
                    style={[
                      styles.siteOption,
                      formData.site === site.id && styles.siteOptionSelected,
                    ]}
                    onPress={() => setFormData({ ...formData, site: formData.site === site.id ? '' : site.id })}
                  >
                    <AppIcon
                      name="location"
                      size={16}
                      color={formData.site === site.id ? '#0284c7' : '#71717a'}
                    />
                    <Text style={[
                      styles.siteLabel,
                      formData.site === site.id && styles.siteLabelSelected,
                    ]}>
                      {site.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Observações"
                value={formData.notes}
                onChangeText={v => setFormData({ ...formData, notes: v })}
                placeholder="Como foi a aplicação..."
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setShowAdministerModal(false)}>Cancelar</Button>
              <Button variant="primary" onPress={handleAdminister} loading={administerInjection.isPending}>
                Confirmar
              </Button>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Novo Efeito */}
      <Modal visible={showSEModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setShowSEModal(false);
              setSEFormData({ name: '', severity: 'mild', notes: '' });
            }}
          />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Novo Efeito Colateral</Text>
              <TouchableOpacity onPress={() => { setShowSEModal(false); setSEFormData({ name: '', severity: 'mild', notes: '' }); }}>
                <Ionicons name="close-outline" size={22} color="#71717a" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody}>
              <Input
                label="Nome do efeito"
                value={seFormData.name}
                onChangeText={v => setSEFormData({ ...seFormData, name: v })}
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
                      seFormData.severity === sev && styles.severityOptionSelected,
                    ]}
                    onPress={() => setSEFormData({ ...seFormData, severity: sev })}
                  >
                    <View style={[styles.severityDot, { backgroundColor: sev === 'severe' ? '#ef4444' : sev === 'moderate' ? '#f97316' : '#16a34a' }]} />
                    <Text style={[
                      styles.severityLabel,
                      seFormData.severity === sev && styles.severityLabelSelected,
                    ]}>
                      {sev === 'mild' ? 'Leve' : sev === 'moderate' ? 'Moderado' : 'Severo'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Observações"
                value={seFormData.notes}
                onChangeText={v => setSEFormData({ ...seFormData, notes: v })}
                placeholder="Detalhes, horário, intensidade..."
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => { setShowSEModal(false); setSEFormData({ name: '', severity: 'mild', notes: '' }); }}>
                Cancelar
              </Button>
              <Button variant="primary" onPress={handleSESave} loading={createSE.isPending}>
                Adicionar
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
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f2f5f9' },
  loadingText: { color: '#71717a' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  backButton: { padding: 8 },
  headerInfo: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#18181b' },
  headerDate: { fontSize: 14, color: '#71717a', marginTop: 2 },
  headerStatus: { paddingHorizontal: 12 },
  infoCard: { padding: 16 },
  infoRow: { flexDirection: 'row', gap: 16, marginBottom: 12 },
  infoItem: { flex: 1 },
  infoLabel: { fontSize: 12, color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  infoValue: { fontSize: 18, fontWeight: '600', color: '#18181b' },
  infoNotes: { fontSize: 14, color: '#52525b', marginTop: 4 },
  divider: { height: 1, backgroundColor: '#e4e9f0', marginVertical: 12 },
  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  grid: { flexDirection: 'row', gap: 12 },
  actionBtn: { flex: 1 },
  unknownHint: { fontSize: 11.5, color: '#737373', marginTop: 8 },
  doseCard: { padding: 16, gap: 10 },
  doseHint: { fontSize: 11.5, color: '#71717a', lineHeight: 16 },
  dateTimeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'flex-start' },
  dateTimeField: { flex: 1, minWidth: 140 },
  emptyCard: { padding: 30, alignItems: 'center' },
  emptyText: { fontSize: 14, color: '#71717a', marginBottom: 12 },
  list: { gap: 10 },
  seCard: { padding: 16 },
  seHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  seInfo: { flex: 1 },
  seName: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  seMeta: { fontSize: 12, color: '#71717a', marginTop: 2 },
  seNotes: { fontSize: 13, color: '#52525b', marginBottom: 12, fontStyle: 'italic' },
  seActions: { flexDirection: 'row', gap: 8 },
  seResolved: { fontSize: 12, color: '#16a34a', fontWeight: '600', marginTop: 8 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20, alignSelf: 'stretch', },
  modalContent: { backgroundColor: '#fff', borderRadius: 20, width: '100%', maxHeight: '85%', maxWidth: 520, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalScroll: { flexShrink: 1 },
  modalBody: { padding: 20, gap: 16 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  sitesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  siteOption: { 
    flex: 1, 
    minWidth: '45%', 
    padding: 12, 
    borderWidth: 1, 
    borderColor: '#e4e9f0', 
    borderRadius: 10, 
    alignItems: 'center',
    gap: 4,
  },
  siteOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  siteIcon: { fontSize: 20 },
  siteLabel: { fontSize: 12, color: '#3f3f46', textAlign: 'center' },
  siteLabelSelected: { color: '#16a34a', fontWeight: '600' },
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
  severityLabelSelected: { color: '#0284c7' },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: '#e4e9f0' },
});