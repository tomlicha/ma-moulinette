import { SoundSettings } from '../app/sound-settings';
import { Soundscape } from '../app/soundscape';
import { groundAt } from '../domain/sound/ground';
import { RideVoices } from '../infra/audio/ride-voices';
import { openAudioContext, WebAudioOutput } from '../infra/audio/web-audio-output';
import type { RideView } from '../render/ride-view';
import { setupSoundView } from '../ui/ride/sound-view';
import type { Wiring } from './wiring';

export function wireSound(w: Wiring): void {
  const settings = new SoundSettings(w.prefs);
  const output = new WebAudioOutput({ open: openAudioContext, voices: (ctx, out) => new RideVoices(ctx, out), log: w.log });
  const scape = new Soundscape(output, settings, () => w.router.current() === 'sortie' && document.visibilityState === 'visible');

  setupSoundView(settings, { toggled: (on) => scape.setOn(on), volume: (v) => scape.setVolume(v) });

  // Le navigateur ne laisse démarrer le son que dans un geste ; après une interruption (appel), il en redemande un.
  const unlock = () => {
    if (settings.on) output.unlock();
  };
  for (const gesture of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(gesture, unlock, { capture: true, passive: true });

  w.rideSession.on('tick', ({ snapshot: s }) =>
    scape.step({ speedMs: s.speedKmh / 3.6, draft: w.rideSession.draft, ground: groundAt(w.journey, s.distanceM, w.winter) }),
  );
  w.rideSession.on('paused', () => scape.silence());
  w.rideSession.on('stopped', () => scape.silence());
  // La course à pied se relit dix fois par seconde : sa session n'existe qu'à la première course, et le lancement ne porte rien pour le son.
  let running = false;
  setInterval(() => {
    const run = w.runLive()?.frame.snapshot;
    if (run) scape.step({ speedMs: run.speedKmh / 3.6, draft: 0, ground: groundAt(w.journey, run.distanceM, w.winter), onFoot: true });
    else if (running) scape.silence();
    running = !!run;
  }, 100);

  // Écran quitté ou page cachée : sans attendre le pas suivant, que le navigateur espace en arrière-plan.
  const leave = () => {
    if (w.router.current() !== 'sortie' || document.visibilityState !== 'visible') scape.silence();
  };
  addEventListener('hashchange', leave);
  document.addEventListener('visibilitychange', leave);

  const listen = (v: RideView) => {
    v.onTraffic = (riders) => scape.traffic(riders);
  };
  if (w.rideViews.view) listen(w.rideViews.view);
  w.rideViews.on('ready', listen);

  // Scénario tools/e2e/scenarios/son.cjs : ce qui sonne (`undefined` : silence), en développement seulement.
  if (import.meta.env.DEV) (globalThis as { __moulinetteSound?: () => unknown }).__moulinetteSound = () => ({ state: output.state, frame: scape.playing });
}
