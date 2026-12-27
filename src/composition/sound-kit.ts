import { GarageScape } from '../app/garage-scape';
import { SoundSettings } from '../app/sound-settings';
import { Soundscape } from '../app/soundscape';
import type { GarageFrame } from '../domain/garage/director';
import type { GarageHeard } from '../domain/sound/garage-mix';
import { groundAt } from '../domain/sound/ground';
import { placeMix } from '../domain/sound/places';
import { GarageVoices } from '../infra/audio/garage-voices';
import { FreewheelVoice } from '../infra/audio/freewheel-voice';
import { PedalVoice } from '../infra/audio/pedal-voice';
import { fetchFreewheel, fetchGarage, fetchPedal, fetchPlace } from '../infra/audio/place-recordings';
import { PlaceVoices } from '../infra/audio/place-voices';
import { RideBus } from '../infra/audio/ride-bus';
import { RideVoices } from '../infra/audio/ride-voices';
import { TyreVoice } from '../infra/audio/tyre-voice';
import { openAudioContext, WebAudioOutput } from '../infra/audio/web-audio-output';
import type { RideView } from '../render/ride-view';
import { setupSoundView } from '../ui/ride/sound-view';
import type { Wiring } from './wiring';

/** Ce qu'il fait sur son vélo, au garage. */
function saddleOf(f: GarageFrame): GarageHeard['saddle'] {
  if (f.bike.on !== 'ridden') return undefined;
  if (f.act === 'straddle') return 'mounting';
  if (f.act === 'wait') return 'astride';
  return f.act === 'ride' ? 'riding' : undefined;
}

export function wireSound(w: Wiring): void {
  const settings = new SoundSettings(w.prefs);
  let places: PlaceVoices | undefined;
  let pedals: PedalVoice | undefined;
  let tyres: TyreVoice | undefined;
  const output = new WebAudioOutput({
    open: openAudioContext,
    voices: (ctx, out) => {
      const bus = new RideBus(ctx, out);
      const ride = new RideVoices(ctx, bus.input);
      const pedal = (pedals = new PedalVoice(ctx, bus.input, fetchPedal, w.log));
      const freewheel = new FreewheelVoice(ctx, bus.input, fetchFreewheel, w.log);
      const tyre = (tyres = new TyreVoice(ctx, bus.input));
      const land = (places = new PlaceVoices(ctx, bus.input, fetchPlace, w.log));
      const garage = new GarageVoices(ctx, out, fetchGarage, w.log);
      return {
        apply: (frame) => {
          bus.apply(frame);
          ride.apply(frame);
          pedal.apply(frame.ride);
          freewheel.apply(frame.ride);
          tyre.apply(frame.ride);
          land.apply(frame.places);
          garage.apply(frame.garage);
        },
      };
    },
    log: w.log,
  });
  const visible = () => document.visibilityState === 'visible';
  const garage = new GarageScape(output, {
    audible: () => settings.on && output.state !== undefined && visible(),
    setTimer: (cb, ms) => setTimeout(cb, ms),
    clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  });
  const scape = new Soundscape(
    {
      // La sortie sonne : le garage dont elle vient lui laisse la place, sans silence entre les deux.
      play: (frame) => {
        garage.handOver();
        output.play(frame);
      },
      hush: () => output.hush(),
      setVolume: (v) => output.setVolume(v),
    },
    settings,
    () => w.router.current() === 'sortie' && visible(),
  );

  setupSoundView(settings, {
    toggled: (on) => {
      scape.setOn(on);
      if (!on) garage.stop();
    },
    volume: (v) => scape.setVolume(v),
  });

  // Le navigateur ne laisse démarrer le son que dans un geste ; après une interruption (appel), il en redemande un.
  const unlock = () => {
    if (settings.on) output.unlock();
  };
  for (const gesture of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(gesture, unlock, { capture: true, passive: true });

  w.rideSession.on('tick', ({ snapshot: s, powerW }) =>
    // La cadence telle que le capteur la dit, absente sans capteur : les watts disent alors qu'il pédale.
    scape.step({ speedMs: s.speedKmh / 3.6, cadenceRpm: w.readings.liveCadenceRpm(), powerW, ground: groundAt(w.journey, s.distanceM, w.winter) }),
  );
  w.rideSession.on('paused', () => scape.silence());
  w.rideSession.on('stopped', () => scape.silence());
  // La course à pied se relit dix fois par seconde : sa session n'existe qu'à la première course, et le lancement ne porte rien pour le son.
  let running = false;
  setInterval(() => {
    const run = w.runLive()?.frame.snapshot;
    if (run) scape.step({ speedMs: run.speedKmh / 3.6, ground: groundAt(w.journey, run.distanceM, w.winter), onFoot: true });
    else if (running) scape.silence();
    running = !!run;
  }, 100);

  // Au garage : ce que l'image montre, et derrière la porte levée, l'endroit d'où l'on part.
  w.garageHeard = (f, seen) =>
    garage.frame({ lift: seen.lift, footfall: seen.footfall, x: f.x, unhooking: f.act === 'unhook', leaving: f.chase, saddle: saddleOf(f) }, () => {
      const road = seen.world ? w.rideViews.view : undefined;
      const distanceM = w.runLive()?.frame.snapshot.distanceM ?? (w.rideSession.active ? (w.rideSession.snapshot?.distanceM ?? 0) : 0);
      return road && placeMix(road.surroundingsAt(distanceM), groundAt(w.journey, distanceM, w.winter));
    });

  // Écran quitté ou page cachée : sans attendre le pas suivant, que le navigateur espace en arrière-plan.
  const leave = () => {
    const route = w.router.current();
    if (route !== 'sortie' || !visible()) scape.silence();
    if (!visible() || (route !== 'accueil' && !(route === 'sortie' && garage.out))) garage.stop();
  };
  addEventListener('hashchange', leave);
  document.addEventListener('visibilitychange', leave);

  const listen = (v: RideView) => {
    v.onTraffic = (riders) => scape.traffic(riders);
    v.onSurroundings = (around) => scape.surroundings(around);
  };
  if (w.rideViews.view) listen(w.rideViews.view);
  w.rideViews.on('ready', listen);

  // Scénarios tools/e2e/scenarios/{son,garage}.cjs : ce qui sonne (`undefined` : silence), en développement seulement.
  if (import.meta.env.DEV) (globalThis as { __moulinetteSound?: () => unknown }).__moulinetteSound = () => ({ state: output.state, frame: scape.playing, garage: garage.playing, places: places?.ready ?? [], pedal: pedals?.ready ?? false, tyre: tyres?.ready ?? false });
}
