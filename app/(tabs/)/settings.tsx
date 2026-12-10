'use client';

import { useState, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert, Modal, Switch, Platform, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons, AntDesign } from '@expo/vector-icons';
import { Card, Button, Input, Badge } from '@/components/ui';
import { formatDate, formatBytes } from '@/utils/format';
import { useActiveMedication, useUserMedications, useMedications, useCreateUserMedication, useUpdateUserMedication, useDeleteUserMedication, useSettings, useUpdateSetting, useResetSettings } from '@/hooks';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const FREQUENCY_OPTIONS = [
  { value: 'weekly', label: 'Semanal', icon: '📅' },
  { value: 'daily', label: 'Diária', icon: '☀️' },
];

const INJECTION_SITES = [
  'abdomen_left', 'abdomen_right', 'thigh_left', 'thigh_right', 'arm_left', 'arm_right',
];

export default function SettingsScreen() {
  const router = useRouter();
  const { data: activeMed } = useActiveMedication();
  const { data: userMeds = [] } = useUserMedications();
  const { data: allMeds = [] } = useMedications();
  const { data: settings } = useSettings();
  const updateSetting = useUpdateSetting();
  const resetSettings = useResetSettings();
  const createUserMed = useCreateUserMedication();
  const updateUserMed = useUpdateUserMedication();
  const deleteUserMed = useDeleteUserMedication();

  const [showMedModal, setShowMedModal] = useState(false);
  const [editingMed, setEditingMed] = useState<typeof userMeds[0] | null>(null);
  const [medForm, setMedForm] = useState({
    medicationId: '',
    currentDose: '',
    doseUnit: 'mg',
    frequency: 'weekly',
    injectionDay: 0,
    injectionTime: '09:00',
    startDate: Date.now(),
    titrationStep: 0,
    notes: '',
  });

  const [showExportModal, setShowExportModal] = useState(false);
  const [exportType, setExportType] = useState<'json' | 'csv'>('json');

  const resetMedForm = () => {
    setMedForm({
      medicationId: '',
      currentDose: '',
      doseUnit: 'mg',
      frequency: 'weekly',
      injectionDay: 0,
      injectionTime: '09:00',
      startDate: Date.now(),
      titrationStep: 0,
      notes: '',
    });
    setEditingMed(null);
  };

  const handleMedSave = async () => {
    if (!medForm.medicationId || !medForm.currentDose) {
      Alert.alert('Erro', 'Preencha medicamento e dose');
      return;
    }
    const med = allMeds.find(m => m.id === medForm.medicationId);
    
    if (editingMed) {
      await updateUserMed.mutateAsync({ id: editingMed.id, data: medForm });
    } else {
      await createUserMed.mutateAsync({
        id: `usermed_${Date.now()}`,
        ...medForm,
        currentDose: parseFloat(medForm.currentDose),
        titrationStep: medForm.titrationStep || 0,
      });
    }
    setShowMedModal(false);
    resetMedForm();
  };

  const handleDeleteMed = (med: typeof userMeds[0]) => {
    Alert.alert('Excluir', `Remover ${med.name}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', onPress: () => deleteUserMed.mutate(med.id), style: 'destructive' },
    ]);
  };

  const handleExport = async () => {
    try {
      // Collect all data
      const data = {
        exportedAt: new Date().toISOString(),
        version: '1.0',
        medications: userMeds,
        // In a real app, fetch from DB
      };
      
      const json = JSON.stringify(data, null, 2);
      const fileName = `shotsy-backup-${Date.now()}.json`;
      const uri = `${FileSystem.documentDirectory}${fileName}`;
      
      await FileSystem.writeAsStringAsync(uri, json);
      await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Exportar Backup' });
      
      Alert.alert('Sucesso', 'Backup exportado!');
      setShowExportModal(false);
    } catch (e) {
      Alert.alert('Erro', 'Falha ao exportar');
    }
  };

  const toggleSetting = (key: string, value: boolean) => {
    updateSetting.mutate({ key, value });
  };

  if (!activeMed && userMeds.length === 0) {
    // Show empty state for first-time setup
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.welcomeCard}>
          <Text style={styles.welcomeIcon}>💉</Text>
          <Text style={styles.welcomeTitle}>Bem-vindo ao Shotsy</Text>
          <Text style={styles.welcomeDesc}>
            Configure seu primeiro medicamento para começar a acompanhar sua terapia GLP-1
          </Text>
          <Button variant="primary" style={styles.welcomeButton} onPress={() => setShowMedModal(true)}>
            <Ionicons name="add-circle-outline" size={20} color="#fff" />
            <Text> Adicionar Medicamento</Text>
          </Button>
        </View>
        
        <Modal visible={showMedModal} animationType="slide" transparent={true}>
          <View style={styles.modalOverlay} onTouchStart={() => { setShowMedModal(false); resetMedForm(); }}>
            <MedicationModal
              visible={showMedModal}
              onClose={() => { setShowMedModal(false); resetMedForm(); }}
              onSave={handleMedSave}
              formData={medForm}
              setFormData={setMedForm}
              allMeds={allMeds}
              editingMed={editingMed}
              saving={createUserMed.isPending || updateUserMed.isPending}
            />
          </View>
        </Modal>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Medicamento Ativo */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Meu Medicamento</Text>
          <Button variant="outline" size="small" onPress={() => setShowMedModal(true)}>
            <Ionicons name="add-outline" size={16} color="#16a34a" />
            <Text> Adicionar</Text>
          </Button>
        </View>
        
        {userMeds.map(med => {
          const medInfo = allMeds.find(m => m.id === med.medicationId);
          return (
            <Card key={med.id} style={styles.medCard}>
              <View style={styles.medCardHeader}>
                <View style={styles.medIcon} style={{ backgroundColor: medInfo?.color + '20' || '#16a34a20' }}>
                  <Text style={styles.medIconText}>{medInfo?.icon || '💉'}</Text>
                </View>
                <View style={styles.medInfo} style={{ flex: 1 }}>
                  <Text style={styles.medName}>{medInfo?.name || 'Medicamento'}</Text>
                  <Text style={styles.medDetail}>{med.currentDose} {med.doseUnit} • {med.frequency === 'weekly' ? 'Semanal' : 'Diário'}</Text>
                  <Text style={styles.medDetail}>Iniciado: {formatDate(med.startDate)}</Text>
                </View>
                <View style={styles.medActions}>
                  <Button variant="outline" size="small" onPress={() => { setEditingMed(med); setMedForm({ ...med, medicationId: med.medicationId }); setShowMedModal(true); }}>
                    <Ionicons name="create-outline" size={16} color="#3b82f6" />
                  </Button>
                  <Button variant="outline" size="small" onPress={() => handleDeleteMed(med)}>
                    <Ionicons name="trash-outline" size={16} color="#ef4444" />
                  </Button>
                </View>
              </View>
              
              {/* Titulação */}
              {medInfo?.titrationSchedule && (
                <View style={styles.titrationSection}>
                  <Text style={styles.titrationTitle}>Plano de Titulação</Text>
                  <View style={styles.titrationSteps}>
                    {JSON.parse(medInfo.titrationSchedule).map((step: any, idx: number) => (
                      <View key={idx} style={[
                        styles.titrationStep,
                        idx === med.titrationStep && styles.titrationStepActive,
                        idx < med.titrationStep && styles.titrationStepDone,
                      ]}>
                        <Text style={[
                          styles.titrationStepNum,
                          idx === med.titrationStep ? styles.titrationStepNumActive : idx < med.titrationStep ? styles.titrationStepNumDone : '',
                        ]}>
                          {idx + 1}
                        </Text>
                        <View style={styles.titrationStepInfo}>
                          <Text style={styles.titrationWeek}>Semana {step.week}</Text>
                          <Text style={styles.titrationDose}>{step.dose} {med.doseUnit}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </Card>
          );
        })}
        
        {userMeds.length === 0 && (
          <Card style={styles.addMedCard} onPress={() => setShowMedModal(true)}>
            <Text style={styles.addMedIcon}>➕</Text>
            <Text style={styles.addMedText}>Adicionar medicamento</Text>
          </Card>
        )}
      </View>

      {/* Lembretes */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Lembretes</Text>
        <Card style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>Injeções</Text>
              <Text style={styles.settingDesc}>Lembrete para aplicar a injeção</Text>
            </View>
            <Switch
              value={settings?.injectionReminderEnabled}
              onValueChange={v => toggleSetting('injectionReminderEnabled', v)}
            />
          </View>
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Horário</Text>
              <Text style={styles.settingDesc}>Quando receber o lembrete</Text>
            </View>
            <Input
              value={settings?.injectionReminderTime || '09:00'}
              onChangeText={v => updateSetting.mutate({ key: 'injectionReminderTime', value: v })}
              placeholder="09:00"
              style={{ width: 100 }}
            />
          </View>
          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>Mudança de dose</Text>
              <Text style={styles.settingDesc}>Avisar quando for hora de aumentar a dose</Text>
            </View>
            <Switch
              value={settings?.doseChangeReminderEnabled}
              onValueChange={v => toggleSetting('doseChangeReminderEnabled', v)}
            />
          </View>
          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>Reabastecimento</Text>
              <Text style={styles.settingDesc}>Lembrar de comprar novo medicamento</Text>
            </View>
            <Switch
              value={settings?.refillReminderEnabled}
              onValueChange={v => toggleSetting('refillReminderEnabled', v)}
            />
          </View>
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Antecedência (dias)</Text>
            </View>
            <Input
              value={String(settings?.refillReminderDays || 7)}
              onChangeText={v => updateSetting.mutate({ key: 'refillReminderDays', value: parseInt(v) || 7 })}
              placeholder="7"
              keyboardType="numeric"
              style={{ width: 80 }}
            />
          </View>
        </Card>
      </View>

      {/* Backup & Dados */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Backup & Dados</Text>
        <Card style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>Backup automático</Text>
              <Text style={styles.settingDesc}>Salvar backup periódico</Text>
            </View>
            <Switch
              value={settings?.backupEnabled}
              onValueChange={v => toggleSetting('backupEnabled', v)}
            />
          </View>
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Frequência</Text>
            </View>
            <Input
              value={settings?.backupFrequency || 'daily'}
              onChangeText={v => updateSetting.mutate({ key: 'backupFrequency', value: v })}
              placeholder="daily"
              style={{ width: 120 }}
            />
          </View>
          <Button variant="outline" onPress={() => setShowExportModal(true)}>
            <Ionicons name="download-outline" size={18} color="#16a34a" />
            <Text> Exportar Backup Agora</Text>
          </Button>
          <Button variant="outline" style={{ marginTop: 8 }}>
            <Ionicons name="upload-outline" size={18} color="#3b82f6" />
            <Text> Importar Backup</Text>
          </Button>
        </Card>
      </View>

      {/* Aparência */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Aparência</Text>
        <Card style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>Tema</Text>
            </View>
            <View style={styles.themeOptions}>
              {(['system', 'light', 'dark'] as const).map(theme => (
                <TouchableOpacity
                  key={theme}
                  style={[
                    styles.themeOption,
                    settings?.theme === theme && styles.themeOptionSelected,
                  ]}
                  onPress={() => updateSetting.mutate({ key: 'theme', value: theme })}
                >
                  <Text style={[
                    styles.themeLabel,
                    settings?.theme === theme && styles.themeLabelSelected,
                  ]}>
                    {theme === 'system' ? 'Sistema' : theme === 'light' ? 'Claro' : 'Escuro'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>Idioma</Text>
            </View>
            <Input
              value={settings?.language || 'pt-BR'}
              onChangeText={v => updateSetting.mutate({ key: 'language', value: v })}
              placeholder="pt-BR"
              style={{ width: 100 }}
            />
          </View>
          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>Unidades</Text>
            </View>
            <View style={styles.themeOptions}>
              {(['metric', 'imperial'] as const).map(unit => (
                <TouchableOpacity
                  key={unit}
                  style={[
                    styles.themeOption,
                    settings?.units === unit && styles.themeOptionSelected,
                  ]}
                  onPress={() => updateSetting.mutate({ key: 'units', value: unit })}
                >
                  <Text style={[
                    styles.themeLabel,
                    settings?.units === unit && styles.themeLabelSelected,
                  ]}>
                    {unit === 'metric' ? 'Métrico (kg/cm)' : 'Imperial (lb/in)'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </Card>
      </View>

      {/* Segurança */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Segurança</Text>
        <Card style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>Autenticação biométrica</Text>
              <Text style={styles.settingDesc}>Face ID / Touch ID / Impressão digital</Text>
            </View>
            <Switch
              value={settings?.biometricAuth}
              onValueChange={v => toggleSetting('biometricAuth', v)}
            />
          </View>
        </Card>
      </View>

      {/* Sobre */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Sobre</Text>
        <Card style={styles.settingsCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Versão</Text>
            <Text style={styles.infoValue}>1.0.0</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Build</Text>
            <Text style={styles.infoValue}>Expo 50</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Banco de dados</Text>
            <Text style={styles.infoValue}>SQLite Local</Text>
          </View>
          <Button variant="outline" style={{ marginTop: 8 }} onPress={() => Alert.alert('Reset', 'Isso apagará todos os dados. Confirmar?', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Resetar', onPress: () => resetSettings.mutate(), style: 'destructive' },
          ])}>
            <Ionicons name="trash-outline" size={18} color="#ef4444" />
            <Text> Resetar App</Text>
          </Button>
        </Card>
      </View>

      {/* Footer */}
      <View style={styles.footer}>
        <Text style={styles.footerText}>Shotsy v1.0.0</Text>
        <Text style={styles.footerText}>Dados salvos localmente • Privacidade total</Text>
      </View>

      {/* Modals */}
      <Modal visible={showMedModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay} onTouchStart={() => { setShowMedModal(false); resetMedForm(); }}>
          <MedicationModal
            visible={showMedModal}
            onClose={() => { setShowMedModal(false); resetMedForm(); }}
            onSave={handleMedSave}
            formData={medForm}
            setFormData={setMedForm}
            allMeds={allMeds}
            editingMed={editingMed}
            saving={createUserMed.isPending || updateUserMed.isPending}
          />
        </View>
      </Modal>

      <Modal visible={showExportModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay} onTouchStart={() => setShowExportModal(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Exportar Backup</Text>
              <TouchableOpacity onPress={() => setShowExportModal(false)}>
                <Ionicons name="close-outline" size={24} color="#71717a" />
              </TouchableOpacity>
            </View>
            <View style={styles.modalBody}>
              <Text style={styles.modalSectionTitle}>Formato</Text>
              <View style={styles.exportOptions}>
                {(['json', 'csv'] as const).map(fmt => (
                  <TouchableOpacity
                    key={fmt}
                    style={[
                      styles.exportOption,
                      exportType === fmt && styles.exportOptionSelected,
                    ]}
                    onPress={() => setExportType(fmt)}
                  >
                    <Text style={[
                      styles.exportLabel,
                      exportType === fmt && styles.exportLabelSelected,
                    ]}>
                      {fmt.toUpperCase()}
                    </Text>
                    <Text style={styles.exportDesc}>
                      {fmt === 'json' ? 'Estrutura completa' : 'Para planilhas'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={styles.modalFooter}>
              <Button variant="outline" onPress={() => setShowExportModal(false)}>Cancelar</Button>
              <Button variant="primary" onPress={handleExport}>Exportar</Button>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

// Separate component for medication modal to avoid re-render issues
function MedicationModal({ visible, onClose, onSave, formData, setFormData, allMeds, editingMed, saving }: any) {
  if (!visible) return null;

  return (
    <View style={styles.modalContent}>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>{editingMed ? 'Editar Medicamento' : 'Adicionar Medicamento'}</Text>
        <TouchableOpacity onPress={onClose}>
          <Ionicons name="close-outline" size={24} color="#71717a" />
        </TouchableOpacity>
      </View>

      <View style={styles.modalBody}>
        <View style={styles.modalSectionTitle}>Medicamento</View>
        <View style={styles.medOptions}>
          {allMeds.map(med => (
            <TouchableOpacity
              key={med.id}
              style={[
                styles.medOption,
                formData.medicationId === med.id && styles.medOptionSelected,
              ]}
              onPress={() => setFormData({ ...formData, medicationId: med.id, currentDose: String(med.defaultDose || ''), doseUnit: med.doseUnit || 'mg', frequency: med.frequency })}
            >
              <View style={[styles.medOptionIcon, { backgroundColor: med.color + '20' }]}>
                <Text style={styles.medOptionIconText}>{med.icon}</Text>
              </View>
              <View>
                <Text style={styles.medOptionName}>{med.name}</Text>
                <Text style={styles.medOptionDetail}>{med.activeIngredient} • {med.concentration}</Text>
              </View>
              {formData.medicationId === med.id && <Ionicons name="checkmark-circle" size={20} color="#16a34a" />}
            </TouchableOpacity>
          ))}
        </View>

        <Input
          label="Dose Atual"
          value={formData.currentDose}
          onChangeText={v => setFormData({ ...formData, currentDose: v })}
          placeholder={`${allMeds.find(m => m.id === formData.medicationId)?.defaultDose || 0} ${formData.doseUnit}`}
          keyboardType="decimal-pad"
        />

        <View style={styles.formRow}>
          <Input
            label="Unidade"
            value={formData.doseUnit}
            onChangeText={v => setFormData({ ...formData, doseUnit: v })}
            placeholder="mg"
            style={{ flex: 1 }}
          />
          <View style={styles.frequencySelector}>
            <Text style={styles.modalSectionTitle}>Frequência</Text>
            <View style={styles.freqOptions}>
              {FREQUENCY_OPTIONS.map(opt => (
                <TouchableOpacity
                  key={opt.value}
                  style={[
                    styles.freqOpt,
                    formData.frequency === opt.value && styles.freqOptSelected,
                  ]}
                  onPress={() => setFormData({ ...formData, frequency: opt.value })}
                >
                  <Text style={[
                    styles.freqOptLabel,
                    formData.frequency === opt.value && styles.freqOptLabelSelected,
                  ]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>

        {formData.frequency === 'weekly' && (
          <View>
            <Text style={styles.modalSectionTitle}>Dia da Semana</Text>
            <View style={styles.dayOptions}>
              {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={[
                    styles.dayOpt,
                    formData.injectionDay === idx && styles.dayOptSelected,
                  ]}
                  onPress={() => setFormData({ ...formData, injectionDay: idx })}
                >
                  <Text style={[
                    styles.dayOptLabel,
                    formData.injectionDay === idx && styles.dayOptLabelSelected,
                  ]}>{day}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        <Input
          label="Horário"
          value={formData.injectionTime}
          onChangeText={v => setFormData({ ...formData, injectionTime: v })}
          placeholder="09:00"
          keyboardType="numeric"
        />

        <Input
          label="Data de Início"
          value={formatDate(formData.startDate).split(' ')[0]}
          onChangeText={() => {}}
          editable={false}
        />

        <Input
          label="Observações"
          value={formData.notes}
          onChangeText={v => setFormData({ ...formData, notes: v })}
          placeholder="Notas sobre o tratamento..."
          multiline
          numberOfLines={3}
        />
      </View>

      <View style={styles.modalFooter}>
        <Button variant="outline" onPress={onClose}>Cancelar</Button>
        <Button variant="primary" onPress={onSave} loading={saving}>
          {editingMed ? 'Salvar' : 'Adicionar'}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40, gap: 20 },
  welcomeCard: { padding: 40, alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, marginBottom: 20 },
  welcomeIcon: { fontSize: 64, marginBottom: 16 },
  welcomeTitle: { fontSize: 24, fontWeight: '700', color: '#18181b', marginBottom: 8, textAlign: 'center' },
  welcomeDesc: { fontSize: 16, color: '#71717a', textAlign: 'center', marginBottom: 24 },
  welcomeButton: { minWidth: 250 },
  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  medCard: { padding: 0, overflow: 'hidden' },
  medCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 },
  medIcon: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  medIconText: { fontSize: 24 },
  medInfo: { flex: 1 },
  medName: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  medDetail: { fontSize: 13, color: '#71717a', marginTop: 2 },
  medActions: { flexDirection: 'row', gap: 8 },
  titrationSection: { padding: 16, borderTopWidth: 1, borderTopColor: '#e4e4e7', backgroundColor: '#fafafa' },
  titrationTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 12 },
  titrationSteps: { flexDirection: 'row', gap: 8, overflow: 'hidden' },
  titrationStep: { flex: 1, minWidth: 80, alignItems: 'center', gap: 8, paddingVertical: 12, borderRadius: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e4e7' },
  titrationStepDone: { backgroundColor: '#f0fdf4', borderColor: '#16a34a' },
  titrationStepActive: { backgroundColor: '#fff', borderColor: '#16a34a', borderWidth: 2 },
  titrationStepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#e4e4e7', justifyContent: 'center', alignItems: 'center' },
  titrationStepNumDone: { backgroundColor: '#16a34a' },
  titrationStepNumActive: { backgroundColor: '#16a34a' },
  titrationWeek: { fontSize: 11, color: '#71717a' },
  titrationDose: { fontSize: 13, fontWeight: '600', color: '#18181b' },
  addMedCard: { padding: 30, alignItems: 'center', backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', borderWidth: 2, borderStyle: 'dashed' },
  addMedIcon: { fontSize: 32, marginBottom: 8 },
  addMedText: { fontSize: 16, fontWeight: '600', color: '#16a34a' },
  settingsCard: { padding: 0 },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#e4e4e7' },
  settingLabel: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  settingDesc: { fontSize: 12, color: '#71717a', marginTop: 2 },
  themeOptions: { flexDirection: 'row', gap: 8 },
  themeOption: { paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 8 },
  themeOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  themeLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  themeLabelSelected: { color: '#16a34a' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: '#e4e4e7' },
  infoLabel: { fontSize: 14, color: '#71717a' },
  infoValue: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  footer: { paddingTop: 20, borderTopWidth: 1, borderTopColor: '#e4e4e7', alignItems: 'center', gap: 4 },
  footerText: { fontSize: 12, color: '#a1a1aa' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#fff', borderRadius: 16, width: '100%', maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#e4e4e7' },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  modalBody: { padding: 20, gap: 16 },
  modalSectionTitle: { fontSize: 14, fontWeight: '600', color: '#3f3f46', marginBottom: 8 },
  medOptions: { maxHeight: 200 },
  medOption: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 10, marginBottom: 8 },
  medOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  medOptionIcon: { width: 40, height: 40, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  medOptionIconText: { fontSize: 18 },
  medOptionName: { fontSize: 15, fontWeight: '600', color: '#18181b' },
  medOptionDetail: { fontSize: 12, color: '#71717a' },
  formRow: { flexDirection: 'row', gap: 12 },
  frequencySelector: { flex: 1 },
  freqOptions: { flexDirection: 'row', gap: 8 },
  freqOpt: { flex: 1, padding: 12, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 8, alignItems: 'center' },
  freqOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  freqOptLabel: { fontSize: 13, fontWeight: '600', color: '#3f3f46' },
  freqOptLabelSelected: { color: '#16a34a' },
  dayOptions: { flexDirection: 'row', gap: 6 },
  dayOpt: { flex: 1, padding: 10, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 8, alignItems: 'center' },
  dayOptSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  dayOptLabel: { fontSize: 12, fontWeight: '600', color: '#3f3f46' },
  dayOptLabelSelected: { color: '#16a34a' },
  exportOptions: { flexDirection: 'row', gap: 12 },
  exportOption: { flex: 1, padding: 16, borderWidth: 1, borderColor: '#e4e4e7', borderRadius: 10, alignItems: 'flex-start' },
  exportOptionSelected: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  exportLabel: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  exportLabelSelected: { color: '#16a34a' },
  exportDesc: { fontSize: 12, color: '#71717a', marginTop: 4 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, padding: 20, borderTopWidth: 1, borderTopColor: '#e4e4e7' },
});