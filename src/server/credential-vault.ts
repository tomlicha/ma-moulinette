/** Coffre des identifiants d'intégrations (Final Surge, TrainingPeaks) : AES-GCM, clé maître fournie par le Worker, jamais stockée. */
const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

async function encryptionKey(secret: string, secretName: string): Promise<CryptoKey> {
  if (!secret || secret.length < 32) throw new Error(`${secretName} doit contenir au moins 32 caractères.`);
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(secret));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(value: string, secret: string, secretName: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await encryptionKey(secret, secretName), enc.encode(value));
  return JSON.stringify({ iv: b64(iv), data: b64(new Uint8Array(encrypted)) });
}

export async function unseal(value: string, secret: string, secretName: string): Promise<string> {
  const stored = JSON.parse(value) as { iv: string; data: string };
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(stored.iv) }, await encryptionKey(secret, secretName), unb64(stored.data));
  return new TextDecoder().decode(plain);
}
