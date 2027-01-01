/**
 * Avatar de cycliste, posé sur le vélo à l'angle de pédalier de référence puis lié à son squelette.
 *
 * Chaque membre est une seule surface continue (hanche-genou-cheville, épaule-coude-poignet) aux sections
 * anatomiques : quadriceps et mollets galbés, tibia plus plat, deltoïdes, avant-bras effilés. Les vêtements sont
 * des couches à part, un peu plus larges, terminées par un ourlet : leur bord se voit, comme un vrai tissu.
 *
 * Style arcade, mesuré pour rester naturel debout : les cotes anatomiques sont un peu grossies par les facteurs
 * `CHUNK` (les jambes surtout), la tête par `HEAD_SCALE` ; la silhouette se lit ainsi de dos, à cinq mètres.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { REGION } from '../../src/render/core/asset-contract.ts';
import { BIND_CRANK, DEFAULT_BODY, footPitch, SKELETON, SEATED_STILL, solvePose, solveTorsoAngle, type Pose, type V3 } from '../../src/render/riders/rider-pose.ts';
import { bakeAo } from './ao.ts';
import { BIKE_FIT } from './bike.ts';
import { GlbWriter } from './gltf.ts';
import { angleDiff, bumps, buriedEnd, keys, loop, MeshBuilder, oval, polyline, roundEnds, smooth, type Bump, type Skin } from './mesh.ts';
import { addHand, atWristSeam, clipForearm, forearmOwnership, mixSkins, wristAcross, type HandGrip, type HandOptions } from './hand.ts';
import { addRoadShoe, ROAD_SHOE_BALL_X } from './road-shoe.ts';
import { addRunningShoe } from './running-shoe.ts';
import { buildHead, headFrame, type HeadOptions } from './head.ts';
import { FIGURE, type ArmShape, type TorsoShape } from './figure.ts';
import type { Figure } from '../../src/shared/figure.ts';
import { solveBindPose } from '../../src/render/riders/run-pose.ts';
import { Body, Ellipsoid, ovalRadius, polygonize, simplify, smax, smin, splitRegions, Tube, type Shape, type TubeSpec } from './sdf.ts';
import { fitCage, gridCage, subdivide, triangles, type V3 as CageV3 } from './cage.ts';
import { meshSdf } from './mesh-sdf.ts';

const vec = (p: V3) => new Vector3(p.x, p.y, p.z);

/** Grossissement des volumes par rapport à l'anatomie réelle. */
/** Poids des normales dans la simplification du corps (voir `body`). */
const BODY_NORMAL_WEIGHT = 0.5;
const CHUNK = { leg: 1.2, torso: 1.02, neck: 1.1, hand: 1.08, shoe: 1.0 };
const BONE_INDEX = Object.fromEntries(SKELETON.map((b, i) => [b.bone, i])) as Record<string, number>;
const bone = (name: string) => BONE_INDEX[name]!;

/** Poids le long d'une chaîne : un os par tronçon, mélange lissé de `±w` mètres autour de chaque articulation. */
function chainSkin(bones: number[], joints: { s: number; w: number }[]): (s: number) => Skin {
  return (s) => {
    for (let k = 0; k < joints.length; k++) {
      const j = joints[k]!;
      if (s < j.s - j.w) return { joints: [bones[k]!], weights: [1] };
      if (s <= j.s + j.w) {
        const t = smooth(j.s - j.w, j.s + j.w, s);
        return { joints: [bones[k]!, bones[k + 1]!], weights: [1 - t, t] };
      }
    }
    return { joints: [bones[bones.length - 1]!], weights: [1] };
  };
}

/** Quatre demi-axes (avant, arrière, extérieur, intérieur) le long d'une chaîne. */
interface Profile {
  front: (s: number) => number;
  back: (s: number) => number;
  outer: (s: number) => number;
  inner: (s: number) => number;
  bumps: Bump[];
  n?: number;
}

/** Rayon polaire d'un profil, bosses comprises. */
function profileRadius(p: Profile): (s: number, th: number) => number {
  return (s, th) => ovalRadius(th, p.front(s), p.back(s), p.outer(s), p.inner(s), p.n ?? 2.15) + bumps(p.bumps, s, th);
}

/** Léger bourrelet le long d'un ourlet : le bord du tissu se lit sans couche séparée. */
const ridge = (s: number, at: number, h = 0.0018, w = 0.0035) => h * Math.exp(-(((s - at) / w) ** 2));
/** Plateau surélevé (bande de maintien), aux bords adoucis. */
const plateau = (s: number, a: number, b: number, h: number) => h * smooth(a - 0.002, a + 0.002, s) * (1 - smooth(b - 0.002, b + 0.002, s));

/** Jusqu'où, de part et d'autre du genou, la jambe se règle sur le repère du genou (m). */
const KNEE_REACH = 0.12;
/** Demi-largeur du passage des poids de la cuisse au tibia : derrière (le creux) et devant (la rotule), en m. */
const KNEE_BLEND = { back: 0.045, front: 0.055 };
/** Congé au creux du genou (m) : assez large pour que la peau n'y forme pas d'arête qui se froisse en pédalant. */
const KNEE_FILLET = 0.05;

/** Repère du genou : `along` le long de la jambe, de part et d'autre du plan bissecteur ; `front` de 0 (creux) à 1 (rotule). */
function kneeFrame(knee: Vector3, thighDir: Vector3, shinDir: Vector3) {
  const a = thighDir.clone().add(shinDir).normalize();
  const f = thighDir.clone().sub(shinDir).normalize();
  const at = (x: number, y: number, z: number) => {
    const dx = x - knee.x;
    const dy = y - knee.y;
    const dz = z - knee.z;
    const along = dx * a.x + dy * a.y + dz * a.z;
    const radial = Math.hypot(dx - along * a.x, dy - along * a.y, dz - along * a.z);
    const facing = radial > 1e-6 ? (dx * f.x + dy * f.y + dz * f.z) / radial : 0;
    return { along, facing, front: (facing + 1) / 2, dist: Math.hypot(dx, dy, dz) };
  };
  // Derrière seulement : devant, les deux segments sont à égale distance et le congé gonflerait la rotule.
  const fillet = (x: number, y: number, z: number) => {
    const { facing, dist } = at(x, y, z);
    return KNEE_FILLET * smooth(0, 0.6, -facing) * (1 - smooth(KNEE_REACH, KNEE_REACH + 0.04, dist));
  };
  return { at, fillet };
}

