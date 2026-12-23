import * as THREE from 'three/webgpu';
import { abs, atan, cameraProjectionMatrix, clamp, color, cos, dot, exp, float, floor, fract, length, max, mix, modelViewMatrix, normalize, positionLocal, pow, sin, smoothstep, sqrt, step, time, uniform, vec3, vec4 } from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import { forwardOf } from '../world-layout';
import type { Tones } from '../../core/ambiance';
import { cubeNoise } from '../../core/noise-texture';

/**
 * Le ciel d'un trajet en cabine : l'espace profond, des nébuleuses, la Voie lactée, des étoiles en couches, des étoiles
 * filantes devant soi, une planète à anneaux et sa lune. Tout se calcule au pixel, sans géométrie ni image à envoyer.
 * Une seconde voûte qui cache celle du ciel du parcours, et ne se dessine que pendant un trajet (`veil` > 0). Peinte après
 * le monde, au fond de l'image : ses nébuleuses et ses étoiles ne se calculent que là où rien ne les cache.
 */

/** La taille de la voûte ; à l'image elle est toujours au fond, quel que soit ce rayon. */
const RADIUS_M = 5900;
/** Après le monde (0) : le test de profondeur écarte tout ce qu'il cache. */
const RENDER_ORDER = 10;
/** Normale du grand cercle de la Voie lactée : elle monte en écharpe devant soi. */
const BAND = new THREE.Vector3(0.62, 0.5, -0.6).normalize();
/** Les étoiles filantes : leur période (s) et leur décalage. */
const METEORS: [number, number][] = [
  [2.9, 0.05],
  [4.1, 0.55],
  [5.3, 0.3],
  [3.6, 0.8],
];
/** Part de la période pendant laquelle une étoile filante se voit. */
const METEOR_LIFE = 0.42;

export interface CosmicSky {
  mesh: THREE.Mesh;
  /** La force du ciel cosmique (0 : masqué) et le cap du départ, devant lequel passent étoiles filantes et planète. */
  set(veil: number, heading: number): void;
}

type F = Node<'float'>;
type V = Node<'vec3'>;

const hash = (x: F): F => fract(sin(x).mul(43758.5453));
const hash3 = (cell: V, k: number): F => hash(dot(cell, vec3(12.9898 + k, 78.233, 37.719 - k)));

/** Une couche d'étoiles rondes : une case de ciel sur `1/(1-threshold)` en porte une, qui scintille. */
function stars(dir: V, grid: number, threshold: number, radius: number): V {
  const q = dir.mul(grid);
  const cell = floor(q);
  const h = hash3(cell, 0);
  const off = vec3(hash3(cell, 1), hash3(cell, 2), hash3(cell, 3)).sub(0.5).mul(0.4);
  const d = length(fract(q).sub(0.5).sub(off));
  const twinkle = float(0.72).add(sin(time.mul(h.mul(9).add(1.5)).add(h.mul(400))).mul(0.28));
  // Blanc bleuté, or pâle ou rose : la teinte d'une étoile ne change pas.
  const tint = mix(mix(color(0xbfd4ff), color(0xffe6b0), smoothstep(0.45, 0.75, hash3(cell, 4))), color(0xffb8e6), smoothstep(0.82, 0.9, hash3(cell, 5)));
  return tint.mul(smoothstep(radius, 0, d).mul(step(threshold, h)).mul(twinkle));
}

