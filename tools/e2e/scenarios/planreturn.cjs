'use strict';
// Renvoi d'une séance planifiée à sa plateforme, contre un serveur simulé et avec le trainer simulé : une séance TrainingPeaks
// importée, menée au bout, part seule et se pose sur la séance prévue (récapitulatif : « Réalisée sur TrainingPeaks ») ; une
// séance Final Surge arrêtée avant la fin attend un geste, un refus se réessaie ; une séance livrée (modèle) ne part nulle
// part. Le corps reçu par le serveur simulé est vérifié (FIT en base64, nom, jour, séance) ; la fidélité au vrai Worker est
// l'affaire des tests du serveur (src/server/trainingpeaks.test.ts, final-surge.test.ts).
const path = require('node:path');
const { ROOT, openPage, sleep, Steps, screenshot, activeProfile } = require('../lib.cjs');

const p2 = (n) => String(n).padStart(2, '0');
/** Jour local, comme l'application le calcule (le navigateur piloté est dans le fuseau de la machine). Lu à chaque essai : le module reste chargé d'un essai à l'autre. */
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;
};
const STEPS = [
  { kind: 'steady', durationS: 120, target: { kind: 'ftp', from: 0.6, to: 0.6 } },
  { kind: 'steady', durationS: 120, target: { kind: 'ftp', from: 0.9, to: 0.9 } },
];

/** Les tours du fichier FIT reçu (base64), relus avec le SDK de Garmin. */
async function fitLaps(base64) {
  const { Decoder, Stream } = await import('@garmin/fitsdk');
  return new Decoder(Stream.fromByteArray(Array.from(Buffer.from(base64, 'base64')))).read().messages.lapMesgs ?? [];
}

