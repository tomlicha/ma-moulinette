import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { CityBuilding } from '../../domain/course/courses/montreal-city';
import { COL_DES_ERABLES } from '../../domain/course/courses/col-des-erables';
import { drain } from '../../shared/util/background';
import { buildCityBuildings } from './city-buildings';
import { alleySpots, cityMouths, crossClearings, inCrossStreet } from './cross-streets';
import { buildCityStreets } from './city-streets';
import { raceClearings } from './race-day-layout';
import { cityStreetStretches } from './street-stretches';
import { WinterMask } from './winter';
import { WorldLayout } from './world-layout';

const layout = new WorldLayout(COL_DES_ERABLES);
const footprints = drain(buildCityBuildings(layout, [])).userData.footprints as CityBuilding[];
const group = drain(buildCityStreets(layout, footprints));
const meshes = group.children as THREE.InstancedMesh[];

/** Les quatre coins au sol de chaque instance, et son centre. */
function placed(mesh: THREE.InstancedMesh) {
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!;
  const m = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    const corners = [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(m));
    return { corners, centre: new THREE.Vector3().setFromMatrixPosition(m) };
  });
}

describe('les rues de Montréal', () => {
  it('se garnissent d’un maillage instancié par sorte, dessiné de près', () => {
    expect(meshes.length).toBeLessThanOrEqual(12);
    for (const m of meshes) {
      expect(m.name).toMatch(/^street-/);
      expect(m.userData.nearby).toBe(true);
    }
    const cars = meshes.filter((m) => /sedan|hatch|suv/.test(m.name)).reduce((n, m) => n + m.count, 0);
    expect(cars).toBeGreaterThan(300);
  });

  it('s’interrompent aux rues transversales et aux ruelles, qui reçoivent leurs objets', () => {
    const stretches = cityStreetStretches(layout);
    const mouths = cityMouths(layout, stretches);
    const alleys = alleySpots(layout, stretches, mouths, footprints);
    const crossed = drain(buildCityStreets(layout, footprints, undefined, [], mouths, alleys));
    for (const part of ['light', 'stop', 'barrier', 'woodfence', 'shed', 'bush']) expect((crossed.getObjectByName(`street-${part}`) as THREE.InstancedMesh)?.count, part).toBeGreaterThan(0);
    // Aucune voiture garée à cheval sur un débouché : dans les bandes du bord, les rues sont libres.
    for (const mesh of crossed.children as THREE.InstancedMesh[]) {
      if (!/sedan|hatch|suv/.test(mesh.name)) continue;
      for (const { centre } of placed(mesh)) {
        if (layout.nearestRoad(centre.x, centre.z).dist < 6) expect(inCrossStreet(mouths, centre.x, centre.z, 2), `${centre.x} ${centre.z}`).toBe(false);
      }
    }
  });

  it('laissent la place à ce qui est déjà planté là, même au bout d’une voiture', () => {
    const sedans = (g: THREE.Group) => g.children.find((m) => m.name === 'street-sedan') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    sedans(group).getMatrixAt(5, m);
    const centre = new THREE.Vector3().setFromMatrixPosition(m);
    // Un poteau planté à 2 m du milieu, dans la longueur de la voiture.
    const pole = new THREE.Vector3(0, 0, 2).applyMatrix4(m);
    const after = sedans(drain(buildCityStreets(layout, footprints, undefined, [{ x: pole.x, z: pole.z, r: 0.2 }])));
    expect(after.count).toBe(sedans(group).count - 1);
    for (const { centre: c } of placed(after)) expect(Math.hypot(c.x - centre.x, c.z - centre.z)).toBeGreaterThan(1);
  });

  it('ne posent rien sur une chaussée, ni dans un immeuble', () => {
    for (const mesh of meshes) {
      for (const { corners, centre } of placed(mesh)) {
        for (const c of corners) expect(layout.nearestRoad(c.x, c.z).dist, `${mesh.name} en ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`).toBeGreaterThan(3.5);
        const inside = footprints.some((b) => {
          const dx = centre.x - b.x;
          const dz = centre.z - b.z;
          return Math.abs(dx * Math.cos(b.angle) + dz * Math.sin(b.angle)) < b.w / 2 && Math.abs(-dx * Math.sin(b.angle) + dz * Math.cos(b.angle)) < b.d / 2;
        });
        expect(inside, `${mesh.name} dans un immeuble en ${centre.x.toFixed(0)}, ${centre.z.toFixed(0)}`).toBe(false);
      }
    }
  });
});

