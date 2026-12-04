/** Des octets en base64, par tranches : `String.fromCharCode(...bytes)` déborderait la pile sur un gros fichier. */
export function toBase64(bytes: Uint8Array): string {
  let raw = '';
  for (let i = 0; i < bytes.length; i += 0x8000) raw += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(raw);
}
