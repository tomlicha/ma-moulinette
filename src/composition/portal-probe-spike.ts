// JETABLE (plan porte-sur-le-monde, tâche 1) : mesure du garage et de la route dessinés ensemble. À retirer.
import type { GarageFrame } from '../domain/garage/director';
import type { GarageView } from '../render/garage/garage-view';
import { whenPrepared } from '../app/view-prepared';
import type { Wiring } from './wiring';

export function portalProbeSpike(w: Wiring, view: () => GarageView | undefined, frame: () => GarageFrame | undefined): void {
  if (!new URLSearchParams(location.search).has('mesure-porte')) return;
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:8px;top:8px;z-index:5000;margin:0;padding:8px 10px;background:rgba(0,0,0,.75);color:#fff;font:13px/1.35 monospace;pointer-events:none;white-space:pre';
  box.textContent = 'mesure-porte : le monde se prépare…';
  document.body.append(box);
  void whenPrepared(w.rideViews).then(() => {
    const ride = w.rideViews.view;
    const sortie = document.querySelector<HTMLElement>('[data-view="sortie"]');
    if (!ride || !sortie) return void (box.textContent = 'mesure-porte : vue de la route absente');
    // La route sous l'accueil, son canevas seul.
    sortie.hidden = false;
    sortie.style.cssText = 'position:fixed;inset:0;z-index:0;pointer-events:none';
    for (const el of sortie.querySelectorAll<HTMLElement>(':scope > *')) if (!el.contains(document.getElementById('view'))) el.style.visibility = 'hidden';
    ride.setActive(true);
    const times: number[] = [];
    let last = 0;
    const start = performance.now();
    const loop = (now: number) => {
      if (last) times.push(now - last);
      last = now;
      const v = view();
      const f = frame();
      if (v && f) v.show(f, times.at(-1) ? times.at(-1)! / 1000 : 0.016); // le garage dessine à chaque image
      const s = [...times].sort((a, b) => a - b);
      const mean = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
      const p95 = s[Math.floor(s.length * 0.95)] ?? 0;
      const slow = times.filter((t) => t > 50).length;
      const left = Math.max(0, 20 - (now - start) / 1000);
      box.textContent = `mesure-porte (deux scènes)\nimages : ${times.length}\nmoyenne : ${mean.toFixed(1)} ms (${(1000 / mean).toFixed(0)} i/s)\n95e centile : ${p95.toFixed(1)} ms\n> 50 ms : ${slow}\n${left > 0 ? `reste ${left.toFixed(0)} s` : 'terminé'}`;
      if (left > 0) requestAnimationFrame(loop);
      else ride.setActive(false);
    };
    requestAnimationFrame(loop);
  });
}
