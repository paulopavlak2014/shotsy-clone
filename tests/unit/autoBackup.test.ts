import test from 'node:test';
import assert from 'node:assert/strict';
import { backupFileName, DAY_MS, requestPersistentStorage, shouldRunAutoBackup } from '../../src/utils/autoBackup';

const NOW = new Date(2026, 11, 15, 12).getTime();

test('backup automático respeita ligado/intervalo/última execução', () => {
  assert.equal(shouldRunAutoBackup({ enabled: false, intervalDays: 7, lastAt: 0 }, NOW), false);
  assert.equal(shouldRunAutoBackup({ enabled: true, intervalDays: 7, lastAt: 0 }, NOW), true);
  assert.equal(shouldRunAutoBackup({ enabled: true, intervalDays: 7, lastAt: NOW - 3 * DAY_MS }, NOW), false);
  assert.equal(shouldRunAutoBackup({ enabled: true, intervalDays: 7, lastAt: NOW - 8 * DAY_MS }, NOW), true);
  assert.equal(shouldRunAutoBackup({ enabled: true, intervalDays: 0, lastAt: NOW - 8 * DAY_MS }, NOW), true);
});

test('nome do arquivo e fallback sem navigator.storage', async () => {
  assert.equal(backupFileName(new Date(2026, 11, 15, 12).getTime()), 'shotsy-backup-automatico-2026-12-15.json');
  assert.equal(await requestPersistentStorage(), 'unsupported');
});