/** Jambe, du bassin à la cheville ; `bulk` l'épaissit (`TorsoShape.bulk`), sauf à la cheville, où la chaussure s'y raccorde. */
export function legTube(pose: Pose, s: 'l' | 'r', mirror: 1 | -1, bulk = 1): TubeSpec {
  const J = pose.joints;
  const hip = vec(J[`hip_${s}`]);
  const knee = vec(J[`knee_${s}`]);
  const ankle = vec(J[`ankle_${s}`]);
  const thighDir = knee.clone().sub(hip).normalize();
  const shinDir = ankle.clone().sub(knee).normalize();
  // La jambe part de l'intérieur du bassin, sous les fessiers (`pelvisMass`) : elle y naît ronde et plus fine, puis
  // s'épaissit doucement. Un rayon qui grandit vite à son bout y creusait un entonnoir qui marquait la fesse.
  const start = hip.clone().addScaledVector(thighDir, -0.02);
  const end = ankle.clone().addScaledVector(shinDir, 0.03);
  const sh = start.distanceTo(hip); // hanche
  const sk = sh + DEFAULT_BODY.thigh; // genou
  const sa = sk + DEFAULT_BODY.shin; // cheville
  const u = (list: [number, number][]) => keys(list.map(([x, v]) => [x + sh, v] as [number, number]));
  const prof: Profile = {
    front: u([[-0.02, 0.05], [0.07, 0.072], [0.15, 0.072], [0.3, 0.06], [0.4, 0.05], [0.445, 0.05], [0.49, 0.041], [0.64, 0.038], [0.79, 0.029], [0.9, 0.03]]),
    back: u([[-0.02, 0.05], [0.1, 0.069], [0.3, 0.057], [0.42, 0.045], [0.47, 0.046], [0.54, 0.058], [0.6, 0.06], [0.7, 0.044], [0.8, 0.03], [0.9, 0.03]]),
    outer: u([[-0.02, 0.064], [0.06, 0.064], [0.16, 0.06], [0.32, 0.056], [0.44, 0.047], [0.54, 0.049], [0.64, 0.044], [0.79, 0.031], [0.86, 0.033], [0.9, 0.031]]),
    inner: u([[-0.02, 0.05], [0.08, 0.062], [0.2, 0.058], [0.36, 0.05], [0.44, 0.046], [0.56, 0.051], [0.66, 0.042], [0.79, 0.03], [0.86, 0.032], [0.9, 0.03]]),
    bumps: [
      { s: sh + 0.34, theta: -0.75, h: 0.011, ws: 0.05, wt: 0.5 }, // vaste interne
      { s: sh + 0.2, theta: 1.0, h: 0.008, ws: 0.1, wt: 0.6 }, // vaste externe
      { s: sh + 0.18, theta: 0, h: 0.006, ws: 0.1, wt: 0.5 }, // droit fémoral
      { s: sh + 0.18, theta: Math.PI, h: 0.005, ws: 0.1, wt: 0.6 }, // ischio-jambiers
      { s: sk + 0.005, theta: 0, h: 0.005, ws: 0.025, wt: 0.42 }, // rotule
      { s: sk - 0.02, theta: 0.9, h: -0.002, ws: 0.025, wt: 0.3 }, // creux latéral du genou
      // Derrière le genou : le creux, bordé par les tendons des ischio-jambiers de chaque côté.
      { s: sk, theta: Math.PI, h: -0.007, ws: 0.05, wt: 0.3 },
      { s: sk - 0.035, theta: Math.PI - 0.68, h: 0.009, ws: 0.06, wt: 0.2 },
      { s: sk - 0.035, theta: 0.68 - Math.PI, h: 0.009, ws: 0.06, wt: 0.2 },
      { s: sk + 0.13, theta: -2.45, h: 0.011, ws: 0.06, wt: 0.5 }, // jumeau interne
      { s: sk + 0.11, theta: 2.4, h: 0.007, ws: 0.055, wt: 0.45 }, // jumeau externe
      { s: sk + 0.12, theta: 0.35, h: 0.003, ws: 0.12, wt: 0.2 }, // crête du tibia
      { s: sa - 0.015, theta: Math.PI / 2, h: 0.006, ws: 0.014, wt: 0.4 }, // malléole externe
      { s: sa - 0.008, theta: -Math.PI / 2, h: 0.006, ws: 0.014, wt: 0.4 }, // malléole interne
    ],
  };
  const shortsEnd = sh + 0.3;
  const band = shortsEnd - 0.032;
  const sockTop = sa - 0.15;
  const r = profileRadius(prof);
  const chain = chainSkin(
    [bone('pelvis'), bone(`thigh_${s}`), bone(`shin_${s}`), bone(`foot_${s}`)],
    [{ s: sh + 0.02, w: 0.07 }, { s: sk, w: 0.05 }, { s: sa, w: 0.025 }],
  );
  const joint = kneeFrame(knee, thighDir, shinDir);
  return {
    fillet: joint.fillet,
    // Pas de point à la hanche, alignée avec le départ et le genou : la distance y prenait aussi une sphère de rayon
    // inégal selon l'angle, pincée en étoile sur la fesse.
    points: [start, knee, ankle, end],
    blend: 0.06,
    front: vec(pose.bases[`thigh_${s}`].z).negate(), // l'avant de la cuisse regarde vers le haut et l'avant
    mirror,
    // Exactement ronde à sa naissance : la section un peu carrée (2,15) y dessinait une étoile à quatre branches.
    radius: (ss, th) =>
      lerp(0.059, r(ss, th), smooth(0, sh + 0.04, ss)) * lerp(1.03, CHUNK.leg, smooth(sh, sh + 0.14, ss)) *
      // La corpulence épargne la face interne (les cuisses se colleraient debout), la cheville, et la naissance de la
      // jambe sous les fessiers (grossie, elle y perçait deux piqûres).
      (1 + (bulk - 1) * (1 - Math.max(0, -Math.sin(th))) * smooth(sh, sh + 0.14, ss) * (1 - smooth(sa - 0.14, sa - 0.03, ss))) +
      plateau(ss, band, shortsEnd, 0.0012) + ridge(ss, shortsEnd - 0.002) + ridge(ss, sockTop + 0.002, 0.0015),
    region: (ss, th) => {
      // Bande latérale de la couleur du maillot sur le cuissard, côté extérieur.
      if (ss > sh + 0.1 && ss < band && Math.abs(angleDiff(th, Math.PI / 2)) < 0.34) return REGION.jersey;
      if (ss < band) return REGION.shorts;
      if (ss < shortsEnd) return REGION.shortsBand;
      if (ss < sockTop) return REGION.skin;
      if (ss > sockTop + 0.018 && ss < sockTop + 0.026) return REGION.jerseyAccent;
      return REGION.sock;
    },
    // Près du genou, l'abscisse sur l'axe saute d'un segment à l'autre derrière le pli : on la mesure le long du genou.
    skin: (ss, p) => {
      if (!p || Math.abs(ss - sk) > KNEE_REACH) return chain(ss);
      const { along, front } = joint.at(p.x, p.y, p.z);
      const w = lerp(KNEE_BLEND.back, KNEE_BLEND.front, front);
      const t = smooth(-w, w, along);
      return { joints: [bone(`thigh_${s}`), bone(`shin_${s}`)], weights: [1 - t, t] };
    },
  };
}

/** Ourlet du maillot, le long de l'axe du buste (depuis le bas du bassin). */
const TORSO_HEM = 0.21;

