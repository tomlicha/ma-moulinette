import { describe, expect, it } from 'vitest';
import { GIFT_BOXES, gifts, LID_M } from './christmas-gifts';

const geo = gifts().mesh().geometry;
geo.computeBoundingBox();
const pos = geo.getAttribute('position');

describe('cadeaux de Noël', () => {
  it('portent un nœud qui dépasse nettement des couvercles', () => {
    const tallestLid = Math.max(...GIFT_BOXES.map((b) => b.h)) + LID_M;
    expect(geo.boundingBox!.max.y).toBeGreaterThan(tallestLid + 0.2);
  });

  it('restent enfoncés dans le sol, pour ne pas flotter dans une pente', () => {
    expect(geo.boundingBox!.min.y).toBeCloseTo(-0.3);
  });

  it('ne débordent pas vers la route', () => {
    let far = 0;
    for (let i = 0; i < pos.count; i++) far = Math.max(far, Math.hypot(pos.getX(i), pos.getZ(i)));
    expect(far).toBeLessThan(1.7);
  });

  it('restent légers : des centaines de tas sur le réseau', () => {
    expect(pos.count / 3).toBeLessThanOrEqual(900);
  });
});
