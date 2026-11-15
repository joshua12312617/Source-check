const VERSION = 1;
const ITERATIONS = 310000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function base64ToBytes(value) {
  const binary = atob(String(value || ''));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function deriveKey(passphrase, salt, usages) {
  if (!globalThis.crypto?.subtle) throw new Error('Secure encryption is not available in this browser context. Open SourceCheck from Chrome and try again.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, usages);
}

export async function encryptBackup(payload, passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < 10) throw new Error('Use a passphrase with at least 10 characters.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ['encrypt']);
  const plaintext = encoder.encode(JSON.stringify({ format: 'SourceCheckEncryptedBackup', version: VERSION, exportedAt: new Date().toISOString(), payload }));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return { format: 'SourceCheckEncryptedBackup', version: VERSION, algorithm: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256', iterations: ITERATIONS, salt: bytesToBase64(salt), iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
}

export async function decryptBackup(envelope, passphrase) {
  if (!envelope || envelope.format !== 'SourceCheckEncryptedBackup' || envelope.version !== VERSION || envelope.algorithm !== 'AES-256-GCM' || envelope.kdf !== 'PBKDF2-SHA-256') {
    throw new Error('This is not a supported SourceCheck encrypted backup.');
  }
  if (typeof passphrase !== 'string' || !passphrase) throw new Error('Enter the backup passphrase.');
  try {
    const salt = base64ToBytes(envelope.salt); const iv = base64ToBytes(envelope.iv); const ciphertext = base64ToBytes(envelope.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error('Backup fields are invalid.');
    const iterations = Number(envelope.iterations);
    if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000) throw new Error('Backup key-derivation settings are invalid.');
    const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    const parsed = JSON.parse(decoder.decode(plaintext));
    if (parsed?.format !== 'SourceCheckEncryptedBackup' || !parsed.payload || typeof parsed.payload !== 'object') throw new Error('Decrypted data has an invalid format.');
    return parsed.payload;
  } catch (error) {
    if (/invalid format|not a supported/i.test(error.message)) throw error;
    throw new Error('Could not decrypt this backup. The passphrase may be wrong or the file may be damaged.');
  }
}