export function torsoTube(pose: Pose, shape: TorsoShape = FIGURE.m.torso): TubeSpec {
  const J = pose.joints;
  const root = vec(J.root);
  const lumbar = vec(J.lumbar);
  const thorax = vec(J.thorax);
  const neck = vec(J.neckBase);
  const pelvisDir = lumbar.clone().sub(root).normalize();
  const chestDir = neck.clone().sub(thorax).normalize();
  const bottom = root.clone().addScaledVector(pelvisDir, -0.12);
  const top = neck.clone().addScaledVector(chestDir, 0.02);
  const sR = 0.12;
  const sL = sR + DEFAULT_BODY.pelvis;
  const sT = sL + DEFAULT_BODY.spine;
  const sN = sT + DEFAULT_BODY.chest;
  const end = sN + 0.02;
  const width = keys([...shape.width, [end, shape.widthEnd]]);
  const prof: Profile = {
    front: keys([...shape.front, [end, shape.frontEnd]]),
    back: keys([...shape.back, [end, shape.backEnd]]),
    outer: width,
    inner: width,
    n: 2.5,
    bumps: [...shape.chest],
  };
  // Poches dorsales : trois bosses sous l'ourlet du maillot.
  const pocketTop = sR + 0.2;
  for (const th of [Math.PI - 0.75, Math.PI, Math.PI + 0.75]) prof.bumps.push({ s: pocketTop - 0.045, theta: th, h: 0.007, ws: 0.03, wt: 0.22 });
  const r = profileRadius(prof);
  // Les épaules et les fessiers, fondus dans le buste, le dépassent de chaque côté de la colonne : sans cet apport
  // au milieu du dos, ils y laissent une gouttière, très visible de dos sur la bande claire du maillot.
  const spineFill = (s: number, th: number) => 0.013 * Math.exp(-((angleDiff(th, Math.PI) / 0.6) ** 2)) * smooth(0.05, 0.16, s) * (1 - smooth(0.57, 0.65, s));
  const hem = TORSO_HEM;
  const yoke = sN - 0.07;
  const hoop = sT - 0.062;
  const skin = chainSkin([bone('pelvis'), bone('spine'), bone('chest'), bone('neck')], [{ s: sL, w: 0.06 }, { s: sT, w: 0.07 }, { s: sN, w: 0.02 }]);
  return {
    points: [bottom, root, lumbar, thorax, neck, top],
    blend: 0.06,
    front: vec(pose.bases.pelvis.z), // ventre
    // Le bas du buste s'arrondit sous les hanches : les fesses viennent du bassin (`pelvisMass`).
    radius: (s, th) => (r(s, th) * CHUNK.torso + spineFill(s, th) + ridge(s, hem + 0.003, 0.0012)) * buriedEnd(s, 0.025, 0.095) * roundEnds(s, 0, end, 0, 0.025),
    region: (s, th) => {
      if (s < hem) return REGION.shorts;
      // Bande claire bordée de deux filets sombres, sous les aisselles : elle fait le tour du buste et barre le dos,
      // là où la caméra de poursuite regarde.
      if (s > hoop && s < hoop + 0.058) return s < hoop + 0.009 || s > hoop + 0.049 ? REGION.jerseyAlt : REGION.jerseyAccent;
      if (s > yoke) return REGION.jersey;
      if (Math.abs(th) < 0.025 && s > sN - 0.12) return REGION.jerseyAccent; // fermeture éclair
      if (s > pocketTop && s < pocketTop + 0.006 && Math.abs(angleDiff(th, Math.PI)) < 1.15) return REGION.jerseyAccent;
      return REGION.jersey;
    },
    skin,
  };
}

/** Demi-largeur et demi-épaisseur du poignet, en m : un poignet est plat, dans le même plan que la main. */
const WRIST = { across: 0.0285, thick: 0.0205 };

/** Bras, de l'intérieur du buste au poignet ; `arm` l'épaissit (par personnage, `TorsoShape.arm`), `grip` tourne son poignet avec la main. */
export function armTube(pose: Pose, s: 'l' | 'r', mirror: 1 | -1, bare = false, arm: ArmShape = FIGURE.m.torso.arm, grip: HandGrip = 'relaxed'): TubeSpec {
  const J = pose.joints;
  const sh = vec(J[`shoulder_${s}`]);
  const el = vec(J[`elbow_${s}`]);
  const wr = vec(J[`wrist_${s}`]);
  // La chair de l'épaule, rentrée pour les épaules étroites ; l'articulation du squelette ne bouge pas.
  const shoulder = sh.clone().add(new Vector3(-mirror * arm.inset, -arm.inset / 2, 0));
  const uaDir = el.clone().sub(sh).normalize();
  const faDir = wr.clone().sub(el).normalize();
  // Le bras part de l'intérieur du buste : la fusion dessine l'épaule et l'aisselle.
  const start = shoulder.clone().addScaledVector(uaDir, -0.03).add(new Vector3(-mirror * 0.05, -0.015, 0));
  const s0 = start.distanceTo(shoulder);
  // Longueurs réelles du tube : rentrer l'épaule allonge un peu le haut du bras.
  const se = s0 + shoulder.distanceTo(el);
  const sw = se + el.distanceTo(wr);
  const end = sw + 0.008; // la main prend le relais juste après le poignet
  const u = (list: [number, number][]) => keys(list.map(([x, v]) => [x + s0, v] as [number, number]));
  const prof: Profile = {
    front: u([[-0.06, 0.02], [0, 0.023], [0.06, 0.04], [0.08, 0.048], [0.15, 0.044], [0.27, 0.036], [0.31, 0.034], [0.37, 0.037], [0.5, 0.03], [0.57, 0.026], [0.6, 0.026]]),
    back: u([[-0.06, 0.042], [0, 0.05], [0.1, 0.047], [0.2, 0.044], [0.29, 0.039], [0.32, 0.035], [0.38, 0.034], [0.5, 0.026], [0.57, 0.024], [0.6, 0.024]]),
    outer: u([[-0.06, 0.036], [0.02, 0.044], [0.1, 0.046], [0.2, 0.04], [0.3, 0.034], [0.38, 0.033], [0.5, 0.024], [0.57, 0.018], [0.6, 0.018]]),
    inner: u([[-0.06, 0.04], [0.02, 0.044], [0.1, 0.041], [0.2, 0.037], [0.3, 0.033], [0.38, 0.031], [0.5, 0.022], [0.57, 0.017], [0.6, 0.017]]),
    bumps: [
      { s: s0 + 0.05, theta: 1.0, h: 0.004, ws: 0.05, wt: 0.75 }, // deltoïde
      { s: s0 + 0.15, theta: 0, h: 0.008, ws: 0.05, wt: 0.5 }, // biceps
      { s: s0 + 0.12, theta: Math.PI, h: 0.008, ws: 0.06, wt: 0.6 }, // triceps
      { s: se + 0.005, theta: Math.PI, h: 0.002, ws: 0.02, wt: 0.4 }, // coude
      { s: se + 0.07, theta: 0.6, h: 0.005, ws: 0.05, wt: 0.55 }, // avant-bras
    ],
  };
  const r = profileRadius(prof);
  const sleeveEnd = s0 + 0.228; // le manchon descend jusqu'au-dessus du coude, comme au peloton
  const cuff = sw - 0.018;
  // Le grand axe du poignet, dans les angles du tube : son dessus, transporté comme le fait `Tube` le long des segments.
  const front = new Vector3(0, 1, 0);
  const dirs = [shoulder.clone().sub(start).normalize(), uaDir, faDir];
  const top = front.clone().addScaledVector(dirs[0]!, -front.dot(dirs[0]!)).normalize();
  for (let i = 1; i < dirs.length; i++) top.applyQuaternion(new Quaternion().setFromUnitVectors(dirs[i - 1]!, dirs[i]!));
  const across = wristAcross(pose, s, mirror, grip);
  const acrossTheta = Math.atan2(mirror * across.dot(top.clone().cross(faDir)), across.dot(top));
  const wristRadius = (th: number) => arm.wrist / Math.hypot(Math.cos(th - acrossTheta) / WRIST.across, Math.sin(th - acrossTheta) / WRIST.thick);
  const skin = chainSkin([bone('chest'), bone(`upperarm_${s}`), bone(`forearm_${s}`), bone(`hand_${s}`)], [{ s: s0 + 0.01, w: 0.05 }, { s: se, w: 0.045 }, { s: sw, w: 0.02 }]);
  return {
    points: [start, shoulder, el, wr, wr.clone().addScaledVector(faDir, 0.008)],
    blend: 0.035,
    front, // dessus du bras
    mirror,
    radius: (ss, th) =>
      (lerp(r(ss, th) * lerp(1, lerp(arm.upper, arm.forearm, smooth(se - 0.04, se + 0.05, ss)), smooth(s0 + 0.03, s0 + 0.15, ss)), wristRadius(th), smooth(sw - 0.12, sw - 0.02, ss)) + plateau(ss, sleeveEnd - 0.028, sleeveEnd, 0.001) + ridge(ss, sleeveEnd - 0.002)) *
      buriedEnd(ss, 0, 0.03, 0.35) *
      roundEnds(ss, 0, end, 0, 0.012),
    region: (ss) => {
      if (ss < sleeveEnd - 0.028) return REGION.jersey;
      if (ss < sleeveEnd) return REGION.jerseyAlt;
      if (ss < cuff) return REGION.skin;
      return bare ? REGION.skin : REGION.glove; // le coureur à pied n'a pas de gants : sa peau va jusqu'à la main
    },
    skin,
  };
}