module.exports = async function planreturn({ browser, url }) {
  const TODAY = today();
  const { page, errors: pageErrors } = await openPage(browser, { viewport: { width: 1280, height: 800 } }, url);

  // Le serveur simulé : compte connecté, TrainingPeaks et Final Surge connectés, une séance chacun ; les renvois reçus.
  const server = { uploads: [], files: {}, refuseNext: { 'final-surge': 0 } };
  const json = (route, status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  await page.route('**/api/auth/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (name === 'me') return json(route, 200, { user: { id: 'u1', displayName: 'Testeur', nameConfirmed: true }, methods: { strava: true, dev: true } });
    return json(route, 200, {});
  });
  await page.route('**/api/integrations/**', (route) => {
    const req = route.request();
    const [, , , provider, name] = new URL(req.url()).pathname.split('/');
    // intervals.icu et Nolio ne sont pas reliés ici : ce scénario ne parle que des plateformes dont une séance est renvoyée une fois roulée.
    if (name === 'status') return json(route, 200, { configured: true, connected: provider !== 'intervals' && provider !== 'nolio' });
    if (name === 'workouts') {
      const tp = provider === 'trainingpeaks';
      return json(route, 200, {
        workouts: [{
          workout: { name: tp ? 'Seuil TP' : 'Tempo FS', steps: STEPS, messages: [], warnings: [] },
          source: { provider: tp ? 'trainingpeaks' : 'final-surge', workoutKey: tp ? '11' : 'k1', scheduledAt: TODAY },
        }],
        errors: [],
      });
    }
    if (name === 'activity') {
      const body = JSON.parse(req.postData() || '{}');
      server.files[provider] = body.fit ?? '';
      server.uploads.push({ provider, csrf: !!req.headers()['x-mamoulinette'], ...body, fit: body.fit?.length ?? 0, fitHead: (body.fit ?? '').slice(0, 8) });
      if (server.refuseNext[provider] > 0) {
        server.refuseNext[provider]--;
        return json(route, 409, { error: 'not_connected' });
      }
      return json(route, 200, { sent: true, attached: provider === 'trainingpeaks' && !!body.workoutKey });
    }
    return json(route, 404, {});
  });
  await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
  await page.reload();
  // Le trainer simulé pédale toujours : sans un geste, le bilan d'une séance menée au bout se refermerait (scénario `finish`).
  // Ici on le lit : on le touche dès qu'il s'ouvre, comme un cycliste qui veut s'en servir.
  await page.evaluate(() => {
    const dialog = document.getElementById('recap');
    new MutationObserver(() => {
      if (dialog.open) dialog.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    }).observe(dialog, { attributes: true, attributeFilter: ['open'] });
  });

  const click = (id) => page.evaluate((id) => document.getElementById(id)?.click(), id);
  const text = (id) => page.evaluate((id) => document.getElementById(id)?.textContent?.trim() ?? null, id);
  const snapshot = (label) =>
    page.evaluate((label) => {
      const pill = document.querySelector('#recap [data-r="plan"]');
      const r = pill?.getBoundingClientRect();
      let library = [];
      try {
        library = JSON.parse(localStorage.getItem('mamoulinette.workouts') || '[]');
      } catch {
        /* bibliothèque illisible : compte zéro */
      }
      return {
        label,
        recapOpen: document.getElementById('recap')?.open ?? null,
        eyebrow: document.querySelector('#recap [data-r="eyebrow"]')?.textContent ?? null,
        pillHidden: pill?.hidden ?? null,
        pillKind: pill?.dataset.kind ?? null,
        pillText: pill?.textContent.trim() ?? null,
        pillDisabled: pill?.disabled ?? null,
        // La pastille doit être entière dans la fenêtre et assez grande pour le doigt.
        pillVisible: !!r && r.width > 40 && r.height >= 30 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        pillSize: r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null,
        imported: library.filter((w) => w.source).map((w) => `${w.source.provider}:${w.id}`).sort(),
      };
    }, label);
  const s = new Steps(snapshot);
  const waitFor = async (fn, ms = 10000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await fn()) return true;
      await sleep(150);
    }
    return false;
  };
  const waitRecording = (seconds) => waitFor(async () => Number(/\((\d+) s/.exec((await text('export-fit')) ?? '')?.[1] ?? 0) >= seconds, 30000);
  // Le runner mac de la CI est le plus lent (438 s pour ce scénario, aucune image en 15 s sous le bilan) : la requête arrive au
  // serveur simulé en quelques secondes, mais la page met bien plus longtemps à traiter la réponse. Attente large pour la pastille.
  const PILL_MS = 90_000;
  const pillKind = () => page.evaluate(() => document.querySelector('#recap [data-r="plan"]')?.dataset.kind);
  /** Touche la pastille comme un cycliste ; si elle n'est pas là, l'échec le dit avec l'état de l'écran au lieu de planter. */
  const tapPill = async (why) => {
    const pill = page.locator('#recap [data-r="plan"]');
    if (!(await pill.isVisible())) return s.fail(`${why} : pastille absente (${JSON.stringify(await snapshot(why))})`);
    // Sans GPU, le flou du bilan posé sur la scène 3D ne laisse passer qu'une image toutes les 5 s environ (mesuré) : un clic de
    // Playwright, qui attend des images, n'aboutit pas. Comme les scénarios `recap` et `app`, on clique dans la page, une fois
    // vérifié par l'instantané que la pastille est visible, entière et active.
    const snap = await snapshot(why);
    if (!snap.pillVisible || snap.pillDisabled) return s.fail(`${why} : pastille pas touchable (${JSON.stringify(snap)})`);
    await page.evaluate(() => document.querySelector('#recap [data-r="plan"]').click());
  };
  /** Capture jointe aux traces (`.e2e/planreturn-<profil>-<nom>.png`), pour juger la pastille dans l'en-tête. */
  const capture = (name) => screenshot(page, path.join(ROOT, '.e2e', `planreturn-${activeProfile()?.name ?? 'defaut'}-${name}.png`));
  const closeRecap = () => page.evaluate(() => document.getElementById('recap')?.close());
  /** Choisit la séance sur l'accueil, la démarre, puis rejoint la Sortie (où s'ouvre le récapitulatif). */
  const rideWorkout = async (key) => {
    await page.evaluate(() => (location.hash = '#accueil'));
    await sleep(300);
    await page.evaluate((key) => document.querySelector(`[data-wo="${key}"]`)?.click(), key);
    await sleep(300);
    await click('wo-start');
    await sleep(500);
    await page.evaluate(() => (location.hash = '#sortie'));
    await sleep(300);
  };
  const libKey = async (provider) => (await snapshot('clé')).imported.find((x) => x.startsWith(`${provider}:`))?.replace(`${provider}:`, 'lib:');

  try {
    // Les deux séances arrivent de leur plateforme à l'ouverture (compte connecté, plateformes connectées).
    await waitFor(async () => (await snapshot('import')).imported.length === 2, 20000);
    await s.mark('séances importées', { imported: (x) => x.length === 2 });
    const tpKey = await libKey('trainingpeaks');
    const fsKey = await libKey('final-surge');

    await click('connect-sim');
    await waitFor(async () => (await text('state')) === 'Connecté');

    // 1. TrainingPeaks, menée au bout : la sortie part seule et se pose sur la séance prévue (roulée le jour prévu).
    await rideWorkout(tpKey);
    await waitRecording(4);
    await click('wo-skip');
    await waitRecording(8); // quelques secondes dans le second palier, qui fait son propre tour
    await click('wo-skip');
    // Deux repères distincts : la requête partie seule (l'application), puis la pastille à jour (la page).
    if (!(await waitFor(async () => server.uploads.some((u) => u.provider === 'trainingpeaks'), 60_000))) s.fail('TrainingPeaks : rien n’est parti en 60 s');
    await waitFor(async () => (await pillKind()) === 'sent', PILL_MS);
    // Après une séance menée au bout, le récapitulatif ne s'ouvre qu'au bout de 4 s (passage sous la porte d'arrivée).
    await waitFor(async () => (await snapshot('bilan')).recapOpen === true, PILL_MS);
    await s.mark('TrainingPeaks : séance menée au bout', {
      recapOpen: true, eyebrow: 'Séance terminée', pillHidden: false, pillKind: 'sent', pillText: 'Réalisée sur TrainingPeaks', pillDisabled: true, pillVisible: true,
    });
    await capture('realisee');
    // Menée au bout, la séance planifiée est rangée dans l'archive ; le récapitulatif permet d'annuler.
    const archived = () => page.evaluate((id) => JSON.parse(localStorage.getItem('mamoulinette.workouts') || '[]').find((w) => `lib:${w.id}` === id)?.progress?.doneOn ?? null, tpKey);
    const archText = () => page.evaluate(() => document.querySelector('#recap [data-r="arch"]')?.textContent ?? null);
    if ((await archived()) !== TODAY) s.fail(`TrainingPeaks : séance non archivée (${await archived()})`);
    if ((await archText()) !== '✓ Archivée · Annuler') s.fail(`récapitulatif : rangement annoncé ${JSON.stringify(await archText())}`);
    await page.evaluate(() => document.querySelector('#recap [data-r="arch"]').click());
    await sleep(300);
    if ((await archived()) !== null) s.fail('« Annuler » n’a pas remis la séance à faire');
    const tp = server.uploads.filter((u) => u.provider === 'trainingpeaks');
    if (tp.length !== 1) s.fail(`TrainingPeaks : ${tp.length} renvoi(s) reçu(s), attendu 1`);
    else {
      const u = tp[0];
      if (u.workoutKey !== '11' || u.workoutDay !== TODAY) s.fail(`TrainingPeaks : séance ${u.workoutKey} le ${u.workoutDay}, attendu 11 le ${TODAY}`);
      if (!/^ma-moulinette-\d{8}-\d{4}\.fit$/.test(u.fileName ?? '')) s.fail(`TrainingPeaks : nom de fichier ${JSON.stringify(u.fileName)}`);
      // Un FIT commence par son en-tête de 14 octets (taille 14 = « Dg » en base64).
      if (u.fit < 100 || !u.fitHead.startsWith('Dg')) s.fail(`TrainingPeaks : fichier FIT de ${u.fit} caractères commençant par ${JSON.stringify(u.fitHead)}`);
      if (!u.csrf) s.fail('TrainingPeaks : renvoi sans l’en-tête anti-CSRF');
      const laps = await fitLaps(server.files.trainingpeaks);
      if (laps.length !== STEPS.length) s.fail(`TrainingPeaks : ${laps.length} tour(s) dans le fichier, attendu un par palier (${STEPS.length})`);
    }
    await closeRecap();

    // 2. Final Surge, arrêtée avant la fin : rien ne part tant que le cycliste ne le demande.
    await rideWorkout(fsKey);
    await waitRecording(4);
    await click('ride-toggle');
    // Le simulateur pédale sans fin : sur une page lente, un trou de mesure puis 5 s de pédalage fermeraient le bilan (reprise).
    // Trainer débranché, le bilan reste ouvert le temps des gestes.
    await click('disconnect');
    await waitFor(async () => (await pillKind()) === 'offer', PILL_MS);
    await s.mark('Final Surge : séance arrêtée avant la fin', {
      recapOpen: true, pillHidden: false, pillKind: 'offer', pillText: 'Envoyer à Final Surge', pillDisabled: false, pillVisible: true,
    });
    if (server.uploads.some((u) => u.provider === 'final-surge')) s.fail('Final Surge : la sortie est partie sans geste');

    // Un refus (compte déconnecté entre-temps) laisse réessayer ; le second essai passe.
    server.refuseNext['final-surge'] = 1;
    await tapPill('envoi proposé');
    await waitFor(async () => (await pillKind()) === 'error', PILL_MS);
    await capture('reessayer');
    await s.mark('Final Surge : refus', { pillKind: 'error', pillText: 'Réessayer l’envoi à Final Surge', pillDisabled: false, pillVisible: true });
    await tapPill('nouvel essai');
    await waitFor(async () => (await pillKind()) === 'sent', PILL_MS);
    await s.mark('Final Surge : envoyée au second essai', { pillKind: 'sent', pillText: 'Envoyée à Final Surge', pillDisabled: true, pillVisible: true });
    const fs = server.uploads.filter((u) => u.provider === 'final-surge');
    if (fs.length !== 2) s.fail(`Final Surge : ${fs.length} renvoi(s) reçu(s), attendu 2 (refusé puis accepté)`);
    await closeRecap();

    // 3. Une séance livrée (modèle) ne vient d'aucune plateforme : pas de pastille, rien n'est renvoyé.
    await click('connect-sim');
    await waitFor(async () => (await text('state')) === 'Connecté');
    const before = server.uploads.length;
    await rideWorkout('sample:sweet-spot'); // la séance relance la sortie, arrêtée en 2
    await waitRecording(4);
    await click('ride-toggle');
    await click('disconnect');
    await waitFor(async () => (await snapshot('modèle')).recapOpen === true);
    await sleep(800);
    await s.mark('séance livrée arrêtée', { recapOpen: true, pillHidden: true });
    if (server.uploads.length !== before) s.fail('une séance livrée a été renvoyée à une plateforme');
  } finally {
    await page.context().close();
  }

  // Le refus 409 est voulu : le navigateur le note en erreur de ressource.
  const errors = pageErrors.filter((e) => !/Failed to load resource: the server responded with a status of 409/.test(e));
  const failures = [...s.failures];
  if (errors.length) failures.push(`erreurs de la page : ${errors.join(' | ')}`);
  return { trace: { errors, steps: s.list, uploads: server.uploads}, failures };
};