describe('les rues en hiver', () => {
  const winter = WinterMask.of(layout, true);
  const stretches = cityStreetStretches(layout);
  const mouths = cityMouths(layout, stretches);
  const snowed = drain(buildCityStreets(layout, footprints, winter, [], mouths));
  const mesh = (part: string) => snowed.getObjectByName(`street-${part}`) as THREE.InstancedMesh;

  it('reçoivent bancs de neige, déneigeuses et chenillettes, rien de tout cela hors saison', () => {
    expect(mesh('snowbank').count).toBeGreaterThan(400);
    expect(mesh('plow').count).toBeGreaterThan(12);
    expect(mesh('chenillette').count).toBeGreaterThan(0);
    // Une chenillette se voit moins souvent qu'une déneigeuse.
    expect(mesh('chenillette').count).toBeLessThan(mesh('plow').count);
    for (const part of ['snowbank', 'plow', 'chenillette']) expect(group.getObjectByName(`street-${part}`), part).toBeUndefined();
  });

  it('dégagent les débouchés : aucun banc de neige en travers d’un passage piéton', () => {
    for (const { centre } of placed(mesh('snowbank'))) expect(inCrossStreet(mouths, centre.x, centre.z, 2.5), `${centre.x} ${centre.z}`).toBe(false);
  });

  it('ne garent aucune voiture dans une déneigeuse', () => {
    const plows = placed(mesh('plow'));
    const cars = ['sedan', 'hatch', 'suv'].flatMap((p) => placed(mesh(p)));
    // Trois mètres de camion et plus de deux de voiture.
    for (const { centre } of plows) for (const c of cars) expect(c.centre.distanceTo(centre)).toBeGreaterThan(5.4);
  });

  it('ne laissent pas la neige ternir les engins', () => {
    for (const part of ['plow', 'chenillette']) expect((mesh(part).material as THREE.Material).userData.snow, part).toBeUndefined();
  });
});

describe('les rues le jour de course', () => {
  it('n’ont ni voiture, ni mobilier, ni engin de neige dans la zone de la fête', () => {
    const reserved = raceClearings(layout, 9);
    const winter = WinterMask.of(layout, true);
    const raced = drain(buildCityStreets(layout, footprints, winter, [], [], [], [], reserved));
    for (const mesh of raced.children as THREE.InstancedMesh[]) {
      for (const { centre } of placed(mesh)) {
        expect(reserved.some((c) => Math.hypot(c.x - centre.x, c.z - centre.z) < 8), `${mesh.name} en ${centre.x.toFixed(0)}, ${centre.z.toFixed(0)}`).toBe(false);
      }
    }
    const bare = drain(buildCityStreets(layout, footprints, winter));
    const total = (g: THREE.Group) => (g.children as THREE.InstancedMesh[]).reduce((n, m) => n + m.count, 0);
    expect(total(raced)).toBeLessThan(total(bare));
  });

  it('se garnissent par petites tranches, en hiver comme à la belle saison, et toujours de la même façon', () => {
    // D'un seul bloc, un tronçon d'hiver figeait la page 100 à 330 ms au lancement de tous les parcours.
    const stretches = cityStreetStretches(layout);
    const mouths = cityMouths(layout, stretches);
    const placedBuildings = drain(buildCityBuildings(layout, crossClearings(layout, mouths), undefined, mouths)).userData.footprints as CityBuilding[];
    const alleys = alleySpots(layout, stretches, mouths, placedBuildings);
    const taken = Array.from({ length: 300 }, (_, i) => ({ x: placedBuildings[(i * 3) % placedBuildings.length]!.x + 7, z: placedBuildings[(i * 3) % placedBuildings.length]!.z + 3, r: 1 }));
    for (const [mode, winter] of [['plain', undefined], ['winter', WinterMask.of(layout, true)]] as const) {
      const steps = buildCityStreets(layout, placedBuildings, winter, taken, mouths, alleys, [], raceClearings(layout, 60));
      let yields = 0;
      let built: THREE.Group;
      for (;;) {
        const r = steps.next();
        if (r.done) {
          built = r.value;
          break;
        }
        yields++;
      }
      // Une tranche tous les quelques emplacements : des centaines de pauses, pas une par tronçon.
      expect(yields, mode).toBeGreaterThan(mode === 'winter' ? 1000 : 500);
      const fingerprint = (g: THREE.Group) => (g.children as THREE.InstancedMesh[]).map((m) => `${m.name}:${m.count}:${Array.from(m.instanceMatrix.array).reduce((h: number, v: number) => (h * 31 + Math.round(v * 1000)) >>> 0, 0)}`);
      expect(built.children.length, mode).toBeGreaterThan(8);
      // Le contenu ne dépend que des données : une seconde construction donne exactement la même.
      const again = drain(buildCityStreets(layout, placedBuildings, winter, taken, mouths, alleys, [], raceClearings(layout, 60)));
      expect(fingerprint(again), mode).toEqual(fingerprint(built));
    }
  });
});