/** Reliefs du cou, en abscisse depuis la base du cou `sn`. */
const NECK_RELIEF = (sn: number, adamsApple: boolean): Bump[] => {
  const list: Bump[] = adamsApple ? [{ s: sn + 0.045, theta: 0, h: 0.0035, ws: 0.012, wt: 0.16 }] : []; // pomme d'Adam
  for (const side of [1, -1])
    for (const [ds, th] of [[0.0, 0.42], [0.025, 0.75], [0.05, 1.1]] as const)
      list.push({ s: sn + ds, theta: side * th, h: 0.0032, ws: 0.022, wt: 0.24 }); // sterno-cléido-mastoïdiens
  return list;
};

/**
 * Col montant du maillot : hauteur au-dessus de la base du cou, le long du cou, selon le tour (0 : devant). Bas sous la
 * gorge, haut à la nuque, comme un col de maillot de cycliste.
 */
export const collarHeight = (th: number) => {
  const back = (1 - Math.cos(th)) / 2;
  return lerp(-0.012, 0.03, smooth(0.02, 0.95, back));
};

/**
 * Cou. Le corps n'en garde que le bas, sous le col du maillot (`collar`) ; la tête en reprend la totalité, sans
 * col, fondue dans la mâchoire : le seul raccord entre les deux maillages passe à l'intérieur du col.
 */
export function neckTube(pose: Pose, collar: boolean, shape: TorsoShape = FIGURE.m.torso): TubeSpec {
  const F = headFrame(pose);
  const neckBase = vec(pose.joints.neckBase);
  const headBase = vec(pose.joints.headBase);
  // Sous sa base, le cou prolonge son propre axe : un départ dans l'axe du buste le coudait à hauteur de l'encolure.
  const neckStart = neckBase.clone().addScaledVector(headBase.clone().sub(neckBase).normalize(), -0.07);
  const elevation = Math.asin(headBase.clone().sub(neckBase).normalize().y);
  const back = shape.neckBack * smooth(Math.PI / 3, (Math.PI * 17) / 36, elevation);
  for (const p of [neckStart, neckBase]) p.z -= back;
  const sn = neckStart.distanceTo(neckBase);
  const skin = chainSkin([bone('chest'), bone('neck'), bone('head')], [{ s: sn, w: 0.03 }, { s: sn + DEFAULT_BODY.neck, w: 0.03 }]);
  return {
    points: [neckStart, neckBase, headBase, headBase.clone().addScaledVector(F.axis, 0.03)],
    blend: 0.03,
    front: vec(pose.bases.neck.z),
    radius: (s, th) => {
      const t = (s - sn) / DEFAULT_BODY.neck;
      // Cou de sportif sec : 11 cm de large, plus profond vers la nuque ; pomme d'Adam devant, et les deux
      // sterno-cléido-mastoïdiens qui montent en biais du creux du sternum vers l'arrière des oreilles.
      // À sa base, il s'évase vers les épaules et la nuque : c'est le départ des trapèzes, pas un tuyau.
      const root = 1 - smooth(-0.1, 0.45, t);
      const side = lerp(0.052, 0.05, t) + 0.002 * root;
      const bare = CHUNK.neck * shape.neck * ovalRadius(th, lerp(0.05, 0.045, t), lerp(0.059, 0.055, t) + 0.002 * root, side, side);
      // Les reliefs de la peau ne vont pas sous le col : ils froisseraient le tissu.
      if (!collar) return bare + (shape.neckRelief ?? 1) * bumps(NECK_RELIEF(sn, shape.adamsApple), s, th);
      // Le tissu du col : 4 mm d'épaisseur, sans ressaut (son bord est la coupe de `bodyImplicit` et le bourrelet de
      // `collarRim`) ; un ressaut du rayon marquait le maillot de facettes en dents de scie sous le col.
      return bare + 0.0035;
    },
    region: () => (collar ? REGION.jersey : REGION.skin),
    skin,
  };
}

/** Assombrit (part `k`) les sommets ajoutés depuis `from` : une couture se voit sur un maillot uni, de la couleur choisie. */
function shade(b: MeshBuilder, from: number, k: number) {
  while (b.paint.length < from * 3) b.paint.push(0);
  for (let i = from * 3; i < b.positions.length; i++) b.paint[i] = -k;
}

/**
 * Col du maillot : un bourrelet posé sur la ligne où le maillot rencontre le cou. Le corps et le cou de la tête
 * sont deux maillages qui se croisent ; sans lui, leur intersection dessinerait une ligne en dents de scie.
 */
