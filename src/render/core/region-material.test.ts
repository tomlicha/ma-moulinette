import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FINISH, GLASSES_REGIONS, REGION, type RegionName } from './asset-contract';
import { chestFrameOf, DOTS_FLOOR_M, dottedOf, finishesOf, fleshOf, roughnessOf, shownOf, wearsCap, type Kit } from './region-material';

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

describe('maillot à pois', () => {
  it('les pois ne couvrent que les zones du maillot, et seulement quand la tenue en a', () => {
    const dotted = dottedOf({ dots: 0xff0019 });
    const on = (r: RegionName) => dotted[REGION[r]];
    expect((['jersey', 'jerseyAlt', 'jerseyAccent'] as const).map(on)).toEqual([1, 1, 1]);
    expect((['skin', 'shorts', 'frame', 'helmet'] as const).map(on)).toEqual([0, 0, 0, 0]);
    expect(dottedOf({}).every((v) => v === 0)).toBe(true);
  });

  it('se placent dans le repère du buste, en mètres, quelle que soit l’échelle du maillage', () => {
    const chest = new THREE.Bone();
    chest.name = 'chest';
    const geometry = new THREE.BufferGeometry();
    const mesh = new THREE.SkinnedMesh(geometry);
    // Une géométrie quantifiée : ses unités valent 0,5 m, le buste est 1 m plus haut.
    const inverse = new THREE.Matrix4().makeTranslation(0, -1, 0).multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5));
    mesh.bind(new THREE.Skeleton([chest], [inverse]), new THREE.Matrix4());
    const at = new THREE.Vector3(2, 4, 0).applyMatrix4(chestFrameOf(mesh));
    expect(at.toArray()).toEqual([1, 1, 0]);
  });

  it('un maillage sans buste (le vélo, les chaussures) reste sous le plancher des pois', () => {
    expect(new THREE.Vector3(0, 1, 0).applyMatrix4(chestFrameOf(new THREE.Mesh())).y).toBeLessThan(DOTS_FLOOR_M);
  });
});

describe('casquette', () => {
  const model = (zone: number) => {
    const g = new THREE.BoxGeometry();
    g.setAttribute('_region', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(zone), 1));
    return new THREE.Group().add(new THREE.Mesh(g));
  };

  it('se reconnaît à son écusson', () => {
    expect(wearsCap(model(REGION.badge))).toBe(true);
    expect(wearsCap(model(REGION.helmet))).toBe(false);
  });

  it('reste en tissu quel que soit le vernis du casque choisi ; le casque, lui, le garde', () => {
    const kit: Kit = { helmet: { color: 1, roughness: 0.2 } };
    expect(roughnessOf(kit, true)[REGION.helmet]).toBeGreaterThan(0.8);
    expect(roughnessOf(kit, true)[REGION.helmetAlt]).toBeGreaterThan(0.8);
    expect(roughnessOf(kit, false)[REGION.helmet]).toBe(0.2);
    expect(roughnessOf(kit, true)[REGION.jersey]).toBe(DEFAULT_FINISH.jersey.roughness);
  });
});
