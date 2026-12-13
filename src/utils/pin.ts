/**
 * PIN local: hash PBKDF2-SHA256 com salt aleatório.
 * O PIN nunca é armazenado em claro.
 */
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { randomBytes } from '@noble/hashes/utils';
import { base64ToBytes, bytesToBase64, utf8ToBytes } from './bytes';

const VERSION = 'v1';
const ITERATIONS = 60000;
const MAX_ITERATIONS = 500000;

export function isValidPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4,8}$/.test(pin);
}

/** Formato: v1$iterações$salt(base64)$hash(base64) */
export function hashPin(pin: string): string {
  if (!isValidPin(pin)) throw new Error('O PIN deve ter de 4 a 8 dígitos.');
  const salt = randomBytes(16);
  const key = pbkdf2(sha256, utf8ToBytes(pin), salt, { c: ITERATIONS, dkLen: 32 });
  return `${VERSION}$${ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(key)}`;
}

export function verifyPin(pin: string, stored: string | null | undefined): boolean {
  if (!isValidPin(pin) || typeof stored !== 'string') return false;

  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== VERSION) return false;

  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > MAX_ITERATIONS) {
    return false;
  }

  try {
    const salt = base64ToBytes(parts[2]);
    const expected = base64ToBytes(parts[3]);
    const actual = pbkdf2(sha256, utf8ToBytes(pin), salt, {
      c: iterations,
      dkLen: expected.length,
    });
    if (actual.length !== expected.length) return false;

    let diff = 0;
    for (let index = 0; index < actual.length; index += 1) {
      diff |= actual[index] ^ expected[index];
    }
    return diff === 0;
  } catch {
    return false;
  }
}