function collarRim(b: MeshBuilder, body: Body, head: Body, neck: Tube) {
  const pts = neck.spec.points;
  const sn = pts[0]!.distanceTo(pts[1]!);
  const pos = new Vector3();
  const tan = new Vector3();
  const surface = (s: number, th: number) => {
    neck.path.at(s, pos, tan);
    const front = neck.spec.front.clone().addScaledVector(tan, -neck.spec.front.dot(tan)).normalize();
    const side = new Vector3().crossVectors(front, tan);
    const dir = front.multiplyScalar(Math.cos(th)).addScaledVector(side, Math.sin(th));
    // Surface réelle du cou de la tête (élargi par la fusion avec la mâchoire), depuis l'axe.
    let r = neck.spec.radius(s, th) * 0.8;
    const p = pos.clone().addScaledVector(dir, r);
    for (let k = 0; k < 40 && head.sdf(p.x, p.y, p.z) < 0; k++) {
      r += 0.001;
      p.copy(pos).addScaledVector(dir, r);
    }
    return { p, dir };
  };
  const edge: number[] = [];
  const N = 72;
  for (let i = 0; i < N; i++) {
    const th = (2 * Math.PI * i) / N;
    // Du haut du cou vers le bas, jusqu'à entrer dans le maillot, puis dichotomie.
    let hi = sn + 0.09;
    let lo = hi;
    while (lo > sn - 0.04) {
      lo -= 0.002;
      const { p } = surface(lo, th);
      if (body.sdf(p.x, p.y, p.z) < 0) break;
      hi = lo;
    }
    for (let it = 0; it < 14; it++) {
      const m = (lo + hi) / 2;
      const { p } = surface(m, th);
      if (body.sdf(p.x, p.y, p.z) < 0) lo = m;
      else hi = m;
    }
    edge.push(hi);
  }
  // Lissé sur le tour : suivi au plus près, le bord ondulait, avec une encoche sous la gorge.
  const ring = edge.map((s, i) => {
    let sum = 0;
    for (let k = -5; k <= 5; k++) sum += edge[(i + k + N) % N]!;
    const { p, dir } = surface(Math.max(s, sum / 11), (2 * Math.PI * i) / N);
    return p.addScaledVector(dir, 0.0008);
  });
  const path = loop(ring, 0.004);
  neck.path.at(sn, pos, tan);
  const from = b.positions.length / 3;
  b.sweep({
    path,
    ds: path.length / 64,
    radial: 8,
    front: ring[0]!.clone().sub(pos).normalize(),
    // À plat contre le cou : un bord de tissu, pas un bourrelet.
    section: (_s, th) => oval(th, 0.0007, 0.0007, 0.0028, 0.0028),
    region: REGION.jerseyAlt,
    skin: (_s, p) => neck.skinAt(p),
  });
  shade(b, from, 0.12);
}

/**
 * La fermeture éclair et sa tirette, comme sur un maillot du peloton : sombre sur tous les maillots, elle se lit aussi sur
 * un maillot uni.
 */
function collarTrim(b: MeshBuilder, pose: Pose, body: Body, torso: Tube, collar: Tube) {
  const front = vec(pose.bases.chest.z);
  const pts = collar.spec.points;
  const sn = pts[0]!.distanceTo(pts[1]!);
  const skin = (_s: number, q: Vector3) => body.skin(q, 0.045);

  // La fermeture : du haut du col jusqu'au bas du buste, posée sur la surface (du dedans vers l'avant).
  const s0 = sn + collarHeight(0);
  const top = collar.at(s0, 0, collar.spec.radius(s0, 0));
  // Puis le long du devant du buste, qui se plie : une droite quittait le maillot dès que le coureur est assis.
  const zip: Vector3[] = [top.addScaledVector(front, 0.0005)];
  const sN = 0.12 + DEFAULT_BODY.pelvis + DEFAULT_BODY.spine + DEFAULT_BODY.chest;
  const q = new Vector3();
  for (let s = sN - 0.05; s >= TORSO_HEM + 0.01; s -= 0.01) {
    let r = 0.02;
    while (r < 0.2 && body.sdf(torso.at(s, 0, r, q).x, q.y, q.z) < 0) r += 0.0005;
    zip.push(torso.at(s, 0, r + 0.0004).clone());
  }
  const line = polyline(zip);
  b.sweep({ path: line, ds: 0.008, radial: 6, front, section: (_s, th) => oval(th, 0.001, 0.001, 0.0013, 0.0013), region: REGION.rubber, skin });
  const tab = polyline([zip[0]!, zip[0]!.clone().lerp(zip[1]!, 0.35)].map((v) => v.clone().addScaledVector(front, 0.0022)));
  b.sweep({ path: tab, ds: 0.004, radial: 6, front, section: (_s, th) => oval(th, 0.0012, 0.0012, 0.0032, 0.0032), region: REGION.steel, skin });
}

type V3Tuple = [number, number, number];

/**
 * Les fessiers, dans le repère du bassin (côté, le long du bassin, vers le ventre), en m : demi-écart, puis centre et
 * demi-axes d'un côté. Assis, la hanche pliée les étire et les aplatit : plus petits, ils dépassent moins.
 */
const GLUTE = {
  x: 0.046,
  seated: { y: -0.038, z: 0.006, radii: [0.062, 0.072, 0.045] as V3Tuple },
  standing: { y: -0.045, z: -0.042, radii: [0.062, 0.082, 0.055] as V3Tuple },
};
/** Part de la cuisse dans les poids du bas des fessiers : il suit un peu la jambe qui pédale ou court. */
const GLUTE_THIGH = 0.25;

/**
 * Assis, le bas du tronc s'écrase sur la selle : il s'arrête à cette profondeur sous son dessus, en m, et l'arrière de la
 * selle dépasse dessous. Les cuisses passent de part et d'autre : leur ôter aussi l'empreinte les creusait.
 */
const SADDLE_SINK = 0.01;

/** L'empreinte de la selle, à ôter du tronc assis : un dos arrondi à peine plus large qu'elle, et rien ailleurs. */
function saddlePrint(pose: Pose): Ellipsoid {
  const radii: V3Tuple = [0.06, 0.045, 0.11];
  return new Ellipsoid({
    center: new Vector3(0, BIKE_FIT.saddle.y - SADDLE_SINK - radii[1], pose.joints.root.z + 0.025),
    axes: [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)],
    radii,
    region: () => REGION.shorts,
    skin: { joints: [bone('pelvis')], weights: [1] },
  });
}

/**
 * Bassin et fessiers : une base (sacrum, entrejambe) et un volume plat de chaque côté, largement fondus. Les cuisses en
 * sortent par l'avant ; le buste s'y pose par le haut. Le galbe reste **discret, sans séparation** : le personnage est
 * sportif et neutre. Ni plaque ni ballon pour autant : la courbe va des reins au pli de la cuisse (`pelvis.test.ts`).
 */
