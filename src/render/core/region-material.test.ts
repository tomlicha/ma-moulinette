import { describe, expect, it } from 'vitest';
import { DEFAULT_FINISH, GLASSES_REGIONS, REGION, type RegionName } from './asset-contract';
import { finishesOf, fleshOf, shownOf, type Kit } from './region-material';

const upper = (kit: Parameters<typeof finishesOf>[0]) => finishesOf(kit)[REGION.runUpper]!.color;

describe('tige de la chaussure de running', () => {
  it('prend les chaussures du vestiaire, sinon la couleur du maillot, sinon la sienne', () => {
    expect(upper({ shoe: { color: 1 }, jersey: { color: 2 } })).toBe(1);
    expect(upper({ jersey: { color: 2 } })).toBe(2);
    expect(upper({})).toBe(DEFAULT_FINISH.runUpper.color);
  });
});

describe('lunettes', () => {
  it('les verres des trois paires prennent la couleur choisie', () => {
    const f = finishesOf({ lens: { color: 0x4fa8ff } });
    for (const r of ['lens', 'lensHalf', 'lensRound'] as const) expect(f[REGION[r]]!.color, r).toBe(0x4fa8ff);
  });

  it('seule la paire portée est montrée, le grand écran par défaut', () => {
    const on = (kit: Kit, r: RegionName) => shownOf(kit)[REGION[r]];
    expect(on({}, 'lens')).toBe(1);
    expect(on({}, 'eyewear')).toBe(1);
    expect(on({}, 'lensHalf')).toBe(0);
    expect(on({ glasses: 'round' }, 'eyewearRound')).toBe(1);
    expect(on({ glasses: 'round' }, 'eyewear')).toBe(0);
    expect(on({ glasses: 'half' }, 'lensHalf')).toBe(1);
    expect((['lens', 'lensHalf', 'lensRound'] as const).map((r) => on({ glasses: 'none' }, r))).toEqual([0, 0, 0]);
    expect(on({ glasses: 'none' }, 'skin')).toBe(1);
  });

  it('chaque modèle a ses deux zones', () => {
    expect(GLASSES_REGIONS.shield).toEqual({ lens: 'lens', frame: 'eyewear' });
    expect(GLASSES_REGIONS.half).toEqual({ lens: 'lensHalf', frame: 'eyewearHalf' });
    expect(GLASSES_REGIONS.round).toEqual({ lens: 'lensRound', frame: 'eyewearRound' });
  });
});

describe('shownOf avec une pièce seule', () => {
  it('seules les zones demandées se dessinent, et une paire de lunettes non portée reste cachée', () => {
    const shown = shownOf({}, ['jersey', 'jerseyAlt', 'lensRound']);
    expect(shown[REGION.jersey]).toBe(1);
    expect(shown[REGION.jerseyAlt]).toBe(1);
    expect(shown[REGION.skin]).toBe(0);
    expect(shown[REGION.frame]).toBe(0);
    expect(shown[REGION.lensRound]).toBe(0); // le grand écran est porté
  });
});


describe('mains nues', () => {
  it('sans gants, la zone des gants s’éclaire comme la peau ; gantée, comme un tissu', () => {
    expect(fleshOf({})[REGION.skin]).toBe(1);
    expect(fleshOf({})[REGION.glove]).toBe(1);
    expect(fleshOf({ glove: { color: 1 } })[REGION.glove]).toBe(0);
    expect(fleshOf({ glove: { color: 1 } })[REGION.skin]).toBe(1);
    expect(fleshOf({})[REGION.jersey]).toBe(0);
  });

  it('sans gants, la main a la couleur de la peau de ce coureur', () => {
    expect(finishesOf({ skin: { color: 0x8d5a3b } })[REGION.glove]!.color).toBe(0x8d5a3b);
    expect(finishesOf({ skin: { color: 0x8d5a3b }, glove: { color: 7 } })[REGION.glove]!.color).toBe(7);
    expect(finishesOf({})[REGION.glove]).toEqual(finishesOf({})[REGION.skin]);
  });
});
