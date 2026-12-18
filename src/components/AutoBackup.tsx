import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  useAllInjections,
  useAllSideEffects,
  useBodyMeasurements,
  useDailyLogs,
  useMedications,
  useSettings,
  useUpdateSetting,
  useUserMedications,
  useWeightEntries,
} from '@/hooks';
import { backupFileName, shouldRunAutoBackup } from '@/utils/autoBackup';

async function saveFile(content: string, fileName: string) {
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const uri = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(uri, content);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Backup automático do VITRACK' });
  }
}

/**
 * Backup automático periódico: quando ligado em Ajustes e o intervalo passou,
 * gera um JSON completo e salva no aparelho. Nunca envia nada para servidores.
 */
export function AutoBackup() {
  const { data: settings } = useSettings();
  const { data: allMeds = [] } = useMedications();
  const { data: userMeds = [] } = useUserMedications();
  const { data: weightEntries = [] } = useWeightEntries();
  const { data: allInjections = [] } = useAllInjections();
  const { data: allSideEffects = [] } = useAllSideEffects();
  const { data: dailyLogs = [] } = useDailyLogs(5000);
  const { data: bodyMeasurements = [] } = useBodyMeasurements();
  const updateSetting = useUpdateSetting();
  const running = useRef(false);

  useEffect(() => {
    if (!settings || running.current) return;
    const due = shouldRunAutoBackup({
      enabled: !!settings.autoBackupEnabled,
      intervalDays: Number(settings.autoBackupIntervalDays),
      lastAt: Number(settings.lastAutoBackupAt),
    });
    if (!due) return;
    running.current = true;
    (async () => {
      try {
        const content = JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            version: '1.1',
            app: 'Shotsy',
            automatic: true,
            medications: allMeds,
            treatments: userMeds,
            weights: weightEntries,
            injections: allInjections,
            sideEffects: allSideEffects,
            dailyLogs,
            bodyMeasurements,
          },
          null,
          2
        );
        await saveFile(content, backupFileName());
        updateSetting.mutate({ key: 'lastAutoBackupAt', value: Date.now() });
      } catch (error) {
        console.warn('[Shotsy] backup automático falhou:', error);
      } finally {
        running.current = false;
      }
    })();
  }, [settings, allMeds, userMeds, weightEntries, allInjections, allSideEffects, dailyLogs, bodyMeasurements, updateSetting]);

  return null;
}
