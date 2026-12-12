import * as THREE from 'three/webgpu';
import { float, mix, uniform, uv } from 'three/tsl';
import { GATE_VIEW_M, type IntervalGate } from '../../domain/workout/gate';
import { FinishGarland } from './finish-garland';
import type { Zone } from '../../domain/workout/profile';
import type { Journey } from '../../domain/sim/journey';
import { ROAD_HALF, type WorldLayout } from './world-layout';

/** Couleurs des zones, les mêmes que celles du HUD (`--hz1` à `--hz6` dans ui/ride/hud.css) ; palier libre en blanc. */
const ZONE_COLOR: Record<Zone, number> = {
  z1: 0xc4cdd8,
  z2: 0x2e9bff,
  z3: 0x1fe07f,
  z4: 0xffd60a,
  z5: 0xff7a1a,
  z6: 0xff2d55,
  free: 0xe8edf2,
};

/** Rayon de l'arche : elle enjambe toute la chaussée. */
const RADIUS = ROAD_HALF + 1;
const FADE_IN_S = 0.6;
const FADE_OUT_S = 0.9;
/**
 * Raideur du recalage d'une porte sur sa position estimée, en 1/s, et sa distance au-delà de laquelle elle mollit : loin,
 * la moindre variation de vitesse déplace l'estimation de dizaines de mètres, la porte doit glisser sans sauter.
 */
const FOLLOW_RATE = 2.5;
const FOLLOW_NEAR_M = 100;
const FOLLOW_RATE_MIN = 0.4;
/** Portes ordinaires à la fois, au plus : sur des intervalles très courts, les plus lointaines attendent leur tour. */
const MAX_GATES = 6;
/** La guirlande retirée à moins de cette distance est celle qu'on franchit : elle reste allumée, */
const CROSSING_M = 10;
/** jusqu'à ce qu'on l'ait dépassée de tant de mètres, ou tant de secondes à l'arrêt. */
const LINGER_PAST_M = 40;
const LINGER_MAX_S = 8;

type OpacityNode = NonNullable<THREE.MeshBasicNodeMaterial['opacityNode']>;

/** Une porte : un arc lumineux et un voile translucide, plus dense vers le bord, de la couleur de la zone. */
class GateMesh {
  readonly group = new THREE.Group();
  private readonly color = new THREE.Color();
  private readonly fade = uniform(0);
  private readonly rim: THREE.MeshBasicNodeMaterial;
  private readonly veil: THREE.MeshBasicNodeMaterial;

  constructor() {
    this.rim = new THREE.MeshBasicNodeMaterial({ color: this.color, transparent: true });
    this.rim.opacityNode = this.fade as unknown as OpacityNode;
    this.rim.toneMapped = false; // couleur franche, comme un néon

    this.veil = new THREE.MeshBasicNodeMaterial({
      color: this.color,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const r = uv().sub(0.5).length().mul(2); // 0 au centre, 1 sur l'arc
    this.veil.opacityNode = mix(float(0.1), float(0.4), r.mul(r)).mul(this.fade) as unknown as OpacityNode;
    this.veil.toneMapped = false;

    const rim = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.14, 8, 72, Math.PI), this.rim);
    const veil = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 72, 0, Math.PI), this.veil);
    rim.position.y = veil.position.y = 0.04; // au ras de la chaussée
    veil.renderOrder = 1;
    this.group.add(rim, veil);
    this.group.visible = false;
  }

  setZone(zone: Zone) {
    this.color.setHex(ZONE_COLOR[zone]);
    this.rim.color.copy(this.color);
    this.veil.color.copy(this.color);
  }

  setFade(a: number) {
    this.fade.value = a;
    this.group.visible = a > 0.001;
  }
}

/** Pose une porte en travers de la route à la distance `d` du trajet, face au sens de la marche. */
function place(group: THREE.Group, journey: Journey, layout: WorldLayout, d: number) {
  const pt = journey.pointAt(d);
  const y = layout.roadY(pt.edgeId, pt.y, pt.x, pt.z);
  group.position.set(pt.x, y, pt.z);
  group.lookAt(pt.x + Math.cos(pt.heading), y, pt.z + Math.sin(pt.heading));
}

