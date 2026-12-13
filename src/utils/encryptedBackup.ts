/**
 * Backup criptografado por senha do usuário (AES-256-GCM + PBKDF2-SHA256).
 *
 * O arquivo é um JSON com envelope versionado. A senha nunca é armazenada.
 * A integridade é garantida pelo GCM: senha errada ou arquivo alterado falham.
 */
import { gcm } from '@noble/ciphers/aes';
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { randomBytes } from '@noble/hashes/utils';
import { base64ToBytes, bytesToBase64, bytesToUtf8, utf8ToBytes } from './bytes';

export const ENCRYPTED_FORMAT = 'shotsy-encrypted-backup';
export const ENCRYPTED_VERSION = 1;
const ITERATIONS = 120000;
const MIN_ITERATIONS = 10000;
const MAX_ITERATIONS = 1000000;

export interface EncryptedEnvelope {
  app: 'Shotsy';
  format: typeof ENCRYPTED_FORMAT;
  version: number;
  kdf: { name: 'pbkdf2-sha256'; iterations: number; salt: string };
  cipher: { name: 'aes-256-gcm'; iv: string };
  data: string;
}

function deriveKey(password: string, salt: Uint8Array, iterations: number): Uint8Array {
  return pbkdf2(sha256, utf8ToBytes(password), salt, { c: iterations, dkLen: 32 });
}

/** true se o texto parece um backup criptografado do app. */
export function isEncryptedBackup(text: string): boolean {
  try {
    const parsed = JSON.parse(text);
    return !!parsed && parsed.format === ENCRYPTED_FORMAT;
  } catch {
    return false;
  }
}

/** Criptografa um JSON (texto) e devolve o envelope serializado. */
export function encryptBackup(plaintext: string, password: string): string {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('A senha precisa ter pelo menos 8 caracteres.');
  }
  if (!plaintext) throw new Error('Nada para criptografar.');

  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveKey(password, salt, ITERATIONS);
  const ciphertext = gcm(key, iv).encrypt(utf8ToBytes(plaintext));

  const envelope: EncryptedEnvelope = {
    app: 'Shotsy',
    format: ENCRYPTED_FORMAT,
    version: ENCRYPTED_VERSION,
    kdf: { name: 'pbkdf2-sha256', iterations: ITERATIONS, salt: bytesToBase64(salt) },
    cipher: { name: 'aes-256-gcm', iv: bytesToBase64(iv) },
    data: bytesToBase64(ciphertext),
  };
  return JSON.stringify(envelope);
}

/** Valida estrutura/versão e devolve o envelope. Lança erro amigável. */
export function parseEncryptedBackup(text: string): EncryptedEnvelope {
  let parsed: Partial<EncryptedEnvelope>;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Arquivo não é um JSON válido.');
  }

  if (parsed?.app !== 'Shotsy' || parsed?.format !== ENCRYPTED_FORMAT) {
    throw new Error('Este arquivo não é um backup criptografado do app.');
  }
  if (parsed.version !== ENCRYPTED_VERSION) {
    throw new Error(`Versão de backup não suportada (${String(parsed.version)}).`);
  }
  const iterations = Number(parsed.kdf?.iterations);
  if (
    !parsed.kdf ||
    parsed.kdf.name !== 'pbkdf2-sha256' ||
    !Number.isFinite(iterations) ||
    iterations < MIN_ITERATIONS ||
    iterations > MAX_ITERATIONS
  ) {
    throw new Error('Parâmetros de derivação inválidos.');
  }
  if (!parsed.cipher || parsed.cipher.name !== 'aes-256-gcm' || !parsed.cipher.iv) {
    throw new Error('Parâmetros de criptografia inválidos.');
  }
  if (!parsed.kdf.salt || !parsed.data) {
    throw new Error('Backup incompleto.');
  }
  return parsed as EncryptedEnvelope;
}

/**
 * Decifra e valida o conteúdo. Lança erro para senha errada, arquivo alterado
 * ou conteúdo que não pareça um backup do app.
 */
export function decryptBackup(text: string, password: string): string {
  if (!password) throw new Error('Informe a senha do backup.');

  const envelope = parseEncryptedBackup(text);
  const salt = base64ToBytes(envelope.kdf.salt);
  const iv = base64ToBytes(envelope.cipher.iv);
  const data = base64ToBytes(envelope.data);
  if (salt.length < 8 || iv.length !== 12 || data.length < 16) {
    throw new Error('Backup corrompido ou incompleto.');
  }

  let plaintext: string;
  try {
    const key = deriveKey(password, salt, envelope.kdf.iterations);
    plaintext = bytesToUtf8(gcm(key, iv).decrypt(data));
  } catch {
    throw new Error('Senha incorreta ou arquivo corrompido.');
  }

  let content: any;
  try {
    content = JSON.parse(plaintext);
  } catch {
    throw new Error('O conteúdo descriptografado não é um backup válido.');
  }
  if (
    !content ||
    content.app !== 'Shotsy' ||
    (!Array.isArray(content.medications) &&
      !Array.isArray(content.treatments) &&
      !Array.isArray(content.weights))
  ) {
    throw new Error('O backup não contém dados reconhecidos.');
  }
  return plaintext;
}
