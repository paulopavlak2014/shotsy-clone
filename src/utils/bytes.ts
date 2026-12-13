/** Conversões binárias puras (sem Buffer/atob/btoa), para web e Hermes. */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = index + 1 < bytes.length ? bytes[index + 1] : 0;
    const c = index + 2 < bytes.length ? bytes[index + 2] : 0;

    output += ALPHABET[a >> 2];
    output += ALPHABET[((a & 0x03) << 4) | (b >> 4)];
    output += index + 1 < bytes.length ? ALPHABET[((b & 0x0f) << 2) | (c >> 6)] : '=';
    output += index + 2 < bytes.length ? ALPHABET[c & 0x3f] : '=';
  }
  return output;
}

export function base64ToBytes(text: string): Uint8Array {
  const clean = String(text).replace(/[^A-Za-z0-9+/]/g, '');
  if (clean.length % 4 === 1) throw new Error('Base64 inválido');

  const output: number[] = [];
  for (let index = 0; index < clean.length; index += 4) {
    const a = ALPHABET.indexOf(clean[index]);
    const b = ALPHABET.indexOf(clean[index + 1]);
    const c = clean[index + 2] ? ALPHABET.indexOf(clean[index + 2]) : 0;
    const d = clean[index + 3] ? ALPHABET.indexOf(clean[index + 3]) : 0;
    if (a < 0 || b < 0 || c < 0 || d < 0) throw new Error('Base64 inválido');

    output.push((a << 2) | (b >> 4));
    if (clean[index + 2]) output.push(((b & 0x0f) << 4) | (c >> 2));
    if (clean[index + 3]) output.push(((c & 0x03) << 6) | d);
  }
  return new Uint8Array(output);
}

/** UTF-8 manual (Hermes não garante TextEncoder). */
export function utf8ToBytes(text: string): Uint8Array {
  const encoded = encodeURIComponent(text);
  const bytes: number[] = [];
  for (let index = 0; index < encoded.length; index += 1) {
    if (encoded[index] === '%') {
      bytes.push(parseInt(encoded.slice(index + 1, index + 3), 16));
      index += 2;
    } else {
      bytes.push(encoded.charCodeAt(index));
    }
  }
  return new Uint8Array(bytes);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  let encoded = '';
  for (const byte of bytes) {
    encoded += `%${byte.toString(16).padStart(2, '0')}`;
  }
  return decodeURIComponent(encoded);
}
