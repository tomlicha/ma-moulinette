/**
 * Banc des cabines (ascenseur céleste et téléphérique) : la vraie vue 3D, posée à un moment choisi du trajet, pour le
 * voir et le mesurer. Paramètres d'URL : `ride=lift` (défaut) ou `cable`, `p` (part du trajet faite, 0 à 1 ; négatif :
 * mètres avant le départ), `webgl`, `christmas`. Puis `window.__goto(p)` pose la vue ailleurs sans la reconstruire.
 */
import { Journey } from '../../src/domain/sim/journey';
import { WORLDS } from '../../src/domain/course/courses/worlds';
import { RideView, type RenderStats } from '../../src/render/ride-view';

const params = new URLSearchParams(location.search);
const cable = params.get('ride') === 'cable';

const journey = new Journey(WORLDS, cable ? 'alpe-dhuez' : 'arc-en-ciel');
/** Distance du trajet où la cabine part. */
let startM = 0;
if (cable) {
  // Par la route jusqu'à la station, pour la voir aussi d'avant le départ, puis le téléphérique au carrefour.
  const road = journey.network.edges.get('alpe-d211')!;
  journey.placeAt({ edgeId: road.id, forward: true, s: road.lengthM - 500 }, 0);
  while (!journey.liftAt(startM)) {
    journey.update(startM);
    const junction = journey.pendingJunction(startM);
    const i = junction?.options.findIndex((o) => o.edgeId === 'alpe-telepherique') ?? -1;
    if (i >= 0) journey.choose(i);
    startM += 1;
  }
} else {
  while (!journey.liftAt(startM)) {
    journey.update(startM);
    startM += 1;
  }
}
const lift = journey.liftAt(startM)!;
startM = lift.startM;

let distanceM = 0;
let speedKmh = 0;
/** `p` négatif : autant de mètres avant le départ de la cabine. */
const at = (p: number) => (p < 0 ? Math.max(0, startM + p) : startM + Math.min(p, 0.9999) * lift.lengthM);
distanceM = at(Number(params.get('p') ?? 0));

const view = await RideView.create(document.getElementById('view') as HTMLCanvasElement, journey, {
  forceWebGL: params.has('webgl'),
  christmas: params.has('christmas'),
  dynamicResolution: false,
});
let stats: RenderStats | undefined;
view.onStats = (s) => (stats = s);
const loop = () => {
  journey.update(distanceM);
  view.setState({ distanceM, speedKmh, cadenceRpm: 80, powerW: 180, ftpW: 250 });
  requestAnimationFrame(loop);
};
loop();
await view.firstFrame;

Object.assign(window, {
  /** Pose la vue à la part `p` du trajet de la cabine. */
  __goto(p: number, kmh = 0) {
    speedKmh = kmh;
    distanceM = at(p);
    const shown = (view as unknown as { shownDistance: { distanceM: number } }).shownDistance;
    shown.distanceM = distanceM;
    journey.update(distanceM);
    (view as unknown as { cameraReady: boolean; headingReady: boolean }).cameraReady = false;
    (view as unknown as { headingReady: boolean }).headingReady = false;
  },
  __stats: () => stats,
  __view: view,
  __ready: true,
});
document.title = 'ready';
