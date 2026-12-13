import test from 'node:test';
import assert from 'node:assert/strict';
import { base64ToBytes, bytesToBase64, bytesToUtf8, utf8ToBytes } from '../../src/utils/bytes';
import { hashPin, isValidPin, verifyPin } from '../../src/utils/pin';
import {
  decryptBackup,
  encryptBackup,
  isEncryptedBackup,
  parseEncryptedBackup,
} from '../../src/utils/encryptedBackup';

test('base64 e utf-8 fazem ida e volta', () => {
  const text = 'Ação, coração e emoji 💉';
  const bytes = utf8ToBytes(text);
  assert.equal(bytesToUtf8(bytes), text);
  assert.deepEqual([...base64ToBytes(bytesToBase64(bytes))], [...bytes]);
});

test('PIN: valida formato e verifica hash', () => {
  assert.equal(isValidPin('1234'), true);
  assert.equal(isValidPin('12345678'), true);
  assert.equal(isValidPin('123'), false);
  assert.equal(isValidPin('123456789'), false);
  assert.equal(isValidPin('12a4'), false);

  const stored = hashPin('4321');
  assert.match(stored, /^v1\$60000\$/);
  assert.equal(verifyPin('4321', stored), true);
  assert.equal(verifyPin('4322', stored), false);
  assert.equal(verifyPin('4321', 'lixo'), false);
  assert.equal(verifyPin('123', stored), false);
});

test('PIN: salts diferentes geram hashes diferentes', () => {
  assert.notEqual(hashPin('1234'), hashPin('1234'));
});

test('backup criptografado: ida e volta', () => {
  const payload = JSON.stringify({ app: 'Shotsy', version: '1.0', medications: [], treatments: [] });
  const encrypted = encryptBackup(payload, 'senha-forte-123');
  assert.equal(isEncryptedBackup(encrypted), true);
  assert.equal(isEncryptedBackup(payload), false);
  assert.equal(decryptBackup(encrypted, 'senha-forte-123'), payload);
});

test('backup criptografado: senha errada ou arquivo alterado falham', () => {
  const payload = JSON.stringify({ app: 'Shotsy', medications: [], treatments: [] });
  const encrypted = encryptBackup(payload, 'senha-forte-123');

  assert.throws(() => decryptBackup(encrypted, 'senha-errada-123'), /Senha incorreta|corrompido/);

  const tampered = JSON.parse(encrypted);
  const data = tampered.data;
  tampered.data = data.slice(0, -4) + (data.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA');
  assert.throws(() => decryptBackup(JSON.stringify(tampered), 'senha-forte-123'));
});

test('backup: valida envelope e versão', () => {
  const payload = JSON.stringify({ app: 'Shotsy', medications: [] });
  const encrypted = JSON.parse(encryptBackup(payload, 'senha-forte-123'));

  assert.throws(() => parseEncryptedBackup(JSON.stringify({ ...encrypted, version: 99 })), /Versão/);
  assert.throws(() => parseEncryptedBackup(JSON.stringify({ ...encrypted, app: 'Outro' })), /não é um backup/);
  assert.throws(
    () =>
      parseEncryptedBackup(
        JSON.stringify({ ...encrypted, kdf: { ...encrypted.kdf, iterations: 1 } })
      ),
    /derivação/
  );
  assert.throws(() => encryptBackup(payload, 'curta'), /8 caracteres/);
});