function pelvisMass(pose: Pose, seated: boolean, bulk = 1): Shape {
  const B = pose.bases.pelvis;
  const x = vec(B.x);
  const y = vec(B.y);
  const z = vec(B.z); // vers le ventre
  const root = vec(pose.joints.root);
  const at = (lx: number, ly: number, lz: number) => root.clone().addScaledVector(x, lx).addScaledVector(y, ly).addScaledVector(z, lz);
  const skin = { joints: [bone('pelvis')], weights: [1] };
  // La corpulence élargit et épaissit un peu, deux fois moins que les jambes (de dos, les fesses grossissent vite à
  // l'œil), sans toucher à la hauteur : l'appui sur la selle ne bouge pas.
  const wide = 1 + (bulk - 1) / 2;
  const deep = 1 + (bulk - 1) / 4;
  const mass = (center: Vector3, [rx, ry, rz]: V3Tuple) => new Ellipsoid({ center, axes: [x, y, z], radii: [rx * wide, ry, rz * deep], region: () => REGION.shorts, skin });
  // Allongée vers le bas : elle descend entre les deux cuisses jusqu'à la selle, sans laisser d'entaille à leur départ.
  const core = mass(at(0, -0.022, seated ? 0.014 : 0.006), [0.098, 0.102, seated ? 0.07 : 0.075]);
  const g = seated ? GLUTE.seated : GLUTE.standing;
  const [left, right] = [1, -1].map((side) => mass(at(side * GLUTE.x, g.y, g.z), g.radii)) as [Ellipsoid, Ellipsoid];
  // Assis, le bas du dos s'arrondit jusqu'aux fessiers : sans cette masse, un creux les détachait en boule.
  const sacrum = seated ? mass(at(0, 0.022, -0.012), [0.078, 0.082, 0.046]) : undefined;
  return {
    sdf: (px, py, pz) => {
      const d = smin(core.sdf(px, py, pz), smin(left.sdf(px, py, pz), right.sdf(px, py, pz), 0.035), 0.035);
      return sacrum ? smin(d, sacrum.sdf(px, py, pz), 0.03) : d;
    },
    regionAt: () => REGION.shorts,
    skinAt: (p) => {
      const d = p.clone().sub(root);
      const lx = d.dot(x);
      const t = GLUTE_THIGH * smooth(-0.02, -0.1, d.dot(y)) * smooth(0.005, 0.045, Math.abs(lx));
      if (t <= 0) return skin;
      // Le côté +x du bassin porte la hanche gauche ou droite selon la pose : on le lit sur l'articulation.
      const onLeftHip = Math.sign(vec(pose.joints.hip_l).sub(root).dot(x)) === Math.sign(lx);
      return { joints: [bone('pelvis'), bone(onLeftHip ? 'thigh_l' : 'thigh_r')], weights: [1 - t, t] };
    },
  };
}

/** Deltoïde : enveloppe le haut du bras ; le bras part sous cette masse au lieu de sortir du buste comme un tube. */
function deltoid(pose: Pose, s: 'l' | 'r', mirror: 1 | -1, shape: TorsoShape): Shape {
  const sh = vec(pose.joints[`shoulder_${s}`]);
  const el = vec(pose.joints[`elbow_${s}`]);
  const ua = el.clone().sub(sh).normalize();
  const out = new Vector3(mirror, 0, 0).addScaledVector(ua, -mirror * ua.x).normalize();
  return new Ellipsoid({
    center: sh.clone().addScaledVector(ua, 0.05).setX(sh.x + ua.x * 0.05 - mirror * shape.arm.inset).add(new Vector3(0, -shape.arm.inset / 2, 0)),
    axes: [out, ua, out.clone().cross(ua).normalize()],
    radii: shape.deltoid,
    region: () => REGION.jersey,
    skin: { joints: [bone(`upperarm_${s}`), bone('chest')], weights: [0.65, 0.35] },
  });
}

/** Arrière de l'épaule : la masse qui mène le dos au bras sans sillon (`TorsoShape.rearShoulder`). */
function rearShoulder(pose: Pose, s: 'l' | 'r', mirror: 1 | -1, shape: TorsoShape): Shape {
  const C = pose.bases.chest;
  const [x, up, front] = [vec(C.x), vec(C.y), vec(C.z)];
  const neck = vec(pose.joints.neckBase);
  const { side, back, radii } = shape.rearShoulder;
  const height = vec(pose.joints[`shoulder_${s}`]).sub(neck).dot(up) - 0.048;
  return new Ellipsoid({
    center: neck.addScaledVector(up, height).addScaledVector(x, mirror * side).addScaledVector(front, -back),
    axes: [x, up, front],
    radii,
    region: () => REGION.jersey,
    skin: { joints: [bone('chest'), bone(`upperarm_${s}`)], weights: [0.7, 0.3] },
  });
}

/**
 * Trapèze : une seule masse d'une épaule à l'autre, posée sur le haut du buste autour de la base du cou. D'un seul
 * tenant, elle ne creuse pas de gouttière le long de la colonne.
 */
function trapezius(pose: Pose, shape: TorsoShape): Shape {
  const C = pose.bases.chest;
  const x = vec(C.x);
  const up = vec(C.y);
  const front = vec(C.z);
  return new Ellipsoid({
    center: vec(pose.joints.neckBase).addScaledVector(up, -0.05).addScaledVector(front, -0.014),
    axes: [x, up, front],
    radii: [DEFAULT_BODY.shoulderHalfWidth * shape.trapezius[0], shape.trapezius[1], shape.trapezius[2]],
    region: () => REGION.jersey,
    skin: { joints: [bone('chest')], weights: [1] },
  });
}

/**
 * Buste modelé sur une cage lissée (`shape.cage`, dans le repère du tronc) : la surface subdivisée à plat est posée
 * sommet par sommet le long de l'axe du buste (`torso`), puis lue en distance signée. Zones du maillot et poids du
 * squelette viennent du tube, aux mêmes abscisses qu'avant.
 */
export function cageTorso(torso: Tube, cage: CageV3[][]): Shape {
  const local = triangles(subdivide(fitCage(gridCage(cage), 3, 2), 3));
  const P = local.positions;
  const W = new Float32Array(P.length);
  const v = new Vector3();
  const lo: CageV3 = [Infinity, Infinity, Infinity];
  const hi: CageV3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) {
    torso.at(P[i + 1]!, P[i]!, P[i + 2]!, v);
    W.set([v.x, v.y, v.z], i);
    for (const [a, x] of [v.x, v.y, v.z].entries()) {
      lo[a] = Math.min(lo[a]!, x - 0.03);
      hi[a] = Math.max(hi[a]!, x + 0.03);
    }
  }
  const d = meshSdf({ positions: W, indices: local.indices }, lo, hi, 0.002, { band: 0.006, smooth: true, parity: true });
  return { sdf: d, regionAt: (p) => torso.regionAt(p), skinAt: (p) => torso.skinAt(p) };
}

