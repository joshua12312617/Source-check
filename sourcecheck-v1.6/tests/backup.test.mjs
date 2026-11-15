import assert from 'node:assert/strict';
import { encryptBackup, decryptBackup } from '../secure-backup.js';

const payload = { sourcecheckSaved: [{ title: 'Private thesis source' }], sourcecheckEvidence: [{ claim: 'Example' }], sourcecheckSettings: { theme: 'dark' } };
const encrypted = await encryptBackup(payload, 'correct horse battery');
assert.equal(encrypted.format, 'SourceCheckEncryptedBackup');
assert.equal(encrypted.algorithm, 'AES-256-GCM');
assert.notEqual(encrypted.ciphertext, JSON.stringify(payload));
const restored = await decryptBackup(encrypted, 'correct horse battery');
assert.deepEqual(restored, payload);
await assert.rejects(() => encryptBackup(payload, 'short'), /at least 10 characters/);
await assert.rejects(() => decryptBackup(encrypted, 'wrong passphrase'), /Could not decrypt/);
await assert.rejects(() => decryptBackup({ ...encrypted, version: 99 }, 'correct horse battery'), /not a supported/);
console.log('Encrypted backup and restore tests passed');
