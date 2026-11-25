const BASE = '-0000-1000-8000-00805f9b34fb';

/**
 * `0x1826` ou `'1826'` → UUID 128 bits en minuscules, comme `BluetoothUUID.canonicalUUID`. Sans dépendre de ce global :
 * certains navigateurs à Bluetooth ajouté (Bluefy sur iPad) ne le fournissent pas, ou rendent des UUID en majuscules.
 */
export function canonicalUUID(u: number | string): string {
  if (typeof u === 'number') return `${u.toString(16).padStart(8, '0')}${BASE}`;
  const s = u.toLowerCase();
  if (/^[0-9a-f]{4}$/.test(s)) return `0000${s}${BASE}`;
  if (/^[0-9a-f]{8}$/.test(s)) return `${s}${BASE}`;
  return s;
}
