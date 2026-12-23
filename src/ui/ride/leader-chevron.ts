import type { LeaderBeacon } from '../../render/riders/leader-sight';
import { formatGap } from '../../render/riders/others-model';
import { placeChevron, turnTo, type Box } from './leader-chevron-model';
import './leader.css';

/** Ce que le chevron ne doit pas recouvrir ; ce qui est caché (taille nulle) ne compte pas. */
const PANELS = '#hud .hud-p, #near, #crowd, #click-lost, #ride-menu-open, #ride-quick, #ride-gears';
/** Les panneaux ne bougent guère : on ne les remesure qu'à cet intervalle, en ms. */
const MEASURE_EVERY_MS = 500;
/** Chevron néon, pointe en bas à 0° (couleur : shared/leader-color.ts, reprise dans leader.css). */
const CHEVRON = '<svg viewBox="-32 -32 64 64"><path class="lb-glow" d="M-18-8 0 10 18-8"/><path class="lb-core" d="M-18-8 0 10 18-8"/></svg>';

/**
 * Le chevron qui montre le meneur quand il sort du champ : au bord de la zone libre, du côté où il est, avec son nom et la
 * distance. Le nom vient d'un autre joueur : il entre par `textContent`, jamais comme HTML.
 */
export class LeaderChevron {
  private readonly root = document.createElement('div');
  private readonly arrow = document.createElement('div');
  private readonly label = document.createElement('div');
  private readonly name = document.createElement('span');
  private readonly dist = document.createElement('span');
  private readonly now: () => number;
  private measuredAt = -Infinity;
  private width = 0;
  private height = 0;
  private panels: Box[] = [];
  private labelW = 0;
  private angleDeg = 0;

  constructor(private readonly ride: HTMLElement, o: { now?: () => number } = {}) {
    this.now = o.now ?? (() => performance.now());
    this.root.className = 'leader-beacon';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.hidden = true;
    this.arrow.className = 'leader-beacon-arrow';
    this.arrow.innerHTML = CHEVRON; // dessin fixe, aucune donnée
    this.label.className = 'leader-beacon-label';
    this.name.className = 'leader-beacon-name';
    this.label.append(this.name, this.dist);
    this.root.append(this.arrow, this.label);
    ride.append(this.root);
  }

  set(beacon: LeaderBeacon | undefined): void {
    if (!beacon) {
      this.root.hidden = true;
      return;
    }
    // Mesurer avant de montrer : un chevron qui réapparaît se pose d'emblée à sa place, sans glisser depuis l'ancienne.
    this.measure();
    const distance = formatGap(beacon.distanceM).replace(/^[+−]/, ''); // le chevron dit déjà le sens
    const renamed = this.name.textContent !== beacon.name;
    if (renamed) this.name.textContent = beacon.name;
    if (this.dist.textContent !== distance) this.dist.textContent = distance;
    this.root.hidden = false;
    if (renamed || !this.labelW) this.labelW = this.label.offsetWidth;
    const at = placeChevron(beacon.bearingDeg, this.width, this.height, this.panels, this.labelW || undefined);
    this.angleDeg = turnTo(this.angleDeg, beacon.bearingDeg + 180);
    this.arrow.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%) rotate(${this.angleDeg.toFixed(1)}deg)`;
    this.label.style.transform = `translate(${at.labelX.toFixed(1)}px, ${at.labelY.toFixed(1)}px) translate(-50%, -50%)`;
  }

  private measure(): void {
    if (this.now() - this.measuredAt < MEASURE_EVERY_MS) return;
    this.measuredAt = this.now();
    const ride = this.ride.getBoundingClientRect();
    this.width = ride.width;
    this.height = ride.height;
    this.panels = [...this.ride.querySelectorAll(PANELS)]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.left - ride.left, y: r.top - ride.top, w: r.width, h: r.height }));
  }
}