export function buildCosmicSky(tones: Tones): CosmicSky {
  const veil = uniform(0);
  const forward = uniform(new THREE.Vector3(0, 0, -1));
  const right = uniform(new THREE.Vector3(1, 0, 0));
  const planet = uniform(new THREE.Vector3(0, 0.3, -1).normalize());
  const moon = uniform(new THREE.Vector3(0.6, 0.5, -0.7).normalize());

  const dir = normalize(positionLocal);
  const up = vec3(0, 1, 0);

  // L'espace : violet à l'horizon, presque noir au zénith.
  const deep = mix(color(0x2a1766), color(0x03021a), smoothstep(-0.02, 0.55, dir.y));

  // Nébuleuses : trois bruits superposés qui dérivent lentement, plus denses le long de la Voie lactée.
  const drift = vec3(time.mul(0.006), time.mul(0.002), time.mul(0.004));
  const p = dir.mul(2.6).add(drift);
  const cloud = cubeNoise(p).add(cubeNoise(p.mul(2.3), 5.7).mul(0.55)).add(cubeNoise(p.mul(5.3), 2.1).mul(0.28));
  const other = cubeNoise(p.mul(1.4), 9.3).add(cubeNoise(p.mul(3.7), 3.9).mul(0.5));
  const fine = cubeNoise(dir.mul(11), 7.1);
  const off = dot(dir, vec3(BAND.x, BAND.y, BAND.z));
  const band = exp(off.mul(off).mul(-14));
  const where = float(0.35).add(band.mul(0.9));
  const magenta = color(0xe04fc4).mul(pow(smoothstep(0.02, 0.95, cloud), 1.6).mul(0.55));
  const teal = color(0x2fd0e0).mul(pow(smoothstep(0.1, 0.9, other), 1.8).mul(0.42));
  const violet = color(0x6a46ff).mul(smoothstep(-0.5, 0.9, cloud.sub(other)).mul(0.2));
  const nebula = magenta.add(teal).add(violet).mul(where).mul(float(0.85).add(fine.mul(0.3)));
  // La Voie lactée : une bande laiteuse, coupée de poussières sombres.
  const dust = smoothstep(0.05, 0.5, cubeNoise(dir.mul(7.5), 4.4)).mul(exp(off.mul(off).mul(-90)));
  const milky = color(0xc9ccff).mul(exp(off.mul(off).mul(-40)).mul(0.17)).mul(float(1).sub(dust.mul(0.85)));

  const field = stars(dir, 120, 0.978, 0.42)
    .mul(1.5)
    .add(stars(dir, 260, 0.966, 0.45).mul(0.85))
    .add(stars(dir, 420, 0.93, 0.5).mul(band.mul(0.7)));

  /** Un disque de planète vu à la direction `at`, de rayon angulaire `r` : ses coordonnées dans le disque. */
  const disc = (at: V, r: number) => {
    const e1 = normalize(at.cross(up));
    const e2 = e1.cross(at);
    const near = step(0.8, dot(dir, at));
    return { u: dot(dir, e1).div(r), v: dot(dir, e2).div(r), near };
  };
  const lightFrom = vec3(-0.55, 0.45, 0.7).normalize();

  // La planète à anneaux : sphère éclairée de côté, à bandes pastel ; l'anneau passe devant en bas, derrière en haut.
  const big = disc(planet, 0.085);
  const r2 = big.u.mul(big.u).add(big.v.mul(big.v));
  const inPlanet = smoothstep(1.02, 0.98, r2).mul(big.near);
  const normal = vec3(big.u, big.v, sqrt(max(float(1).sub(r2), 0)));
  const lit = smoothstep(-0.35, 0.9, dot(normal, lightFrom));
  const tilt = 0.38;
  const ru = big.u.mul(cos(tilt)).add(big.v.mul(sin(tilt)));
  const rv = big.v.mul(cos(tilt)).sub(big.u.mul(sin(tilt)));
  const stripes = sin(rv.mul(8).add(cubeNoise(dir.mul(30), 1.3).mul(1.4))).mul(0.5).add(0.5);
  const body = mix(color(0xffc9a8), color(0x9a6ae0), stripes).mul(lit.mul(0.95).add(0.07)).add(color(0x8fd0ff).mul(pow(clamp(r2, 0, 1), 5).mul(lit).mul(0.5)));
  const ringR = sqrt(ru.mul(ru).add(rv.div(0.26).mul(rv.div(0.26))));
  const ring = smoothstep(1.32, 1.4, ringR)
    .mul(smoothstep(2.25, 2.12, ringR))
    .mul(float(0.55).add(sin(ringR.mul(38)).mul(0.3)))
    .mul(big.near);
  // Devant le disque sur la moitié basse ; derrière lui ailleurs.
  const ringShown = ring.mul(max(float(1).sub(inPlanet), step(rv, 0)));
  const ringColor = mix(color(0xffe2b8), color(0xb8a6ff), smoothstep(1.4, 2.1, ringR));

  // La petite lune, en croissant.
  const small = disc(moon, 0.026);
  const m2 = small.u.mul(small.u).add(small.v.mul(small.v));
  const inMoon = smoothstep(1.04, 0.94, m2).mul(small.near);
  const moonLit = smoothstep(-0.1, 0.5, dot(vec3(small.u, small.v, sqrt(max(float(1).sub(m2), 0))), vec3(-0.85, 0.3, 0.2)));
  const moonColor = color(0xdfe8ff).mul(moonLit.mul(0.95).add(0.06)).mul(float(0.88).add(cubeNoise(dir.mul(90), 8.8).mul(0.2)));
  const halo = color(0x7a5cff).mul(exp(length(dir.sub(planet)).mul(-14)).mul(0.35)).add(color(0x9fc4ff).mul(exp(length(dir.sub(moon)).mul(-40)).mul(0.25)));

  // Les étoiles filantes : chacune repart d'ailleurs à chaque période, devant le cycliste, et file en laissant sa traîne.
  let meteors: V = vec3(0, 0, 0);
  METEORS.forEach(([period, phase], i) => {
    const t = time.div(period).add(phase);
    const f = fract(t);
    const life = clamp(f.div(METEOR_LIFE), 0, 1);
    const seed = floor(t).add(i * 37.7);
    const h1 = hash(seed.mul(12.9898));
    const h2 = hash(seed.mul(78.233));
    const h3 = hash(seed.mul(37.719));
    const side = step(0.5, h3).mul(2).sub(1);
    const az = h1.sub(0.5).mul(1.5);
    const el = h2.mul(0.34).add(0.18);
    const start = normalize(forward.mul(cos(az).mul(cos(el))).add(right.mul(sin(az).mul(cos(el)))).add(up.mul(sin(el))));
    const heading = right.mul(side).sub(up.mul(h2.mul(0.5).add(0.25)));
    const way = normalize(heading.sub(start.mul(dot(heading, start))));
    const run = life.mul(0.6);
    const burn = sin(life.mul(Math.PI));
    const head = normalize(start.add(way.mul(run)));
    const tail = normalize(start.add(way.mul(run.sub(burn.mul(0.3).add(0.001)))));
    const pa = dir.sub(tail);
    const ba = head.sub(tail);
    const along = clamp(dot(pa, ba).div(dot(ba, ba)), 0, 1);
    const d = length(pa.sub(ba.mul(along)));
    const streak = smoothstep(along.mul(0.0048).add(0.0006), 0, d).mul(along.mul(along));
    const spark = exp(length(dir.sub(head)).mul(-180)).mul(1.6);
    const tone = mix(color(0xfff4d0), color(0xa8e4ff), step(0.5, h1));
    meteors = meteors.add(tone.mul(streak.mul(2.4).add(spark).mul(burn).mul(step(f, METEOR_LIFE))));
  });

  // Un voile d'aurore bas sur l'horizon, qui ondule.
  const around = atan(dir.z, dir.x);
  const wave = sin(around.mul(5).add(time.mul(0.21))).mul(0.5).add(sin(around.mul(11).sub(time.mul(0.33))).mul(0.3)).add(cubeNoise(dir.mul(6), 6.6));
  const curtain = exp(abs(dir.y.sub(float(0.09).add(wave.mul(0.035)))).mul(-26)).mul(smoothstep(-0.3, 0.9, wave));
  const aurora = mix(color(0x35ffc0), color(0x8a6cff), smoothstep(0.06, 0.16, dir.y)).mul(curtain.mul(0.3));

  const sky = deep.add(nebula).add(milky).add(field).add(halo).add(meteors).add(aurora);
  const withRing = mix(mix(mix(sky, moonColor, inMoon), body, inPlanet), ringColor, ringShown);
  const base = mix(tones.horizon, tones.zenith, pow(dir.y.max(0), 0.55));

  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
  material.colorNode = mix(base, withRing, veil) as unknown as NonNullable<THREE.MeshBasicNodeMaterial['colorNode']>;
  // Au fond de l'image (profondeur presque 1) : sans cela, la voûte passerait devant le relief à plus de 5,9 km.
  const clip = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1));
  material.vertexNode = vec4(clip.xy, clip.w.mul(0.999999), clip.w) as unknown as NonNullable<THREE.MeshBasicNodeMaterial['vertexNode']>;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS_M, 32, 16), material);
  mesh.renderOrder = RENDER_ORDER;
  mesh.frustumCulled = false;
  mesh.visible = false;

  return {
    mesh,
    set(k, heading) {
      if (k > 0 && !mesh.visible) {
        // Le départ : les astres se posent devant, et y restent pendant que la cabine tourne.
        const f = forwardOf(heading);
        const fw = forward.value.set(f.x, 0, f.z);
        const rt = right.value.set(-f.z, 0, f.x);
        planet.value.copy(fw).addScaledVector(rt, -0.32).setY(0.46).normalize();
        moon.value.copy(fw).addScaledVector(rt, 0.62).setY(0.5).normalize();
      }
      veil.value = k;
      mesh.visible = k > 0;
    },
  };
}