/**
 * Surface implicite du corps continu : buste, bassin, jambes, épaules, bras et cou fondus en une seule forme, avec la
 * boîte qui la contient. `body` l'extrait ; les tests la mesurent directement.
 *
 * Les fusions se font par paliers : très larges entre buste, bassin, trapèze et cou (le tronc doit se lire d'un seul
 * volume), serrées pour le deltoïde (plus large, la fusion comblait la pente du trapèze : l'épaule paraissait carrée),
 * les cuisses et les bras (qui gardent leur forme). Jambes et bras restent dans
 * des branches distinctes, réunies sans fusion.
 */
export function bodyImplicit(pose: Pose, seated: boolean, hands: HandOptions, shape: TorsoShape) {
  const torso = new Tube(torsoTube(pose, shape));
  const trunkShape: Shape = shape.cage ? cageTorso(torso, shape.cage) : torso;
  const pelvis = pelvisMass(pose, seated, shape.bulk);
  const legL = new Tube(legTube(pose, 'l', 1, shape.bulk));
  const legR = new Tube(legTube(pose, 'r', -1, shape.bulk));
  const armL = new Tube(armTube(pose, 'l', 1, !hands.glove, shape.arm, hands.grip));
  const armR = new Tube(armTube(pose, 'r', -1, !hands.glove, shape.arm, hands.grip));
  // L'avant-bras s'arrête 3 cm avant le poignet : la main (hand.ts), une surface plus fine, reprend de là.
  const forearmL = clipForearm(armL, pose, 'l', 1);
  const forearmR = clipForearm(armR, pose, 'r', -1);
  // Bas du cou avec le col, coupé au bord du col ; le reste du cou appartient à la tête.
  const collared = new Tube(neckTube(pose, true, shape));
  const [start, base] = collared.spec.points as [Vector3, Vector3];
  const sn = start.distanceTo(base);
  const neckStub: Shape = {
    sdf: (x, y, z) => {
      const at = collared.locate(x, y, z);
      return smax(collared.sdf(x, y, z), at.s - sn - collarHeight(at.theta), 0.004);
    },
    // Tout ce que le corps garde du cou est du maillot : la peau du cou appartient à la tête.
    regionAt: () => REGION.jersey,
    skinAt: (p) => collared.skinAt(p),
  };
  const neck = new Tube(neckTube(pose, false, shape));
  const trap = trapezius(pose, shape);
  const deltL = deltoid(pose, 'l', 1, shape);
  const deltR = deltoid(pose, 'r', -1, shape);
  const rearL = rearShoulder(pose, 'l', 1, shape);
  const rearR = rearShoulder(pose, 'r', -1, shape);
  // La cage porte les trapèzes : la masse à part ne sert qu'au buste en tube.
  const shapes: Shape[] = [trunkShape, pelvis, legL, legR, forearmL, forearmR, neckStub, trap, deltL, deltR, rearL, rearR];
  const saddle = seated ? saddlePrint(pose) : undefined;
  const implicit = new Body(shapes, (d, x, y, z) => {
    const [dT, dP, dLL, dLR, dAL, dAR, dN, dTr, dDL, dDR, dRL, dRR] = d as [number, number, number, number, number, number, number, number, number, number, number, number];
    let trunk = smin(dT, dP, seated ? 0.025 : 0.045);
    if (!shape.cage) trunk = smin(trunk, dTr, 0.09);
    // Fusion courte : le col droit se détache du haut du buste par un pli net, au lieu de s'y évaser en entonnoir.
    trunk = smin(trunk, dN, 0.016);
    trunk = smin(trunk, dDL, 0.025);
    trunk = smin(trunk, dDR, 0.025);
    trunk = smin(trunk, dRL, 0.045);
    trunk = smin(trunk, dRR, 0.045);
    if (saddle) trunk = smax(trunk, -saddle.sdf(x, y, z), 0.022);
    const lower = smin(smin(trunk, dLL, 0.07), dLR, 0.07);
    return Math.min(lower, smin(trunk, dAL, 0.04), smin(trunk, dAR, 0.04));
  });
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const t of [torso, legL, legR, armL, armR, neck]) for (const p of t.spec.points) { min.min(p); max.max(p); }
  min.subScalar(0.15);
  max.addScalar(0.15);
  // Au-dessus de l'ourlet du maillot, c'est le maillot qui décide, même là où bassin ou cuisse dominent.
  implicit.resolveRegion = (p, d) => {
    if (d === legL || d === legR || d === pelvis) {
      const t = torso.locate(p.x, p.y, p.z);
      // Seulement contre le buste : la cuisse levée passe devant le ventre sans être couverte par le maillot.
      if (t.s > TORSO_HEM && torso.sdf(p.x, p.y, p.z) < 0.015) return torso.spec.region(t.s, t.theta);
    }
    return d.regionAt(p);
  };
  return { implicit, torso, collared, armL, armR, neck, min, max };
}

/** Corps continu (`bodyImplicit`), extrait d'une grille de 5 mm puis simplifié à 18 000 triangles. */
async function body(b: MeshBuilder, pose: Pose, seated: boolean, hands: HandOptions, shape: TorsoShape) {
  const { implicit, torso, collared, armL, armR, neck, min, max } = bodyImplicit(pose, seated, hands, shape);
  const dense = polygonize(implicit, min, max, 0.005);
  // Couleurs découpées sur le maillage dense (liserés fins compris), puis simplification à limites figées.
  const split = splitRegions(implicit, dense.positions, dense.indices);
  // Au raccord avec la main, l'avant-bras garde ses sommets denses : la main le recouvre à fleur, sans marche.
  const seamL = atWristSeam(pose, 'l', 1);
  const seamR = atWristSeam(pose, 'r', -1);
  // Les normales guident la simplification : sans elles, les 18 000 triangles laissent des facettes sur le buste
  // sous la lumière rasante (la grille de 5 mm n'y est pour rien : plus fine, elle facette autant).
  const gv = new Vector3();
  const nvals = new Float32Array(split.points.length * 3);
  split.points.forEach(({ p }, i) => nvals.set(implicit.gradient(p, gv, 0.005).toArray(), i * 3));
  const simple = await simplify(split.points, split.indices, 18000, 0.0012, (p) => seamL(p) || seamR(p), { values: nvals, weight: BODY_NORMAL_WEIGHT });
  // Vers la main, l'avant-bras ne suit que ses propres os et prend l'éclairage du bras entier : il reste à fleur de
  // la main qui le recouvre, et son bout aminci, caché sous elle, n'assombrit pas les derniers triangles visibles.
  const ends = [
    { own: forearmOwnership(pose, 'l', 1), arm: armL, whole: new Body([armL], ([d]) => d!) },
    { own: forearmOwnership(pose, 'r', -1), arm: armR, whole: new Body([armR], ([d]) => d!) },
  ];
  const g = new Vector3();
  const ga = new Vector3();
  b.addMesh(
    simple.points.map(({ p, r }) => {
      let skin = implicit.skin(p, 0.045);
      const n = implicit.gradient(p, g).clone();
      for (const e of ends) {
        const t = e.own(p);
        if (t <= 0) continue;
        skin = mixSkins(skin, e.arm.skinAt(p), t);
        n.lerp(e.whole.gradient(p, ga), t).normalize();
      }
      return { p, n, region: r, skin };
    }),
    simple.indices,
  );
  return { dense: dense.indices.length / 3, simplified: simple.indices.length / 3, neck, implicit, torso, collared };
}


