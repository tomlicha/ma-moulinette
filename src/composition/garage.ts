import { HomeStyle } from '../app/home-style';
import { preloadGarageModels } from '../render/core/garage-preload';
import { setupHomeStyle } from '../ui/home/home-style-view';
import { figureOf } from '../domain/progress/wardrobe/saved';
import type { OpenSlot } from '../ui/home/trip-bar-view';
import type { Wiring } from './wiring';

/**
 * Le garage de l'accueil (docs/design/accueil-garage.md), ou l'ancien menu si le coureur le préfère. Le garage est chargé
 * à part (garage-kit.ts, puis la scène 3D), le lancement n'en porte que ce module ; en ancien menu, rien n'en est demandé.
 * La scène passe avant tout le reste de la 3D (`garageGate`). Vient après `whatsnew` (sa pastille porte l'enveloppe),
 * `account` (le compte se pose sur l'ordinateur) et `screens` (l'accueil et le routeur). Avant son arrivée, « Rouler »
 * part sans attendre.
 */
export function composeGarage(w: Wiring): void {
  const style = new HomeStyle(w.prefs);
  const show = setupHomeStyle(() => style.toggle());
  let asked = false;
  const apply = () => {
    show(style.classic);
    w.refreshRideBlock(); // le bouton « Rouler » de l'un ou de l'autre
    if (style.classic) return w.garageGate.open(); // personne n'attend le garage
    if (asked) return;
    asked = true;
    load(w, style);
  };
  style.onChange(apply); // la page d'abord, puis le garage libère ou refait sa scène (garage-kit.ts)
  apply();
}

function load(w: Wiring, style: HomeStyle): void {
  let asks = 0;
  // La scène (et three.js) se demande en même temps que son ensemble, pas après lui.
  void import('../render/garage/garage-view').catch(() => {}); // l'échec se dit dans garage-kit
  preloadGarageModels(document, figureOf(w.wardrobe.current())); // tout de suite : après three.js, la demande partait une seconde trop tard
  // La barre du bas n'attend pas la scène : une case touchée avant le garage s'ouvre à son arrivée (la dernière demandée).
  void import('./trip-bar').then((m) => {
    m.composeTripBar(w, () => style.classic, (slot, from) => {
      const ask = ++asks;
      void open.then((o) => ask === asks && o(slot, from));
    });
    w.refreshRideBlock();
  });
  const open: Promise<OpenSlot> = import('./garage-kit')
    .then((m) => m.composeGarageKit(w, style))
    .catch((e: unknown): OpenSlot => {
      w.garageGate.open();
      w.log(`garage : chargement impossible (${e instanceof Error ? e.message : String(e)})`);
      document.querySelector<HTMLElement>('[data-view="accueil"] .home')?.setAttribute('data-garage', 'failed');
      document.getElementById('garage-loading')?.setAttribute('hidden', '');
      // Sans lui : les séances ont leur panneau, les appareils leur écran, les parcours défilent.
      return (slot, from) => {
        if (slot === 'device') w.router.go('appareils');
        else if (slot === 'workout') w.homeWorkouts.open(from);
        else document.getElementById('home-course-next')?.click();
      };
    });
}
