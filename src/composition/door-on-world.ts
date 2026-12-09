import { PORTAL_MAX_SLOW_SHARE, PORTAL_PROBE_MS, PORTAL_SLOW_FRAME_MS, type PortalDeps } from '../app/garage-departure';
import { DoorPortal } from '../domain/garage/door-portal';
import { passagePose } from '../domain/garage/portal';
import { RideUnderlayView } from '../ui/ride/ride-underlay-view';
import type { Wiring } from './wiring';

/*
 * Chargé à part (departure-kit.ts), juste après le lancement : la porte ne sert qu'au départ, et le paquet de lancement
 * a un budget (tools/ci/bundle-budget.mjs).
 */

/** Cadence des jambes de l'avatar de la route entre le seuil et le passage, en tr/min (le garage n'en mesure pas). */
const DOOR_CADENCE_RPM = 75;
/** Les premières images de la sonde (changement de définition, tampons) ne comptent pas. */
const PROBE_WARMUP_FRAMES = 5;

/**
 * La porte du garage ouverte sur la route (docs/superpowers/specs/2026-12-08-porte-sur-le-monde-design.md) : la section
 * Sortie dessous, le garage transparent dans l'ouverture, et à chaque image du garage une image de la route avec la
 * caméra et l'avatar du garage ramenés dans le monde (`DoorPortal`, `RideView.drawDeparture`).
 */
export class DoorOnWorld {
  private readonly underlay = new RideUnderlayView();
  private portal: DoorPortal | undefined;
  private unsubscribe: (() => void) | undefined;
  private lastDraw = 0;
  private handedOver = false;
  isOpen = false;

  constructor(private readonly w: Wiring) {}

  /** Ce que le relais demande, si la scène l'offre ; `freeze` fige l'ami avant l'ancrage. */
  deps(freeze: () => void): PortalDeps | undefined {
    const scene = this.w.departureStage?.portal;
    if (!scene || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    return {
      hold: () => scene.setPortal('closed'),
      probe: () => this.probe(),
      open: () => {
        freeze();
        const ride = this.w.rideViews.view;
        if (!ride) return;
        this.portal = new DoorPortal({ garage: passagePose(), world: ride.departureAnchor() });
        this.handedOver = false;
        this.isOpen = true;
        this.underlay.show();
        scene.setPortal('open');
        this.follow();
      },
      close: () => {
        this.stop();
        this.isOpen = false;
        this.portal = undefined;
        this.underlay.hide();
        scene.setPortal('off');
        scene.setRiderHidden(false);
        // La sonde a pu dessiner la route même porte fermée : sa densité d'avant est rendue.
        this.w.rideViews.view?.endDeparture();
      },
    };
  }

  /** Le passage : la route cesse de suivre le garage, la Sortie s'affiche pour de bon sous la même image. */
  pass(): void {
    this.stop();
    this.isOpen = false;
    this.portal = undefined;
    this.w.router.go('sortie');
    this.underlay.clear();
  }

  /** Dessine la route à chaque image du garage ; au seuil, l'avatar de la route prend le relais du personnage. */
  private follow(): void {
    const scene = this.w.departureStage!.portal;
    this.lastDraw = 0;
    this.unsubscribe = scene.onFrame(() => this.draw());
    this.draw();
  }

  private draw(): void {
    const scene = this.w.departureStage?.portal;
    const last = scene?.last();
    const ride = this.w.rideViews.view;
    if (!scene || !last || !ride || !this.portal) return;
    const now = performance.now();
    const dtS = this.lastDraw ? (now - this.lastDraw) / 1000 : 1 / 60;
    this.lastDraw = now;
    const r = this.portal.frame(last.frame, last.camera, last.frame.speed > 0 ? DOOR_CADENCE_RPM : 0);
    ride.drawDeparture(r.ride, dtS);
    if (r.riderOut && !this.handedOver) {
      this.handedOver = true;
      scene.setRiderHidden(true);
    }
  }

  private stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  /** Les deux scènes ensemble, porte fermée : l'appareil tient-il ? (mesure du 8/12, docs/performance.md) */
  private probe(): Promise<boolean> {
    const scene = this.w.departureStage?.portal;
    const ride = this.w.rideViews.view;
    if (!scene || !ride) return Promise.resolve(false);
    const portal = new DoorPortal({ garage: passagePose(), world: ride.departureAnchor() });
    return new Promise<boolean>((resolve) => {
      const times: number[] = [];
      let last = 0;
      const start = performance.now();
      const loop = (now: number) => {
        if (last) times.push(now - last);
        last = now;
        const l = scene.last();
        if (l) ride.drawDeparture(portal.frame(l.frame, l.camera, 0).ride, (times.at(-1) ?? 16) / 1000);
        if (now - start < PORTAL_PROBE_MS) return void requestAnimationFrame(loop);
        const kept = times.slice(PROBE_WARMUP_FRAMES);
        const slow = kept.filter((t) => t > PORTAL_SLOW_FRAME_MS).length;
        resolve(kept.length >= 5 && slow <= Math.max(1, Math.floor(kept.length * PORTAL_MAX_SLOW_SHARE)));
      };
      requestAnimationFrame(loop);
    });
  }
}

/** Pour le scénario garage.cjs (développement) : la route sous l'accueil, à la demande, pour en mesurer le rectangle. */
export const devUnderlay = (): RideUnderlayView => new RideUnderlayView();
