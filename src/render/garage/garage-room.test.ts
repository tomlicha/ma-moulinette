import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { OBJECTS, ROOM, WALL_POSTERS, wallPlaces, type Box } from '../../domain/garage/layout';
import { placeBoxes, placeFaces, type Showcase } from '../../domain/garage/showcase';
import { boardCanvasSize } from './garage-textures';
import { WALL_BAND, wallFrame } from './garage-camera';
import { recordsTier } from './garage-records';
import { buildGarageRoom, showcaseCase } from './garage-room';

const KINDS = ['gold', 'silver', 'medal', 'hidden'] as const;
const case22: Showcase = { places: Array.from({ length: 22 }, (_, i) => ({ id: `d${i}`, kind: KINDS[i % 4]! })), done: 17, total: 22, glow: 17 / 22 };

const canvas = () => ({ width: 8, height: 8 }) as HTMLCanvasElement;
const room = () => buildGarageRoom({ board: canvas(), blankBoard: canvas(), poster: canvas(), screen: canvas(), records: canvas(), wall: [canvas(), canvas(), canvas(), canvas()] });

/** Les maillages que la caméra peut dessiner : affichés, ainsi que tous leurs parents. */
function drawn(root: THREE.Object3D): number {
  let n = 0;
  root.traverseVisible((o) => (o as THREE.Mesh).isMesh && n++);
  return n;
}

