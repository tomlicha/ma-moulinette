import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import type { Mouth } from './cross-streets';
import { archClearings, buildSegmentArches, SEGMENT_ARCH_REACH_M, segmentMarks } from './segment-arches';
import { ROAD_HALF, WorldLayout } from './world-layout';

const edges = new Set(COL_DES_ERABLES.edges.keys());
const marksOf = (id: string) => segmentMarks(edges).filter((m) => m.segmentId === id);

describe('les arches des segments', () => {
  it('une au départ et une à l’arrivée, avec leur texte', () => {
    expect(marksOf('mur')).toEqual([
      { segmentId: 'mur', at: 'start', edgeId: 'mur', s: 590, forward: true, text: 'DÉPART · Le Mur · 1,3 km · 7,3 %' },
      { segmentId: 'mur', at: 'finish', edgeId: 'mur', s: 1890, forward: true, text: 'ARRIVÉE · Le Mur' },
    ]);
    expect(marksOf('sprint-vallee')[0]!.text).toBe('DÉPART · Sprint de la Vallée · 300 m');
  });

  it('une seule pour le tour de vélodrome, départ et arrivée à la fois', () => {
    expect(marksOf('tour-velodrome')).toEqual([{ segmentId: 'tour-velodrome', at: 'lap', edgeId: 'velodrome-piste-2', s: 0, forward: true, text: 'TOUR · DÉPART / ARRIVÉE' }]);
  });

  it('aucune pour les virages de l’Alpe : leurs panneaux les disent', () => {
    expect([...marksOf('alpe-virage-21'), ...marksOf('alpe-virage-1')]).toEqual([]);
  });

  it('aucune pour les secteurs ni les descentes, chronométrés en fond', () => {
    expect([...marksOf('secteur-117-labelle'), ...marksOf('descente-117')]).toEqual([]);
  });

  it('aucune pour les tours complets : leur parcours a son arche d’arrivée', () => {
    expect([...marksOf('tour-gp-montreal'), ...marksOf('tour-tremblant')]).toEqual([]);
  });

  it('seulement les segments du monde affiché', () => {
    expect(segmentMarks(new Set(['mur']))).toHaveLength(2);
  });

  const layout = new WorldLayout(COL_DES_ERABLES);
  const arches = buildSegmentArches(layout);

  it('une arche par marque, peu d’objets à dessiner, visible de loin seulement jusqu’à 600 m', () => {
    expect(SEGMENT_ARCH_REACH_M).toBe(600);
    // Le vélodrome a déjà son portique d’arrivée et sa ligne : pas d’arche en plus pour le tour.
    expect(arches.children).toHaveLength(segmentMarks(edges).filter((m) => m.at !== 'lap').length);
    for (const arch of arches.children) {
      expect(arch.userData.reachM).toBe(600);
      const meshes = arch.children as THREE.Mesh[];
      expect(meshes.length).toBeLessThanOrEqual(5);
      for (const mesh of meshes) expect(Array.isArray(mesh.material)).toBe(false);
    }
  });

  it('le texte fait face à qui arrive, et la ligne est peinte sur la route', () => {
    arches.updateMatrixWorld(true);
    const arch = arches.children.find((c) => c.name === 'segment-start-mur')!;
    const edge = COL_DES_ERABLES.edges.get('mur')!;
    const heading = edge.headingAt(590);
    const travel = new THREE.Vector3(Math.cos(heading), 0, Math.sin(heading));
    const face = arch.getObjectByName('text') as THREE.Mesh;
    const normal = new THREE.Vector3().fromBufferAttribute(face.geometry.getAttribute('normal'), 0).transformDirection(face.matrixWorld);
    expect(normal.dot(travel)).toBeLessThan(-0.9);
    const line = arch.getObjectByName('line') as THREE.Mesh;
    const box = new THREE.Box3().setFromObject(line);
    const p = edge.pointAt(590);
    const y = layout.roadY('mur', edge.altitudeAt(590), p.x, p.z);
    expect(box.min.y).toBeGreaterThan(y - 0.2);
    expect(box.max.y).toBeLessThan(y + 0.3);
  });

  it('rien ne stationne devant une arche, côté barrières', () => {
    const edge = COL_DES_ERABLES.edges.get('mur')!;
    const zones = archClearings(layout);
    /** La place d'une voiture garée à `back` m avant le départ du Mur. */
    const parked = (back: number, side: number) => {
      const p = edge.pointAt(590 - back);
      const h = edge.headingAt(590 - back);
      return { x: p.x + Math.sin(h) * 4.65 * side, z: p.z - Math.cos(h) * 4.65 * side };
    };
    const inside = (at: { x: number; z: number }) => zones.some((c) => Math.hypot(c.x - at.x, c.z - at.z) < c.r + 1.1);
    for (const side of [-1, 1]) {
      // Jusqu'aux dernières oriflammes, 70 m avant la ligne.
      for (const back of [0, 3, 13, 30, 49, 70]) expect(inside(parked(back, side)), `${back}`).toBe(true);
      expect(inside(parked(95, side))).toBe(false);
    }
  });

  describe('les abords, loin en amont', () => {
    arches.updateMatrixWorld(true);
    /** Les sommets des barrières et des oriflammes d'une arche : leur écart à la route la plus proche et leur hauteur. */
    const roadside = (group: THREE.Group, name: string) => {
      const arch = group.children.find((c) => c.name === name)!;
      const mesh = (arch.getObjectByName('flags') ?? arch.getObjectByName('roadside')) as THREE.Mesh;
      mesh.updateWorldMatrix(true, false);
      const at = mesh.geometry.getAttribute('position');
      return Array.from({ length: at.count }, (_, i) => {
        const p = new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
        const hit = layout.nearestRoad(p.x, p.z);
        return { p, dist: hit.dist, up: p.y - layout.y(hit.alt, p.x, p.z), away: Math.hypot(p.x - arch.position.x, p.z - arch.position.z) };
      });
    };
    const barriers = (list: ReturnType<typeof roadside>) => list.filter((v) => v.up < 1.15 && v.up > 0.4 && v.dist < ROAD_HALF + 1.1);
    /** Le nombre de mâts : les sommets hauts, regroupés à moins de 3 m les uns des autres. */
    const masts = (list: ReturnType<typeof roadside>) => {
      const seen: THREE.Vector3[] = [];
      for (const { p } of list.filter((v) => v.up > 2)) if (!seen.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3)) seen.push(p);
      return seen.length;
    };

    for (const name of ['segment-start-mur', 'segment-finish-mur', 'segment-start-sprint-vallee', 'segment-finish-sprint-vallee']) {
      it(`${name} : des barrières sur plus de 40 m`, () => {
        const low = barriers(roadside(arches, name));
        expect(Math.max(...low.map((v) => v.away))).toBeGreaterThan(42);
        // Sans trou : pas plus de 3 m entre deux sommets qui se suivent.
        const along = low.map((v) => v.away).sort((a, b) => a - b);
        expect(Math.max(...along.slice(1).map((d, i) => d - along[i]!))).toBeLessThan(3);
      });
    }

    it('dix oriflammes de chaque côté, jusqu’à 70 m avant la ligne', () => {
      for (const name of ['segment-start-mur', 'segment-finish-mur', 'segment-start-sprint-vallee']) {
        const list = roadside(arches, name);
        expect(masts(list), name).toBe(20);
        expect(Math.max(...list.filter((v) => v.up > 2).map((v) => v.away)), name).toBeGreaterThan(62);
      }
    });

    it('une ligne toute proche du début de sa route : les abords continuent sur la route d’avant', () => {
      for (const name of ['segment-start-camillien', 'segment-start-col', 'segment-start-sprint-canal']) {
        expect(Math.max(...barriers(roadside(arches, name)).map((v) => v.away)), name).toBeGreaterThan(30);
      }
    });

    it('rien sur la chaussée d’une autre route', () => {
      for (const arch of arches.children) expect(roadside(arches, arch.name).filter((v) => v.up < 1.5 && v.dist < ROAD_HALF), arch.name).toEqual([]);
    });

    it('les barrières s’interrompent devant une rue transversale', () => {
      // Une rue qui débouche des deux côtés du Mur, 30 m avant son départ.
      const edge = COL_DES_ERABLES.edges.get('mur')!;
      const p = edge.pointAt(560);
      const h = edge.headingAt(560);
      const at = (lat: number) => ({ x: p.x + Math.sin(h) * lat, z: p.z - Math.cos(h) * lat });
      const street = { arm: { width: 7, pts: [at(-12), at(12)] } } as unknown as Mouth;
      const near = (group: THREE.Group) => barriers(roadside(group, 'segment-start-mur')).filter((v) => Math.hypot(v.p.x - p.x, v.p.z - p.z) < 6);
      expect(near(arches).length).toBeGreaterThan(0);
      expect(near(buildSegmentArches(layout, [street]))).toEqual([]);
    });
  });

  describe('les arches d’une montée, façon Tour de France', () => {
    const arch = (name: string) => {
      arches.updateMatrixWorld(true);
      return arches.children.find((c) => c.name === name)!;
    };
    const points = (of: string, name: string) => {
      const mesh = arch(of).getObjectByName(name) as THREE.Mesh;
      const at = mesh.geometry.getAttribute('position');
      return Array.from({ length: at.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrix));
    };
    const top = (list: THREE.Vector3[], from: number, to: number) => Math.max(...list.filter((p) => Math.abs(p.x) >= from && Math.abs(p.x) < to).map((p) => p.y));

    for (const name of ['segment-start-mur', 'segment-finish-mur']) {
      it(`${name} : un gros boudin aux épaules rondes, couronné de sommets`, () => {
        const body = points(name, 'body');
        // Au coin, le boudin retombe : un portique carré resterait à la même hauteur jusqu'au bord.
        expect(top(body, 3, 3.5) - top(body, 5.4, 5.7)).toBeGreaterThan(0.6);
        // Les sommets dépassent nettement la poutre, au milieu.
        expect(top(body, 0, 2) - top(body, 3, 3.5)).toBeGreaterThan(1);
        // Un boudin épais, pas un tube de clôture.
        const post = body.filter((p) => p.x > 0 && p.y > 2 && p.y < 3);
        expect(Math.max(...post.map((p) => p.x)) - Math.min(...post.map((p) => p.x))).toBeGreaterThan(1.3);
      });

      it(`${name} : on passe dessous, et la banderole fait face à qui arrive`, () => {
        for (const part of ['body', 'text']) expect(points(name, part).filter((p) => Math.abs(p.x) <= ROAD_HALF && p.y < 4)).toEqual([]);
        const geometry = (arch(name).getObjectByName('text') as THREE.Mesh).geometry;
        const at = geometry.getAttribute('position');
        const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(at, geometry.index!.getX(k))) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
        expect(new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize().z).toBeLessThan(-0.9);
        // La banderole est devant le boudin, pas dedans.
        const front = Math.min(...points(name, 'body').filter((p) => Math.abs(p.x) < 1 && p.y > 6 && p.y < 7).map((p) => p.z));
        expect(Math.max(...points(name, 'text').map((p) => p.z))).toBeLessThanOrEqual(front);
      });

      it(`${name} : barrières et oriflammes au bord, rien sur la chaussée, et reste léger`, () => {
        const side = points(name, 'roadside');
        expect(Math.min(...side.map((p) => p.z))).toBeLessThan(-18);
        expect(side.filter((p) => Math.abs(p.x) < ROAD_HALF && p.z > -8)).toEqual([]);
        const triangles = (arch(name).children as THREE.Mesh[]).reduce((sum, m) => sum + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3, 0);
        expect(triangles).toBeLessThan(10_000);
      });
    }

    it('des encouragements peints sur la route avant le départ seulement', () => {
      const paint = points('segment-start-mur', 'paint');
      expect(Math.max(...paint.map((p) => p.z))).toBeLessThan(-3);
      expect(Math.max(...paint.map((p) => Math.abs(p.x)))).toBeLessThan(ROAD_HALF + 0.5);
      expect(arch('segment-finish-mur').getObjectByName('paint')).toBeUndefined();
    });
  });

  describe('le départ d’un sprint', () => {
    const arch = () => {
      arches.updateMatrixWorld(true);
      return arches.children.find((c) => c.name === 'segment-start-sprint-vallee')!;
    };
    /** Les sommets d’une pièce, dans le repère de l’arche (x en travers, z dans le sens de la marche). */
    const points = (name: string) => {
      const mesh = arch().getObjectByName(name) as THREE.Mesh;
      const at = mesh.geometry.getAttribute('position');
      return Array.from({ length: at.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrix));
    };
    /** Chaque sommet vu depuis la route (elle tourne et monte) : écart à l'axe (signé) et hauteur au-dessus. */
    const fromRoad = (name: string) => {
      const edge = COL_DES_ERABLES.edges.get('vallee')!;
      const axis = Array.from({ length: 401 }, (_, i) => {
        const s = 1620 - i * 0.1;
        const p = edge.pointAt(s);
        return { x: p.x, z: p.z, y: layout.roadY('vallee', edge.altitudeAt(s), p.x, p.z), h: edge.headingAt(s) };
      });
      const to = arch().matrixWorld;
      return points(name).map((local) => {
        const w = local.clone().applyMatrix4(to);
        const near = axis.reduce((best, a) => (Math.hypot(w.x - a.x, w.z - a.z) < Math.hypot(w.x - best.x, w.z - best.z) ? a : best));
        return { side: (w.z - near.z) * Math.cos(near.h) - (w.x - near.x) * Math.sin(near.h), up: w.y - near.y };
      });
    };
    const top = (list: THREE.Vector3[], from: number, to: number) => Math.max(...list.filter((p) => Math.abs(p.x) >= from && Math.abs(p.x) < to).map((p) => p.y));

    it('est arrondi et penché vers l’avant, pas un portique carré', () => {
      const body = points('body');
      // Le haut retombe en courbe vers les côtés (un portique resterait à la même hauteur).
      expect(top(body, 1.5, 2) - top(body, 4, 4.5)).toBeGreaterThan(0.8);
      const mean = (list: THREE.Vector3[]) => list.reduce((sum, p) => sum + p.z, 0) / list.length;
      expect(mean(body.filter((p) => p.y > 6)) - mean(body.filter((p) => p.y < 1))).toBeGreaterThan(0.6);
    });

    it('sa banderole fait face à qui arrive', () => {
      const geometry = (arch().getObjectByName('text') as THREE.Mesh).geometry;
      const at = geometry.getAttribute('position');
      const index = geometry.index!;
      // Le sens des triangles (et non les normales écrites) décide de la face dessinée.
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(at, index.getX(k))) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      expect(new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize().z).toBeLessThan(-0.9);
    });

    it('de petites ailes de chaque côté, qui dépassent à peine', () => {
      const body = points('body');
      for (const side of [-1, 1]) {
        const reach = Math.max(...body.filter((p) => p.y > 1.5 && p.y < 5.5).map((p) => p.x * side));
        // Le flanc du tube s'arrête vers 5,6 m : au-delà, ce sont les ailes, d'un mètre au plus.
        expect(reach).toBeGreaterThan(5.8);
        expect(reach).toBeLessThan(6.5);
      }
    });

    it('on passe dessous : rien au-dessus de la chaussée à moins de 4 m', () => {
      for (const name of ['body', 'text']) expect(points(name).filter((p) => Math.abs(p.x) <= ROAD_HALF && p.y < 4)).toEqual([]);
    });

    it('des oriflammes au bord de la route avant la ligne, et la ligne peinte', () => {
      const flags = points('flags');
      expect(Math.min(...flags.map((p) => p.z))).toBeLessThan(-18);
      expect(flags.filter((p) => Math.abs(p.x) < ROAD_HALF && p.z > -8)).toEqual([]);
      const paint = points('line');
      // Rien de sombre sous les flèches : le jaune y virait au kaki.
      expect(Math.min(...paint.map((p) => p.z))).toBeGreaterThan(-1);
      expect(Math.max(...paint.map((p) => Math.abs(p.y)))).toBeLessThan(0.6);
    });

    it('des flèches pleines, opaques, en jaune et vert purs', () => {
      const neon = arch().getObjectByName('neon') as THREE.Mesh;
      const color = neon.geometry.getAttribute('color');
      const solid = new Set<string>();
      for (let i = 0; i < color.count; i++) if (color.getW(i) === 1) solid.add(`${color.getX(i).toFixed(2)} ${color.getY(i).toFixed(2)} ${color.getZ(i).toFixed(2)}`);
      expect([...solid]).toContain(new THREE.Color(0xfff200).toArray().map((v) => v.toFixed(2)).join(' '));
      const at = neon.geometry.getAttribute('position');
      const rank = neon.geometry.getAttribute('rank');
      // La première flèche : le plus gros de sa surface est opaque.
      let area = 0;
      let opaque = 0;
      for (let i = 0; i < at.count; i += 3) {
        if (rank.getX(i) !== 0) continue;
        const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(at, i + k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
        const size = b.sub(a).cross(c.sub(a)).length() / 2;
        area += size;
        if ([0, 1, 2].every((k) => color.getW(i + k) === 1)) opaque += size;
      }
      expect(opaque / area).toBeGreaterThan(0.4);
    });

    it('de grandes flèches néon sur la route, qui s’allument l’une après l’autre vers la ligne', () => {
      const neon = arch().getObjectByName('neon') as THREE.Mesh;
      const flat = points('neon');
      expect(Math.max(...flat.map((p) => p.x)) - Math.min(...flat.map((p) => p.x))).toBeGreaterThan(5);
      expect(Math.min(...flat.map((p) => p.z))).toBeLessThan(-18);
      // Tout est à plat : on roule dessus, et rien ne se dresse sur les bords.
      expect(fromRoad('neon').filter((p) => Math.abs(p.up) > 0.3)).toEqual([]);
      // Cinq flèches puis la ligne : un rang par élément, qui monte en approchant.
      const rank = neon.geometry.getAttribute('rank');
      const ranks = [0, 1, 2, 3, 4, 5].map((r) => flat.filter((_, i) => rank.getX(i) === r));
      expect(ranks.every((list) => list.length > 0)).toBe(true);
      const middles = ranks.map((list) => list.reduce((sum, p) => sum + p.z, 0) / list.length);
      expect(middles).toEqual([...middles].sort((a, b) => a - b));
      const material = neon.material as THREE.MeshBasicNodeMaterial;
      expect(material.colorNode).toBeTruthy();
      expect([material.transparent, material.toneMapped, neon.castShadow]).toEqual([true, false, false]);
    });

    it('lisible depuis la selle : de longues flèches', () => {
      const neon = arch().getObjectByName('neon') as THREE.Mesh;
      const flat = points('neon');
      const rank = neon.geometry.getAttribute('rank');
      // Vue presque à plat, une flèche courte s'écrase : au moins 4 m dans le sens de la route.
      const color = neon.geometry.getAttribute('color'); // l'aplat seul : le halo ne fait pas la flèche
      const road = fromRoad('neon');
      const first = flat.filter((_, i) => rank.getX(i) === 0 && color.getW(i) === 1 && Math.abs(road[i]!.side) <= ROAD_HALF).map((p) => p.z);
      expect(Math.max(...first) - Math.min(...first)).toBeGreaterThan(4);
    });

    it('des barrières vertes et jaunes des deux côtés, sans rien sur la chaussée', () => {
      const barriers = (name: string) => {
        const mesh = arches.children.find((c) => c.name === name)!.getObjectByName(name.includes('start') ? 'flags' : 'roadside') as THREE.Mesh;
        const at = mesh.geometry.getAttribute('position');
        const color = mesh.geometry.getAttribute('color');
        return Array.from({ length: at.count }, (_, i) => ({ p: new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrix), c: new THREE.Color(color.getX(i), color.getY(i), color.getZ(i)).getHexString() })).filter(
          ({ p }) => p.y < 1.2 && p.z < -2 && p.z > -12 && Math.abs(p.x) < ROAD_HALF + 1.1,
        );
      };
      arches.updateMatrixWorld(true);
      for (const name of ['segment-start-sprint-vallee', 'segment-finish-sprint-vallee']) {
        const low = barriers(name);
        for (const side of [-1, 1]) expect(low.filter(({ p }) => p.x * side > ROAD_HALF).length, name).toBeGreaterThan(20);
        expect(low.filter(({ p }) => Math.abs(p.x) <= ROAD_HALF), name).toEqual([]);
        expect(new Set(low.map(({ c }) => c)), name).toEqual(new Set(['12a84f', 'ffd400', 'c4c8cf']));
      }
    });

    it('reste léger', () => {
      const triangles = (arch().children as THREE.Mesh[]).reduce((sum, m) => sum + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3, 0);
      expect(triangles).toBeLessThan(7000);
    });
  });
});
