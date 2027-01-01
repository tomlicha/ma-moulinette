/**
 * « Carbone profondes » : des roues à jantes de 80 mm et peu de rayons, larges et plats (16 devant, 20 derrière), comme
 * sur les vélos de contre-la-montre. Deux nœuds (`wheel_front`, `wheel_rear`) qui prennent la place de ceux d'un vélo,
 * à ses axes ; freins à disque et cassette, comme le vélo de route (`bike.ts`). Aucune marque.
 */
import { Vector3 } from 'three';
import { BIKE_NODE, REGION } from '../../src/render/core/asset-contract.ts';
import { bakeAo } from './ao.ts';
import { FRONT_AXLE, REAR_AXLE } from './bike-geometry.ts';
import { cassette, flanges, hubShell, rotor, tube, tyreRing } from './bike.ts';
import { GlbWriter } from './gltf.ts';
import { circle, keys, MeshBuilder, oval } from './mesh.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);

/** Bord sous le pneu, et nez vers le moyeu : 80 mm entre les deux. */
const RIM_OUT = 0.314;
const RIM_IN = RIM_OUT - 0.08;

/** Jante profilée : large au freinage, renflée, puis refermée en ogive vers le moyeu, avec deux marquages clairs. */
function deepRim(b: MeshBuilder) {
  const c = (RIM_OUT + RIM_IN) / 2;
  const depth = (RIM_OUT - RIM_IN) / 2;
  const L = 2 * Math.PI * c;
  const halfW = keys([[-depth, 0.0035], [-depth * 0.65, 0.0115], [0, 0.0152], [depth * 0.65, 0.0142], [depth, 0.012]]);
  // Deux marquages face à face, en barres obliques : aucune lettre.
  const blocks: [number, number][] = [];
  for (const start of [0.06, 0.56]) for (let k = 0; k < 5; k++) blocks.push([(start + k * 0.032) * L, (start + k * 0.032 + (k === 4 ? 0.07 : 0.02)) * L]);
  const marked = (s: number, cos: number) => cos > -0.35 && cos < 0.25 && blocks.some(([a, z]) => s >= a && s <= z);
  const cuts = [-0.35, 0.25, 0.82].flatMap((cos) => [Math.acos(cos), -Math.acos(cos)]);
  b.sweep({
    path: circle(V(0, 0, 0), X, Y, c),
    ds: L / 96,
    sCuts: blocks.flat(),
    radial: 20,
    thetaCuts: cuts,
    front: Y,
    section: (_s, th) => {
      const a = depth * Math.cos(th);
      return [a, halfW(a) * Math.sign(Math.sin(th)) * Math.pow(Math.abs(Math.sin(th)), 0.75)];
    },
    region: (s, th) => {
      const cos = Math.cos(th);
      // Un filet de la couleur du cadre sous le pneu, comme la jante d'origine.
      if (cos > 0.82) return REGION.frame;
      return marked(s, cos) ? REGION.decal : REGION.carbon;
    },
  });
}

/** Rayons carbone plats de 6 mm, droits, d'un côté puis de l'autre. */
function bladeSpokes(b: MeshBuilder, rear: boolean) {
  const { flangeL, flangeR } = flanges(rear);
  const n = rear ? 20 : 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const side = i % 2 === 0 ? 1 : -1;
    const dir = V(0, Math.cos(a), Math.sin(a));
    tube(b, [dir.clone().multiplyScalar(0.026).setX(side * (side > 0 ? flangeL : flangeR)), dir.clone().multiplyScalar(RIM_IN + 0.004).setX(side * 0.002)], {
      front: X,
      region: REGION.carbon,
      section: (_t, th) => oval(th, 0.001, 0.001, 0.003, 0.003, 2.6),
      ds: 1,
      radial: 6,
      caps: 'open',
    });
  }
}

function deepWheel(rear: boolean): MeshBuilder {
  const b = new MeshBuilder();
  tyreRing(b);
  deepRim(b);
  hubShell(b, rear);
  bladeSpokes(b, rear);
  rotor(b, rear);
  if (rear) cassette(b);
  return b;
}

export async function buildDeepWheels(out: string) {
  const w = new GlbWriter();
  const scene = w.doc.createScene('wheels');
  const parts: Record<string, number> = {};
  for (const [name, rear, axle] of [[BIKE_NODE.frontWheel, false, FRONT_AXLE], [BIKE_NODE.rearWheel, true, REAR_AXLE]] as const) {
    const mesh = deepWheel(rear);
    bakeAo({ mesh }, [{ mesh }]);
    mesh.ao = mesh.ao.map((v, i) => (mesh.regions[i] === REGION.steel ? Math.max(v, 0.85) : v));
    parts[name] = mesh.triangleCount;
    scene.addChild(w.doc.createNode(name).setMesh(w.mesh(name, mesh)).setTranslation([axle.x, axle.y, axle.z]));
  }
  const glb = await w.write(out);
  return { parts, bytes: glb.byteLength };
}