describe('décor du garage', () => {
  it('tient en peu de maillages : un appel de dessin par pièce coûtait cher', () => {
    expect(drawn(room().root)).toBeLessThanOrEqual(45);
  });

  it('dessine le sol et les murs après les meubles : réunie d’un bloc, la pièce se coloriait deux fois', () => {
    const r = room();
    r.root.updateMatrixWorld(true);
    const late: number[] = [];
    const early: number[] = [];
    r.root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
      // La coque : les très grandes surfaces (sol, allée, murs).
      (o.parent!.renderOrder > 0 ? late : early).push(Math.max(size.x * size.y, size.x * size.z, size.y * size.z));
    });
    expect(Math.min(...late)).toBeGreaterThan(5);
    expect(late.length).toBeGreaterThan(0);
  });

  it('la verrière couvre la pièce sans dépasser derrière le mur du fond', () => {
    const r = room();
    r.root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(r.roof);
    expect(b.min.y).toBeGreaterThanOrEqual(ROOM.height - 0.1);
    expect(b.min.z).toBeGreaterThanOrEqual(ROOM.back - 0.15);
    expect(b.min.x).toBeLessThanOrEqual(-ROOM.halfWidth + 0.1);
    expect(b.max.x).toBeGreaterThanOrEqual(ROOM.halfWidth - 0.1);
  });

  it('la pastille du vélo quitte le support avec lui, et revient avec lui', () => {
    const r = room();
    const full = drawn(r.root);
    r.setBikeOnStand(false);
    expect(drawn(r.root)).toBe(full - 1);
    r.setBikeOnStand(true);
    expect(drawn(r.root)).toBe(full);
  });

  it('porte sur le monde : un pan de ciel au-dessus du mur du fond cache la route à travers la verrière, sans boucher la porte', () => {
    const r = room();
    expect(r.skyShield.visible).toBe(false);
    r.root.updateMatrixWorld(true);
    const eye = new THREE.Vector3(0, 1.6, 4);
    const hits = (x: number, y: number) =>
      new THREE.Raycaster(eye, new THREE.Vector3(x, y, ROOM.back).sub(eye).normalize()).intersectObject(r.skyShield).length;
    // Au-dessus du mur du fond, jusque loin sur les côtés.
    for (const x of [-6, 0, 6]) expect(hits(x, ROOM.height + 0.4)).toBeGreaterThan(0);
    // Par l'ouverture de la porte, rien : c'est là qu'on voit la route.
    const D = OBJECTS.door;
    expect(hits((D.min[0] + D.max[0]) / 2, D.max[1] / 2)).toBe(0);
    expect(hits((D.min[0] + D.max[0]) / 2, D.max[1] - 0.02)).toBe(0);
  });

  it('la vitrine tient à sa place, au-dessus du tableau : ses deux étages dans une seule caisse', () => {
    const c = showcaseCase();
    c.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(c);
    for (let i = 0; i < 3; i++) {
      expect(b.min.getComponent(i)).toBeCloseTo(OBJECTS.showcase.min[i]!, 1);
      expect(b.max.getComponent(i)).toBeCloseTo(OBJECTS.records.max[i]!, 1);
    }
  });

  it('pose un objet par place, en peu de maillages, remplacés et non empilés', () => {
    const r = room();
    const empty = drawn(r.root);
    r.setShowcase(case22);
    const once = drawn(r.root);
    expect(once - empty).toBeLessThanOrEqual(8);
    r.setShowcase(case22);
    expect(drawn(r.root)).toBe(once);
    const inBox = (p: THREE.Vector3, b: Box) => p.x >= b.min[0] - 1e-6 && p.x <= b.max[0] + 1e-6 && p.y >= b.min[1] - 1e-6 && p.y <= b.max[1] + 1e-6;
    const placed = (total: number) => {
      r.root.updateMatrixWorld(true);
      const pts: THREE.Vector3[] = [];
      r.showcase.places.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (!g) return;
        const at = g.getAttribute('position');
        for (let i = 0; i < at.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld));
      });
      const boxes = placeBoxes(total);
      expect(boxes.every((b) => pts.some((p) => inBox(p, b)))).toBe(true);
      expect(pts.every((p) => boxes.some((b) => inBox(p, b)))).toBe(true);
    };
    placed(22);
    r.setShowcase({ ...case22, places: [...case22.places, { id: 'x', kind: 'hidden' }], total: 23 });
    placed(23);
  });

  it('plus elle est remplie, plus sa lumière brille', () => {
    const r = room();
    const light = () => {
      const c = (r.showcase.strip.material as THREE.MeshBasicMaterial).color;
      return c.r + c.g + c.b;
    };
    r.setShowcase({ ...case22, glow: 0 });
    const dim = light();
    r.setShowcase({ ...case22, glow: 1 });
    expect(light()).toBeGreaterThan(dim + 0.3);
  });

  it('une place mise en avant s’éclaire, une seule ; aucune sans choix', () => {
    const r = room();
    r.setShowcase(case22);
    r.highlight(3);
    r.root.updateMatrixWorld(true);
    const h = r.showcase.highlight;
    expect(h.visible).toBe(true);
    const c = new THREE.Box3().setFromObject(h).getCenter(new THREE.Vector3());
    const b = placeBoxes(22)[3]!;
    expect(c.x).toBeGreaterThan(b.min[0]);
    expect(c.x).toBeLessThan(b.max[0]);
    expect(c.y).toBeGreaterThan(b.min[1]);
    expect(c.y).toBeLessThan(b.max[1]);
    r.highlight(undefined);
    expect(h.visible).toBe(false);
  });

  it('vue de biais, la lueur reste derrière la place : elle ne glisse pas sur la voisine', () => {
    const r = room();
    r.setShowcase(case22);
    const eye = new THREE.Vector3(0.4, 2.17, -0.3);
    r.lookFrom(eye);
    r.highlight(13);
    r.root.updateMatrixWorld(true);
    const lit = new THREE.Box3().setFromObject(r.showcase.highlight);
    const face = placeFaces(22)[13]!;
    // Chaque coin de la lueur, ramené le long du regard à la profondeur de l'objet, tombe sur le coin de sa place.
    const onFace = (p: THREE.Vector3) => eye.clone().lerp(p, (eye.z - face.min[2]) / (eye.z - p.z));
    for (const [corner, want] of [[lit.min, face.min], [lit.max, face.max]] as const) {
      const at = onFace(corner);
      expect(at.x).toBeCloseTo(want[0]);
      expect(at.y).toBeCloseTo(want[1]);
    }
  });

  it('trace le tableau en le découvrant de gauche à droite, sans le repeindre', () => {
    const r = room();
    const { mesh, texture } = r.board;
    const box = () => {
      r.root.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(mesh);
    };
    r.revealBoard(1);
    const full = box();
    const version = texture.version;
    r.revealBoard(0.25);
    const part = box();
    expect(part.min.x).toBeCloseTo(full.min.x);
    expect(part.max.x - part.min.x).toBeCloseTo((full.max.x - full.min.x) / 4);
    expect(texture.repeat.x).toBeCloseTo(0.25);
    expect(texture.version).toBe(version);
    expect(full.max.x).toBeLessThanOrEqual(OBJECTS.board.max[0]);
    r.revealBoard(0);
    expect(mesh.visible).toBe(false);
  });

  it('laisse mobiles les portes du placard, la porte du garage', () => {
    const r = room();
    const closed = drawn(r.root);
    r.setDoor(1);
    expect(drawn(r.root)).toBeLessThan(closed); // des lames sont passées derrière le linteau
    r.setDoor(0);
    expect(drawn(r.root)).toBe(closed);
    expect(r.wardrobeDoors[0].children.length).toBeGreaterThan(0);
  });

  it('la penderie (sans ses portes, qui s’ouvrent dans la pièce) tient à sa place', () => {
    const r = room();
    r.root.updateMatrixWorld(true);
    const b = new THREE.Box3();
    for (const part of r.wardrobeDoors[0].parent!.children) if (!r.wardrobeDoors.includes(part)) b.expandByObject(part);
    const W = OBJECTS.wardrobe;
    for (let i = 0; i < 3; i++) {
      expect(b.min.getComponent(i)).toBeGreaterThanOrEqual(W.min[i]! - 0.03);
      expect(b.max.getComponent(i)).toBeLessThanOrEqual(W.max[i]! + 0.03);
    }
  });

  it('la penderie pend autant de maillots que de couleurs, à ces couleurs', () => {
    const r = room();
    r.setRack([0x112233, 0x445566, 0x778899, 0xaabbcc]);
    const four = drawn(r.root);
    r.setRack([0xff0000, 0x00ff00]);
    expect(drawn(r.root)).toBe(four - 4); // deux cintres cachés : le maillot et son cintre
    const colors = new Set<number>();
    r.root.traverseVisible((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && m?.color) colors.add(m.color.getHex());
    });
    expect(colors.has(0xff0000)).toBe(true);
    expect(colors.has(0x00ff00)).toBe(true);
  });

  it('le vélo et les chaussures sont toujours là : seule la pastille change', () => {
    const r = room();
    const before = drawn(r.root);
    r.setConnected({ bike: true, shoes: true });
    expect(drawn(r.root)).toBe(before);
  });
});

