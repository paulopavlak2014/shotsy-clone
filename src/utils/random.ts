/**
 * Bytes aleatórios seguros quando disponíveis.
 * Em Android/Hermes antigos `crypto.getRandomValues` pode não existir;
 * o fallback evita crash (o app é local-only, mas preferimos o RNG nativo).
 */
export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const cryptoObj = (globalThis as unknown as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
    return bytes;
  }
  // Fallback: sem WebCrypto/RN crypto. Preenche sem travar o app.
  for (let i = 0; i < length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}
