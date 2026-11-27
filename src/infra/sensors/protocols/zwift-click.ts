/**
 * Manettes Zwift Click, premier modèle et v2. Zwift n'a pas publié ce protocole : les faits viennent d'implémentations
 * ouvertes, relues le 27 novembre 2026 (BikeControl, ex-SwiftControl ; qdomyos-zwift pour la trame du premier modèle ;
 * le blog Makinolo, « Zwift Ride protocol »). Aucun code n'est repris.
 *
 * La manette expose le service Zwift (voir zwift.ts) : on s'abonne aux notifications et aux indications, on écrit
 * « RideOn » (sans chiffrement), et chaque appui arrive en notification : un octet de type, puis un message protobuf.
 * Non essayé sur matériel : seul le décodage est couvert par les tests.
 */

/** Ce qu'une trame dit : les deux sens tenus à cet instant, ou le niveau de la pile. */
export type ClickFrame = { kind: 'buttons'; up: boolean; down: boolean } | { kind: 'battery'; percent: number };

export const CLICK_MESSAGE = {
  /** Premier modèle : deux champs, 1 le bouton +, 2 le bouton − ; 0 : appuyé. */
  buttons: 0x37,
  /** v2 (comme le Zwift Ride) : champ 1, un masque de 32 bits où un bit à 0 est un bouton appuyé. */
  padButtons: 0x23,
  battery: 0x19,
  /** Rien à dire, émis en continu. */
  idle: 0x15,
} as const;

/** v2 : les gâchettes de la manette de droite montent les vitesses, celles de gauche les descendent. */
const PAD_UP = 0x1000 | 0x2000;
const PAD_DOWN = 0x0100 | 0x0200;

/** Champs entiers d'un message protobuf ; la lecture s'arrête au premier champ d'une autre forme. */
function varintFields(b: Uint8Array): Map<number, number> {
  const out = new Map<number, number>();
  let i = 0;
  const varint = () => {
    let value = 0;
    for (let scale = 1; i < b.length; scale *= 128) {
      const byte = b[i++]!;
      value += (byte & 0x7f) * scale;
      if (!(byte & 0x80)) return value;
    }
    return undefined;
  };
  while (i < b.length) {
    const tag = varint();
    if (tag === undefined || tag % 8 !== 0) break;
    const value = varint();
    if (value === undefined) break;
    out.set(Math.floor(tag / 8), value);
  }
  return out;
}

/** `undefined` pour une trame qui ne dit rien des boutons ni de la pile. */
export function decodeClickFrame(frame: Uint8Array): ClickFrame | undefined {
  const fields = varintFields(frame.subarray(1));
  switch (frame[0]) {
    case CLICK_MESSAGE.buttons:
      return { kind: 'buttons', up: fields.get(1) === 0, down: fields.get(2) === 0 };
    case CLICK_MESSAGE.padButtons: {
      const map = fields.get(1);
      if (map === undefined) return undefined;
      const pressed = ~map >>> 0;
      return { kind: 'buttons', up: (pressed & PAD_UP) !== 0, down: (pressed & PAD_DOWN) !== 0 };
    }
    case CLICK_MESSAGE.battery: {
      const percent = fields.get(2);
      return percent === undefined ? undefined : { kind: 'battery', percent };
    }
    default:
      return undefined;
  }
}