describe('le tableau, agrandi à la place du calendrier', () => {
  it('descend où était le calendrier', () => {
    expect(OBJECTS.board.min[1]).toBeLessThanOrEqual(0.72);
  });

  it('se peint au rapport de son plan : rien n’est étiré', () => {
    const { mesh } = room().board;
    const { width, height } = (mesh.geometry as THREE.PlaneGeometry).parameters;
    const canvasSize = boardCanvasSize();
    expect(canvasSize.w / canvasSize.h).toBeCloseTo(width / height, 2);
  });

  it('les affiches du mur de droite sont décrochées au départ, et le bureau peut se cacher', () => {
    const r = room();
    expect(r.wall).toHaveLength(4);
    for (const slot of r.wall) expect(slot.group.visible).toBe(false);
    const shut = drawn(r.root);
    r.wall[0]!.group.visible = true;
    expect(drawn(r.root)).toBe(shut + 2); // son cadre et son dessin
    r.desk.visible = false;
    expect(drawn(r.root)).toBeLessThan(shut + 2);
    expect(r.screen.mesh.parent).toBe(r.desk);
  });

  it('face au mur, bureau et montant cachés, rien ne passe devant les affiches', () => {
    const r = room();
    r.desk.visible = false;
    r.jamb.visible = false;
    r.root.updateMatrixWorld(true);
    const f = wallFrame(844 / 390, WALL_BAND);
    const from = new THREE.Vector3(f.position.x, f.position.y, f.position.z);
    const seen = (o: THREE.Object3D | null): boolean => !o || (o.visible && seen(o.parent));
    for (const b of [...WALL_POSTERS, wallPlaces(true, 1)[0]!])
      for (const z of [b.min[2] + 0.01, b.max[2] - 0.01])
        for (const y of [b.min[1] + 0.01, b.max[1] - 0.01]) {
          const ray = new THREE.Raycaster(from, new THREE.Vector3(b.min[0], y, z).sub(from).normalize());
          const hit = ray.intersectObject(r.root, true).find((h) => seen(h.object));
          expect(hit!.point.x, `affiche en z = ${z}`).toBeGreaterThan(2.93);
        }
  });
});

describe('le Hall of fame, à l’étage de la vitrine', () => {
  it('est au-dessus des défis, de la même largeur, sous la verrière, et le tableau passe dessous', () => {
    const { showcase, records, board } = OBJECTS;
    expect(records.min[1]).toBeCloseTo(showcase.max[1]);
    for (const i of [0, 2] as const) expect([records.min[i], records.max[i]]).toEqual([showcase.min[i], showcase.max[i]]);
    expect(records.max[1]).toBeLessThanOrEqual(ROOM.height - 0.03);
    expect(board.max[1]).toBeLessThan(showcase.min[1]);
  });

  it('la plaque ne passe devant aucun des deux maillots', () => {
    const tier = recordsTier(canvas());
    tier.updateMatrixWorld(true);
    const jerseys: THREE.Box3[] = [];
    let plaque: THREE.Box3 | undefined;
    tier.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.geometry.type === 'ExtrudeGeometry') jerseys.push(new THREE.Box3().setFromObject(mesh));
      if ((mesh.material as THREE.MeshBasicMaterial).map) plaque = new THREE.Box3().setFromObject(mesh);
    });
    expect(jerseys).toHaveLength(2);
    for (const j of jerseys) expect(j.max.x <= plaque!.min.x || j.min.x >= plaque!.max.x).toBe(true);
  });

  it('expose les deux maillots, sans sortir de son étage', () => {
    const tier = recordsTier(canvas());
    tier.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(tier);
    for (let i = 0; i < 3; i++) {
      expect(b.min.getComponent(i)).toBeGreaterThanOrEqual(OBJECTS.records.min[i]! - 1e-3);
      expect(b.max.getComponent(i)).toBeLessThanOrEqual(OBJECTS.records.max[i]! + 1e-3);
    }
    const colors = new Set<number>();
    tier.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m) colors.add(m.color.getHex());
    });
    expect(colors.has(0x12a84f)).toBe(true); // le vert
    expect(colors.has(0xd0102a)).toBe(true); // les pois
  });
});
