'use strict';
// Le son de la route sans rouler : rend hors ligne une sortie type (docs/superpowers/specs/2026-12-24-environnement-sonore-design.md)
// avec le vrai code de l'application, l'écrit en WAV et mesure chaque passage au volume par défaut. L'oreille juge, les
// chiffres gardent les proportions d'un réglage à l'autre.
//   npx vite --port 5199 &   puis   node tools/audio/preview.cjs [sortie.wav] [http://localhost:5199/] [route|lieux|garage]
const fs = require('node:fs');
const { chromium } = require('playwright');

const out = process.argv[2] ?? '.e2e/son.wav';
const url = process.argv[3] ?? 'http://localhost:5199/';
const what = process.argv[4] ?? 'route';

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    // Une page vide de la même origine : seuls les modules du son se chargent.
    await page.route('**/ecoute', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(new URL('ecoute', url).href);
    const { base64, report } = await page.evaluate(render, what);
    fs.mkdirSync(require('node:path').dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(base64, 'base64'));
    console.table(report);
    console.log(out);
  } finally {
    await browser.close();
  }
})();

/** Joué dans la page. */
async function render(what) {
  const { RideVoices } = await import('/src/infra/audio/ride-voices.ts');
  const { createLimiter } = await import('/src/infra/audio/limiter.ts');
  const { rideMix } = await import('/src/domain/sound/ride-mix.ts');
  const { PedalVoice } = await import('/src/infra/audio/pedal-voice.ts');
  const { PlaceVoices } = await import('/src/infra/audio/place-voices.ts');
  const { FreewheelVoice } = await import('/src/infra/audio/freewheel-voice.ts');
  const { TyreVoice } = await import('/src/infra/audio/tyre-voice.ts');
  const { fetchFreewheel, fetchPedal, fetchPlace } = await import('/src/infra/audio/place-recordings.ts');
  const { PLACES, placeMix } = await import('/src/domain/sound/places.ts');
  const { Passers } = await import('/src/domain/sound/passers.ts');
  const { DEFAULT_VOLUME } = await import('/src/app/sound-settings.ts');
  const RATE = 44100;
  // [nom, durée (s), vitesse à la fin (km/h), sol, pédale (0 : roue libre), coureurs : { de, à (m), gauche (m), relatif (m/s) }, alentours]
  const road = [
    ['élan jusqu’à 30 km/h', 8, 30, 'asphalt', 1],
    ['30 km/h, seul', 6, 30, 'asphalt', 1],
    ['un coureur double', 14, 30, 'asphalt', 1, [{ from: -17, left: 1.2, rel: 2.4 }]],
    ['à côté d’un coureur', 5, 30, 'asphalt', 1, [{ from: 1, left: 1, rel: 0 }]],
    ['on en double un autre', 12, 30, 'asphalt', 1, [{ from: 17, left: -1.2, rel: -2.8 }]],
    ['route de campagne', 6, 30, 'rough', 1],
    ['pavés', 6, 28, 'cobbles', 1],
    ['piste en béton', 5, 40, 'concrete', 1],
    ['route déneigée', 5, 30, 'snowy', 1],
    ['descente à 65 km/h, roue libre', 9, 65, 'asphalt', 0],
    ['quelqu’un en face', 5, 65, 'asphalt', 1, [{ from: 60, left: 3.2, rel: -25 }]],
    ['dans une roue à 40', 7, 40, 'asphalt', 1, [{ from: 1.8, left: 0, rel: 0 }]],
    ['arrêt', 6, 0, 'asphalt', 0],
  ];
  const field = { trees: 0, city: 0, water: 0, waterPan: 0, winter: 0, night: false };
  const forest = { ...field, trees: 1 };
  // Moins d'une minute : un lieu quitté depuis plus longtemps rend sa mémoire (`PlaceVoices`).
  const places = [
    ['dans les prés', 5, 30, 'asphalt', 1, [], field],
    ['forêt, arrêté', 9, 0, 'asphalt', 1, [], forest],
    ['forêt, 30 km/h', 9, 30, 'asphalt', 1, [], forest],
    ['lac à gauche', 10, 30, 'asphalt', 1, [], { ...field, water: 0.8, waterPan: -0.6 }],
    ['ville', 11, 30, 'asphalt', 1, [], { ...field, city: 1 }],
    ['forêt sous la neige', 10, 25, 'snowy', 1, [], { ...forest, winter: 1 }],
  ];
  if (what === 'garage') return garage();
  const parts = what === 'lieux' ? places : road;
  const total = parts.reduce((a, p) => a + p[1], 0) + 1;
  const { ctx, master } = open(total);
  const { RideBus } = await import('/src/infra/audio/ride-bus.ts');
  const bus = new RideBus(ctx, master);
  bus.apply({}, 0);
  const voices = new RideVoices(ctx, bus.input);
  const pedal = new PedalVoice(ctx, bus.input, fetchPedal, console.log);
  await pedal.load();
  const freewheel = new FreewheelVoice(ctx, bus.input, fetchFreewheel, console.log);
  await freewheel.load();
  const tyre = new TyreVoice(ctx, bus.input);
  const land = new PlaceVoices(ctx, bus.input, fetchPlace, console.log);
  if (what === 'lieux') await Promise.all(PLACES.map((p) => land.load(p)));
  const passers = new Passers();
  const spans = [];
  let t = 0;
  let kmh = 0;
  for (const [name, dur, to, ground, pedals, riders = [], around] of parts) {
    const from = kmh;
    for (let i = 0; i < Math.round(dur * 10); i++) {
      const u = i / 10;
      kmh = from + (to - from) * Math.min(1, u / (dur * 0.7));
      const speedMs = kmh / 3.6;
      const heard = riders.map((r, k) => ({ slot: k + spans.length * 10, aheadM: r.from + r.rel * u, leftM: r.left, speedMs: Math.abs(speedMs + r.rel), relativeMs: r.rel }));
      const ride = rideMix({ speedMs, cadenceRpm: pedals ? 85 : 0, ground });
      voices.apply({ ride, passers: passers.update(heard) }, t + u);
      pedal.apply(ride, t + u);
      freewheel.apply(ride, t + u);
      tyre.apply(ride, t + u);
      land.apply(placeMix(around, ground), t + u);
    }
    kmh = to;
    spans.push([name, t, t + dur]);
    t += dur;
  }
  return finish(ctx, spans);

  /** Le garage : le vrai metteur en scène et la vraie porte, 25 images par seconde ; les pas comptés sur la distance. */
  async function garage() {
    const { GarageVoices } = await import('/src/infra/audio/garage-voices.ts');
    const { fetchGarage } = await import('/src/infra/audio/place-recordings.ts');
    const { GarageEar } = await import('/src/domain/sound/garage-mix.ts');
    const { fainter } = await import('/src/domain/sound/places.ts');
    const { GarageDirector } = await import('/src/domain/garage/director.ts');
    const { Doorway } = await import('/src/render/garage/garage-doorway.ts');
    const { ctx, master } = open(36);
    const land = new PlaceVoices(ctx, master, fetchPlace, console.log);
    const voices = new GarageVoices(ctx, master, fetchGarage, console.log);
    await Promise.all([voices.load(), ...PLACES.map((p) => land.load(p))]);
    const director = new GarageDirector();
    const door = new Doorway();
    door.shut();
    const ear = new GarageEar();
    const spans = [];
    // [nom, durée (s), ce qui le lance]
    const acts = [
      ['porte baissée, rien ne bouge', 1, () => {}],
      ['la porte se lève, le dehors entre', 5, () => door.setPortal('open')],
      ['il va à la penderie et revient', 9, () => director.visit('wardrobe', false)],
      ['la porte descend et remonte', 4, () => door.setPortal('closed')],
      ['il décroche le vélo et va à la porte', 9, () => director.depart('bike')],
      ['il sort', 7, () => director.go()],
    ];
    let t = 0;
    let far = 0;
    for (const [name, dur, start] of acts) {
      start();
      for (let i = 0; i < dur * 25; i++) {
        if (name.startsWith('la porte descend') && i === 50) door.setPortal('open');
        door.step(1 / 25);
        const f = director.update(1 / 25);
        const before = far;
        if (f.bike.on !== 'ridden') far += f.speed / 25;
        const footfall = Math.floor(far / 0.62) > Math.floor(before / 0.62) ? 1 : 0;
        const mix = ear.hear({ lift: door.lift, footfall, x: f.x, unhooking: f.act === 'unhook', leaving: f.chase, saddle: f.bike.on !== 'ridden' ? undefined : f.act === 'straddle' ? 'mounting' : f.act === 'wait' ? 'astride' : f.act === 'ride' ? 'riding' : undefined });
        voices.apply(mix, t + i / 25);
        land.apply(fainter(placeMix(forest, 'asphalt'), mix.outside), t + i / 25);
      }
      spans.push([name, t, t + dur]);
      t += dur;
    }
    return finish(ctx, spans);
  }

  /** Le contexte hors ligne et la sortie de l'application, au volume par défaut. */
  function open(seconds) {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
    const master = ctx.createGain();
    master.gain.value = DEFAULT_VOLUME ** 2;
    const limiter = createLimiter(ctx);
    master.connect(limiter.input);
    limiter.output.connect(ctx.destination);
    return { ctx, master };
  }

  /** Rend, mesure chaque passage et écrit le WAV. */
  async function finish(ctx, spans) {
    const audio = await ctx.startRendering();
    const [L, R] = [audio.getChannelData(0), audio.getChannelData(1)];
    const db = (v) => (v > 0 ? Math.round(200 * Math.log10(v)) / 10 : -Infinity);
    /** Fenêtres de 100 ms : le passage le plus fort dit ce qu'un coureur ajoute. */
    const report = spans.map(([name, a, b]) => {
      let peak = 0;
      let loudest = { rms: 0, at: 0, side: 0 };
      let sum = 0;
      let n = 0;
      const w = RATE / 10;
      for (let s = Math.floor(a * RATE); s + w <= b * RATE; s += w) {
        let [l, r] = [0, 0];
        for (let i = s; i < s + w; i++) {
          l += L[i] ** 2;
          r += R[i] ** 2;
          peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
        }
        const rms = Math.sqrt((l + r) / 2 / w);
        if (rms > loudest.rms) loudest = { rms, at: s / RATE, side: 10 * Math.log10(r / l) };
        sum += l + r;
        n += 2 * w;
      }
      return { passage: name, 'début (s)': a, 'moyen (dB)': db(Math.sqrt(sum / n)), 'plus fort (dB)': db(loudest.rms), 'à (s)': Math.round(loudest.at * 10) / 10, 'droite − gauche (dB)': Math.round(loudest.side * 10) / 10, crête: Math.round(peak * 100) / 100 };
    });
    // WAV 16 bits stéréo.
    const v = new DataView(new ArrayBuffer(44 + L.length * 4));
    const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    text(0, 'RIFF'); v.setUint32(4, 36 + L.length * 4, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 4, true);
    v.setUint16(32, 4, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, L.length * 4, true);
    for (let i = 0; i < L.length; i++) {
      v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true);
      v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true);
    }
    const blob = new Blob([v.buffer]);
    const dataUrl = await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); });
    return { base64: dataUrl.split(',')[1], report };
  }
}