/**
 * Chaussure de vélo de `road-shoe.ts`, posée sur la pédale. À pied, la chaussure de running de `running-shoe.ts`, la même
 * qu'au paillasson du garage.
 */
function shoe(b: MeshBuilder, pose: Pose, s: 'l' | 'r', mirror: 1 | -1, running = false, flat = false) {
  if (running) {
    const ball = vec(pose.joints[`ball_${s}`]);
    // Plus courte et plus basse qu’au paillasson mais plus large, pour que la cheville y entre ; la semelle à la hauteur d'avant : le pied ne s'enfonce ni ne flotte.
    const scale = new Matrix4().makeScale(0.702, 0.702, 0.918);
    // Réduite autour de l'avant-pied, la chaussure laissait sortir le talon de 1,5 cm : reculée de 2 cm, elle l'englobe
    // (le pied du corps s'arrête 5 cm devant la cheville : l'avant de la chaussure est vide, rien n'en sort devant).
    addRunningShoe(b, new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(0, 1, 0), new Vector3(-1, 0, 0)).setPosition(ball.x, ball.y - 0.016, ball.z - 0.06).multiply(scale), { joints: [bone(`foot_${s}`)], weights: [1] });
    return;
  }
  const a = BIND_CRANK + (s === 'l' ? 0 : Math.PI);
  const pitch = flat ? 0 : footPitch(a);
  const fwd = new Vector3(0, -Math.sin(pitch), Math.cos(pitch));
  const up = new Vector3(0, Math.cos(pitch), Math.sin(pitch));
  const ball = vec(pose.joints[`ball_${s}`]);
  // Repère de la chaussure : x vers la pointe, y vers le dessus, z = x × y (pas de miroir, il retournerait les faces).
  const side = fwd.clone().cross(up);
  // Au pédalier, la cale s'emboîte dans la pédale (dessus à 15 mm de l'axe, l'avant-pied à 30 mm) : la semelle passe 3 mm
  // au-dessus de la pédale, comme une vraie chaussure engagée ;
  // debout, elle touche le sol, là où se posait l'ancienne semelle.
  const lift = flat ? 0 : -0.012;
  const origin = ball.clone().addScaledVector(fwd, -ROAD_SHOE_BALL_X).addScaledVector(up, lift);
  const m = new Matrix4().makeBasis(fwd, up, side).setPosition(origin);
  addRoadShoe(b, m, { joints: [bone(`foot_${s}`)], weights: [1] }, side.x * mirror > 0 ? 1 : -1);
}


const lerp = (a: number, b: number, t: number) => a + (b - a) * t;


/* ---------- Squelette et écriture ---------- */

export interface AvatarOptions extends HeadOptions {
  /**
   * Coureur à pied (`runner.glb`) : lié au squelette debout (les jambes se déforment bien mieux en courant qu'à partir
   * de la pose assise du cycliste), casquette, chaussures de course, mains nues.
   */
  runner?: boolean;
  /**
   * Cycliste debout (`garage.glb`, le personnage du garage de l'accueil) : lié au squelette debout comme le coureur,
   * mais en tenue de vélo : chaussures de vélo posées à plat, gants, sans casquette.
   */
  standing?: boolean;
  /** Le personnage : `m` d'origine, `f` la cycliste (visage, cheveux et torse, voir figure.ts). */
  figure?: Figure;
}

/** Le repère d'un os dans la pose donnée, celui que le modèle lie. */
export function boneWorld(pose: Pose, def: (typeof SKELETON)[number]) {
  const B = pose.bases[def.bone];
  const p = pose.joints[def.from];
  return new Matrix4().makeBasis(vec(B.x), vec(B.y), vec(B.z)).setPosition(p.x, p.y, p.z);
}

export async function buildAvatar(out: string, opts: AvatarOptions = {}) {
  const torsoAngle = solveTorsoAngle(BIKE_FIT);
  const pose = opts.runner || opts.standing ? solveBindPose() : solvePose(BIKE_FIT, BIND_CRANK, torsoAngle, undefined, SEATED_STILL);
  const b = new MeshBuilder();
  const hands: HandOptions = { glove: !opts.runner, grip: opts.runner || opts.standing ? 'relaxed' : 'hood' };
  const shape = FIGURE[opts.figure ?? 'm'];
  const implicit = await body(b, pose, !(opts.runner || opts.standing), hands, shape.torso);
  for (const [s, mirror] of [['l', 1], ['r', -1]] as const) {
    shoe(b, pose, s, mirror, opts.runner, opts.standing);
    await addHand(b, pose, s, mirror, bone, new Tube(armTube(pose, s, mirror, !hands.glove, shape.torso.arm, hands.grip)), hands);
  }
  const headStats = await buildHead(b, pose, implicit.neck, bone('head'), { ...opts, cap: opts.runner || opts.cap, face: shape.face }, (p) =>
    implicit.implicit.sdf(p.x, p.y, p.z),
  );
  collarRim(b, implicit.implicit, headStats.head, implicit.neck);
  collarTrim(b, pose, implicit.implicit, implicit.torso, implicit.collared);
  // Occlusion ambiante dans la pose de référence, du corps par lui-même. Le vélo n'y entre pas : la selle traverse
  // le cuissard et y laisserait des taches.
  bakeAo({ mesh: b }, [{ mesh: b }], { radius: 0.11 });

  const w = new GlbWriter();
  const doc = w.doc;
  const scene = doc.createScene('avatar');
  const root = doc.createNode('avatar');
  scene.addChild(root);

  const worlds: Matrix4[] = [];
  const nodes = SKELETON.map((def) => {
    const world = boneWorld(pose, def);
    worlds.push(world);
    const parentWorld = def.parent ? worlds[BONE_INDEX[def.parent]!]! : new Matrix4();
    const local = parentWorld.clone().invert().multiply(world);
    const t = new Vector3();
    const q = new Quaternion();
    const sc = new Vector3();
    local.decompose(t, q, sc);
    return doc.createNode(def.bone).setTranslation([t.x, t.y, t.z]).setRotation([q.x, q.y, q.z, q.w]);
  });
  SKELETON.forEach((def, i) => (def.parent ? nodes[BONE_INDEX[def.parent]!]! : root).addChild(nodes[i]!));

  const ibm = new Float32Array(SKELETON.length * 16);
  worlds.forEach((m, i) => ibm.set(m.clone().invert().elements, i * 16));
  const skin = doc.createSkin('avatar').setSkeleton(nodes[0]!).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(w.buffer));
  for (const n of nodes) skin.addJoint(n);
  root.addChild(doc.createNode('body').setMesh(w.mesh('body', b, true)).setSkin(skin));

  const glb = await w.write(out);
  return { triangles: b.triangleCount, bytes: glb.byteLength, torsoAngleDeg: (torsoAngle * 180) / Math.PI, pose, implicit };
}