interface Slot {
  mesh: GateMesh | FinishGarland;
  /** Palier ouvert par la porte, -1 si l'emplacement est libre. */
  key: number;
  finish: boolean;
  zone?: Zone;
  dist: number;
  alpha: number;
  leaving: boolean;
  /** Temps passé allumée après le franchissement, pour la guirlande. */
  lingerS: number;
}

/**
 * Portes de séance sur la route, une par changement de palier à portée de vue (`upcomingGates`). Chacune avance avec son
 * estimation ; une fois franchie (ou retirée : pause, palier sauté), elle reste où elle est et s'efface. La guirlande
 * d'arrivée, elle, reste allumée pendant qu'on passe dessous.
 */
export class IntervalGates {
  readonly group = new THREE.Group();
  private readonly slots: Slot[] = [];
  private targets: readonly IntervalGate[] = [];

  constructor(private readonly journey: Journey, private readonly layout: WorldLayout) {}

  set(gates: readonly IntervalGate[]) {
    this.targets = gates;
  }

  /** Avance les fondus et recale les portes, `riderDist` étant la distance affichée du cycliste. */
  update(dtS: number, riderDist: number) {
    const current = new Map<number, Slot>();
    for (const s of this.slots) {
      if (s.key < 0 || s.leaving) continue;
      const t = this.targets.find((g) => g.key === s.key && !!g.finish === s.finish);
      if (t) current.set(s.key, s);
      else s.leaving = true;
    }
    for (const t of this.targets) {
      let cur = current.get(t.key);
      if (!cur) {
        if (t.aheadM > GATE_VIEW_M) continue;
        cur = this.take(!!t.finish);
        if (!cur) continue;
        Object.assign(cur, { key: t.key, zone: undefined, dist: riderDist + t.aheadM, alpha: 0, leaving: false, lingerS: 0 });
      }
      if (cur.zone !== t.zone) {
        cur.zone = t.zone; // l'intensité peut changer la zone en route
        cur.mesh.setZone(t.zone);
      }
      const rate = Math.max(FOLLOW_RATE_MIN, FOLLOW_RATE * Math.min(1, FOLLOW_NEAR_M / Math.max(1, t.aheadM)));
      cur.dist += (riderDist + t.aheadM - cur.dist) * Math.min(1, dtS * rate);
      cur.alpha = Math.min(1, cur.alpha + dtS / FADE_IN_S);
    }
    for (const s of this.slots) {
      if (s.leaving) this.fadeOut(s, dtS, riderDist);
      s.mesh.setFade(s.key < 0 ? 0 : s.alpha);
      if (s.key >= 0) place(s.mesh.group, this.journey, this.layout, s.dist);
    }
  }

  private fadeOut(s: Slot, dtS: number, riderDist: number) {
    const crossed = s.finish && s.dist - riderDist < CROSSING_M;
    if (crossed && riderDist - s.dist < LINGER_PAST_M && (s.lingerS += dtS) < LINGER_MAX_S) return;
    s.alpha = Math.max(0, s.alpha - dtS / FADE_OUT_S);
    if (s.alpha === 0) s.key = -1;
  }

  /** Un emplacement du bon genre : libre, neuf, ou à défaut celui de la porte la plus effacée. Créés à la demande. */
  private take(finish: boolean): Slot | undefined {
    const same = this.slots.filter((s) => s.finish === finish);
    const free = same.find((s) => s.key < 0);
    if (free) return free;
    if (same.length < (finish ? 1 : MAX_GATES)) {
      const mesh = finish ? new FinishGarland() : new GateMesh();
      const slot: Slot = { mesh, key: -1, finish, dist: 0, alpha: 0, leaving: false, lingerS: 0 };
      this.slots.push(slot);
      this.group.add(mesh.group);
      return slot;
    }
    return same.filter((s) => s.leaving).sort((a, b) => a.alpha - b.alpha)[0];
  }
}
