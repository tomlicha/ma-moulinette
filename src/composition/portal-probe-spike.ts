// JETABLE (plan porte-sur-le-monde, tâche 1) : mesure du garage et de la route dessinés ensemble. À retirer.
import type { GarageFrame } from '../domain/garage/director';
import type { GarageView } from '../render/garage/garage-view';
import { whenPrepared } from '../app/view-prepared';
import type { Wiring } from './wiring';

interface Phase {
  label: string;
  seconds: number;
  garage: boolean;
  /** Définition imposée à la route (undefined : celle de l'appareil, gouverneur actif). */
  rideRatio?: number;
  garageRatio?: number;
}

const PHASES: Phase[] = [
  { label: 'A route seule', seconds: 10, garage: false },
  { label: 'B deux scènes', seconds: 15, garage: true },
  { label: 'C deux, route 1:1', seconds: 15, garage: true, rideRatio: 1 },
  { label: 'D deux, tout 1:1', seconds: 15, garage: true, rideRatio: 1, garageRatio: 1 },
];

const stats = (times: number[]) => {
  const s = [...times].sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
  const p95 = s[Math.floor(s.length * 0.95)] ?? 0;
  return `${mean.toFixed(1)} ms moy (${(1000 / Math.max(1, mean)).toFixed(0)} i/s) · p95 ${p95.toFixed(1)} · >50 : ${times.filter((t) => t > 50).length}/${times.length}`;
};

export function portalProbeSpike(w: Wiring, view: () => GarageView | undefined, frame: () => GarageFrame | undefined): void {
  if (!new URLSearchParams(location.search).has('mesure-porte')) return;
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:8px;top:8px;z-index:5000;margin:0;padding:8px 10px;background:rgba(0,0,0,.8);color:#fff;font:12px/1.4 monospace;pointer-events:none;white-space:pre';
  box.textContent = 'mesure-porte : le monde se prépare…';
  document.body.append(box);
  void whenPrepared(w.rideViews).then(() => {
    const ride = w.rideViews.view;
    const sortie = document.querySelector<HTMLElement>('[data-view="sortie"]');
    const canvas = document.getElementById('view');
    if (!ride || !sortie || !canvas) return void (box.textContent = 'mesure-porte : vue de la route absente');
    // La route sous l'accueil, son canevas seul.
    sortie.hidden = false;
    sortie.style.cssText = 'position:fixed;inset:0;z-index:0;pointer-events:none;visibility:hidden';
    canvas.style.visibility = 'visible';
    const inner = ride as unknown as { renderer: { setPixelRatio(r: number): void; getPixelRatio(): number }; governor?: unknown };
    const governor = inner.governor;
    const deviceRatio = inner.renderer.getPixelRatio();
    ride.setActive(true);
    const done: string[] = [];
    let k = 0;
    let times: number[] = [];
    let last = 0;
    let start = performance.now();
    const enter = (p: Phase) => {
      inner.governor = p.rideRatio === undefined ? governor : undefined;
      inner.renderer.setPixelRatio(p.rideRatio ?? deviceRatio);
      view()?.setPixelRatioForProbe?.(p.garageRatio);
    };
    enter(PHASES[0]!);
    const loop = (now: number) => {
      const p = PHASES[k]!;
      if (last) times.push(now - last);
      last = now;
      const v = view();
      const f = frame();
      if (p.garage && v && f) v.show(f, times.at(-1) ? times.at(-1)! / 1000 : 0.016);
      const left = p.seconds - (now - start) / 1000;
      box.textContent = `mesure-porte  (écran ${innerWidth}×${innerHeight}, ×${devicePixelRatio}, route ×${deviceRatio})\n${done.join('\n')}${done.length ? '\n' : ''}${p.label} : ${stats(times)}  [${Math.max(0, left).toFixed(0)} s]`;
      if (left <= 0) {
        done.push(`${p.label} : ${stats(times)}`);
        k++;
        if (k >= PHASES.length) {
          box.textContent = `mesure-porte  (écran ${innerWidth}×${innerHeight}, ×${devicePixelRatio}, route ×${deviceRatio})\n${done.join('\n')}\nterminé`;
          ride.setActive(false);
          return;
        }
        times = [];
        last = 0;
        start = now;
        enter(PHASES[k]!);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}
