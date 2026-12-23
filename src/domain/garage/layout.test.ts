import { describe, expect, it } from 'vitest';
import { OBJECTS, ROOM, SCREEN_FACE } from './layout';

describe('l’écran de l’ordinateur du garage', () => {
  const C = OBJECTS.computer;

  it('la face tient dans l’écran, et l’écran dans la pièce', () => {
    for (const i of [0, 1, 2] as const) {
      expect(SCREEN_FACE.min[i]).toBeGreaterThanOrEqual(C.min[i]);
      expect(SCREEN_FACE.max[i]).toBeLessThanOrEqual(C.max[i]);
    }
    expect(C.max[0]).toBeLessThan(ROOM.halfWidth);
  });

  it('au format large, comme l’écran qui s’ouvre dessus', () => {
    const ratio = (SCREEN_FACE.max[0] - SCREEN_FACE.min[0]) / (SCREEN_FACE.max[1] - SCREEN_FACE.min[1]);
    expect(ratio).toBeGreaterThan(1.55);
    expect(ratio).toBeLessThan(1.7);
  });
});
