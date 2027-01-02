import { decimalMark, locale, tr, trn } from '../../shared/i18n/tr';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './recap.css';
import { COUNTDOWN_S, RecapSender, type SendState } from '../../app/recap-sender';
import { RideCarryOn } from '../../app/ride-carry-on';
import { carryOnText } from './carry-on-text';
import type { StravaOutcome, StravaReadiness } from '../../app/ride-export';
import type { ArchiveState } from '../../app/plan-progress';
import type { PlanReturnState } from '../../app/plan-return';
import { LOG_PLATFORM_LABEL, type LogPlatformId } from '../../domain/workout/log-platforms';
import { PROVIDER_LABEL } from '../../infra/net/activity-upload';
import { formatDuration } from '../shared/duration';
import { isRunSummary, PACE_ZONE_IDS, POWER_ZONES, type AnyRecapSummary, type RecapSummary, type RunRecapSummary } from './recap-model';
import { zoneOf } from '../../domain/workout/profile';
import { formatPace } from '../../domain/run/pace';
import { paceZoneOf } from '../../domain/run/pace-zones';
import type { CalibrationSheet } from './recap-calibration';

/**
 * Écran récapitulatif de fin de sortie (docs/design/recap.md) : une boîte de dialogue modale posée sur l'écran Sortie.
 * Grand écran : carte « Ligne d'arrivée » sur la scène floutée. Téléphone couché : « Bilan » plein écran.
 * Si Strava est connecté, l'envoi part seul au bout du compte à rebours, qui attend que le cycliste ne pédale plus ;
 * « Continuer » l'annule, la sortie partira entière plus tard. L'envoi, son compte
 * à rebours et ses essais sont dans app/recap-sender.ts : cet écran affiche ses états et lui signale les gestes.
 */

export interface RecapContent {
  /** Sortie à vélo, ou course à pied (`sport: 'run'`) : l'écran montre alors l'allure, les pas et les zones d'allure. */
  summary: AnyRecapSummary;
  /** « Séance terminée », « Sortie terminée » ou « Course terminée ». */
  eyebrow: string;
  title: string;
  /** Lieu de la sortie (nom du parcours), avant la date. */
  place: string;
  startMs: number;
  defaultName: string;
  strava: StravaReadiness;
  /** Les carnets reliés (intervals.icu, Nolio) : la sortie y part aussi, avec Strava ou sans lui. */
  platforms?: LogPlatformId[];
  /** La suite d'une sortie déjà envoyée : elle ne part que sur un geste. */
  followUp?: boolean;
  /** La sortie roule encore : « Continuer à rouler » ; sinon « Reprendre la sortie ». */
  rideRunning: boolean;
  /** La séance qui finit était celle d'un groupe : on en sort, chacun continue seul. */
  afterGroup?: boolean;
}

/** Ce que rend l'étalonnage de fin de course : la course corrigée et le coefficient retenu, ou ce qui l'empêche. */
export type RecapCalibration = { ok: true; summary: RunRecapSummary; factor: number } | { ok: false; message: string };

export interface RecapActions {
  send(name: string): Promise<StravaOutcome>;
  /** Le cycliste pédale en ce moment. */
  pedaling(): boolean;
  downloadFit(): void;
  /** Télécharge le FIT et ouvre la page d'import de Garmin Connect (app/garmin-export.ts). */
  exportGarmin(): void;
  /** Le récapitulatif est fermé par « Continuer » ou Échap. */
  onContinue(): void;
  /** Étalonnage de fin de course : la distance réellement courue, en km (docs/design/course-a-pied.md). */
  calibrate(distanceKm: number): Promise<RecapCalibration>;
  /** « Terminer » : arrêter la sortie et revenir à l'accueil. */
  onFinish(): void;
  /** Le récapitulatif s'est fermé parce qu'on pédale : à dire sur la route. */
  onCarriedOn(message: string): void;
  /** Rien ne doit partir tout seul pour l'instant : voir `RecapSender`. */
  held?(): boolean;
  /** Envoyer (ou renvoyer) la sortie à la plateforme de la séance planifiée. */
  sendToPlan(): void;
  /** Annuler le rangement de la séance planifiée dans l'archive, ou l'archiver quand même. */
  toggleArchive(): void;
}

/** Ce que dit la pastille du renvoi à la plateforme de la séance, et si elle attend un geste. */
function planLabel(s: PlanReturnState): { text: string; icon: string; title: string; enabled: boolean } | undefined {
  if (s.kind === 'none') return undefined;
  const name = PROVIDER_LABEL[s.provider];
  switch (s.kind) {
    case 'offer':
      return { text: tr('Envoyer à {name}', { name }), icon: ICON.upload, title: tr('Envoyer cette sortie à {name}', { name }), enabled: true };
    case 'sending':
      return { text: tr('Envoi à {name}…', { name }), icon: ICON.upload, title: '', enabled: false };
    case 'sent':
      return s.attached
        ? { text: tr('Réalisée sur {name}', { name }), icon: ICON.check, title: tr('La séance prévue sur {name} porte maintenant cette sortie', { name }), enabled: false }
        : { text: tr('Envoyée à {name}', { name }), icon: ICON.check, title: tr('Sortie envoyée à {name}', { name }), enabled: false };
    case 'error':
      return { text: tr('Réessayer l’envoi à {name}', { name }), icon: ICON.warn, title: s.message, enabled: true };
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const CHART_W = 1000;
const CHART_H = 200;

const ICON = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7 9l5-5 5 5M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3"/></svg>',
  ride: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l2 7h-6M13 5h3"/></svg>',
  run: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="14.5" cy="4.5" r="2"/><path d="M8 21l3-5 3 2v4M6 12l3-3 4 1 2 4 3 1M11 16l2-6"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14L20 4M14 4h6v6M19 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1h5"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 16.5v.5M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/></svg>',
};

// Libellé et unité portent leur propre repère (`<clé>Lab`, `<clé>Unit`) : une course les change (allure, pas…).
const stat = (key: string, label: string, unit = '') =>
  `<div class="rc-stat"><span class="rc-lab" data-r="${key}Lab">${label}</span><span class="rc-num"><span data-r="${key}">–</span><span class="rc-unit" data-r="${key}Unit">${unit}</span></span></div>`;
const tile = (key: string, label: string, unit = '') =>
  `<div class="rc-tile"><span class="rc-lab" data-r="${key}Lab">${label}</span><span class="rc-num"><span data-r="${key}">–</span><span class="rc-unit" data-r="${key}Unit">${unit}</span></span></div>`;

/** Libellés et unités des chiffres, à vélo et en course : [clé, libellé, unité]. */
const LABELS: Record<'bike' | 'run', [string, string, string][]> = {
  bike: [
    ['avgPower', tr('Puissance moy.'), 'W'], ['tss', tr('Charge (TSS)'), ''],
    ['tAvg', tr('P moy.'), 'W'], ['tNp', 'NP', 'W'], ['tTss', 'TSS', ''], ['tIf', 'IF', ''], ['tKj', tr('Travail'), 'kJ'], ['tCad', tr('Cadence'), ''],
  ],
  run: [
    ['avgPower', tr('Allure moy.'), '/km'], ['tss', tr('Dénivelé'), 'm'],
    ['tAvg', tr('Allure'), '/km'], ['tNp', tr('Vitesse'), 'km/h'], ['tTss', tr('Cadence'), tr('pas/min')], ['tIf', tr('Pas'), ''], ['tKj', tr('Énergie'), 'kcal'], ['tCad', tr('Puissance'), 'W'],
  ],
};

// Gabarit statique : aucune donnée de l'utilisateur ici (nom de séance compris), tout passe ensuite par textContent.
const TEMPLATE = `
<div class="rc-card" data-r="card">
  <header class="rc-head">
    <div class="rc-titles">
      <p class="rc-eyebrow">${ICON.check}<span data-r="eyebrow"></span></p>
      <h2 id="rc-title"><span class="rc-kicker">${tr('Bilan')}</span><span data-r="title"></span></h2>
      <p class="rc-when" data-r="when"></p>
    </div>
    <button type="button" class="rc-plan" data-r="plan" hidden><span class="rc-plan-icon" data-r="planIcon"></span><span data-r="planText"></span></button>
    <button type="button" class="rc-plan rc-arch" data-r="arch" hidden></button>
    <span class="rc-chip" data-r="chip" hidden></span>
    <p class="rc-meta" data-r="meta"></p>
  </header>

  <div class="rc-big">
    ${stat('duration', tr('Durée'))}
    ${stat('distance', tr('Distance'), 'km')}
    ${stat('avgPower', tr('Puissance moy.'), 'W')}
    ${stat('tss', tr('Charge (TSS)'))}
  </div>
  <p class="rc-more" data-r="more"></p>

  <figure class="rc-chart">
    <svg data-r="chart" viewBox="0 0 ${CHART_W} ${CHART_H}" preserveAspectRatio="none" role="img"></svg>
    <figcaption class="rc-axis"><span>0:00</span><span class="rc-legend" data-r="legend"></span><span data-r="end"></span></figcaption>
    <div class="rc-zbar" data-r="zbar" aria-hidden="true"></div>
    <p class="rc-zlegend" data-r="zlegend"></p>
    <p class="rc-carry" data-r="carry" hidden><span data-r="carryText" role="status"></span> <span data-r="carrySecs" aria-hidden="true"></span></p>
  </figure>

  <div class="rc-grid">
    ${tile('tAvg', tr('P moy.'), 'W')}
    ${tile('tNp', 'NP', 'W')}
    ${tile('tTss', 'TSS')}
    ${tile('tIf', 'IF')}
    ${tile('tKj', tr('Travail'), 'kJ')}
    ${tile('tCad', tr('Cadence'))}
    ${tile('tHr', tr('FC moy.'))}
    ${tile('tHrMax', tr('FC max'))}
    <div class="rc-tile rc-tile-last" data-r="lastTile"></div>
  </div>

  <footer class="rc-actions" data-r="actions">
    <div class="rc-status" data-r="status" role="status">
      <span class="rc-badge" data-r="badge"></span>
      <span class="rc-status-text"><b data-r="statusTitle"></b><span data-r="statusSub"></span></span>
    </div>
    <button type="button" class="rc-send" data-r="send">
      ${ICON.upload}<span data-r="sendLabel"></span>
      <span class="rc-count" data-r="count"><span class="rc-count-long" data-r="countLong">${tr('envoi seul dans')} <span data-r="secs"></span> s</span><span class="rc-count-long" data-r="waitLong" hidden>${tr('envoi à l’arrêt')}</span><span class="rc-count-short"><span data-r="secs2"></span> s</span></span>
      <span class="rc-drain" data-r="drain" aria-hidden="true"></span>
    </button>
    <a class="rc-ghost rc-view" data-r="view" hidden href="https://www.strava.com/athlete/training" target="_blank" rel="noopener">${ICON.out}<span>View on Strava</span></a>
    <button type="button" class="rc-ghost rc-continue" data-r="continue">${ICON.ride}<span data-r="continueLabel">${tr('Continuer à rouler')}</span></button>
    <div class="rc-bottom">
      <div class="rc-name" data-r="nameRow">
        <label for="rc-name">${tr('Nom')}</label>
        <input id="rc-name" type="text" maxlength="200" autocomplete="off" spellcheck="false" data-r="name" />
      </div>
      <div class="rc-tools">
        <button type="button" class="rc-link" data-r="calibOpen" hidden>${tr('Étalonner')}</button>
        <button type="button" class="rc-link" data-r="skip">${tr('Ne pas envoyer')}</button>
        <button type="button" class="rc-link" data-r="finish"><span>${tr('Terminer')}<span class="rc-long">${tr(', retour à l’accueil')}</span></span></button>
        <button type="button" class="rc-link rc-fit" data-r="fit">${ICON.download}<span>FIT</span></button>
        <button type="button" class="rc-link rc-fit rc-garmin" data-r="garmin" title="${tr('Télécharge le fichier FIT et ouvre la page d’import de Garmin Connect')}">${ICON.out}<span>Garmin</span></button>
      </div>
    </div>
  </footer>

  <aside class="rc-prog" data-r="progress" aria-label="${tr('Points de la sortie')}" hidden></aside>
</div>`;

const fmtNum = (x: number | undefined, digits = 0) =>
  x === undefined ? '–' : x.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const fmtClock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

/** « Strava », « Strava et Nolio », « Strava, intervals.icu et Nolio ». */
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')}${tr(' et ')}${names.at(-1)}` : names[0] ?? '');

export function setupRecap(dialog: HTMLDialogElement, actions: RecapActions) {
  dialog.classList.add('recap');
  dialog.setAttribute('aria-labelledby', 'rc-title');
  dialog.innerHTML = TEMPLATE;
  const el = <T extends Element = HTMLElement>(k: string) => dialog.querySelector(`[data-r="${k}"]`) as T;
  const set = (k: string, text: string) => (el(k).textContent = text);

  const sendBtn = el<HTMLButtonElement>('send');
  const nameInput = el<HTMLInputElement>('name');
  const actionsEl = el('actions');
  const viewLink = el<HTMLAnchorElement>('view');
  const drain = el('drain');
  drain.style.animationDuration = `${COUNTDOWN_S}s`;

  let content: RecapContent | undefined;
  const sender = new RecapSender({ send: (name) => actions.send(name), name: () => nameInput.value, pedaling: () => actions.pedaling(), held: () => actions.held?.() ?? false });

  /** Ce que dit l'écran d'un résultat d'envoi : le message d'état, et l'adresse de l'activité si Strava en a donné une. */
  function describe(s: SendState, out: StravaOutcome | undefined): { title: string; sub: string; url?: string; urlLabel?: string } | undefined {
    if (!out) return undefined;
    if (out.ok && out.withoutStrava) {
      const names = listed((out.platforms ?? []).map((p) => LOG_PLATFORM_LABEL[p.id]));
      return {
        title: out.duplicate ? tr('Déjà reçue par {names} à {time}', { names, time: fmtClock(Date.now()) }) : tr('Envoyée sur {names} à {time}', { names, time: fmtClock(Date.now()) }),
        sub: out.name,
        ...(out.activityUrl ? { url: out.activityUrl, urlLabel: tr('Voir sur {names}', { names }) } : {}),
      };
    }
    if (out.ok) {
      const note = (out.platforms ?? [])
        .map(({ id, outcome }) => ` · ${outcome.ok ? tr('envoyée aussi sur {name}', { name: LOG_PLATFORM_LABEL[id] }) : tr('{name} : {message} (réessaie depuis le menu Enregistrement)', { name: LOG_PLATFORM_LABEL[id], message: outcome.message })}`)
        .join('');
      return {
        title: out.processing ? tr('Reçue par Strava à {time}', { time: fmtClock(Date.now()) }) : tr('Envoyée sur Strava à {time}', { time: fmtClock(Date.now()) }),
        sub: (out.processing ? tr('{name} · traitement en cours chez Strava', { name: out.name }) : out.name) + note,
        ...(out.activityUrl ? { url: out.activityUrl } : {}),
      };
    }
    return s === 'error' || s === 'none' ? { title: out.login ? tr('Connexion Strava à refaire') : tr('Envoi impossible'), sub: out.message } : undefined;
  }

  /** Où la sortie part, selon ce qui est relié. */
  const destinations = () => {
    const logs = (content?.platforms ?? []).map((id) => LOG_PLATFORM_LABEL[id]);
    return content?.strava === 'none' && logs.length ? logs : ['Strava', ...logs];
  };

  function render(s: SendState, info?: { title?: string; sub?: string; url?: string; urlLabel?: string }) {
    actionsEl.dataset.state = s;
    sendBtn.disabled = s === 'sending';
    // Plusieurs destinations : leurs noms passent à la ligne sous le verbe, ils ne tiennent pas à la suite dans le bouton.
    const to = destinations(),
      several = to.length > 1;
    const followUp = !!content?.followUp;
    const verb = followUp ? tr('Envoyer la suite') : tr('Envoyer');
    const label = s === 'sending' ? tr('Envoi…') : sender.readiness === 'login' ? tr('Connecter Strava et envoyer') : s === 'error' ? tr('Réessayer') : several ? verb : followUp ? tr('Envoyer la suite à {name}', { name: to[0]! }) : tr('Envoyer à {name}', { name: to[0]! });
    set('sendLabel', several ? `${label}\n${to.join(' · ')}` : label);
    // « View on Strava », en anglais et en gras : la formule imposée par les règles de marque de l'API Strava.
    viewLink.querySelector('span')!.textContent = info?.urlLabel ?? 'View on Strava';
    el('count').hidden = s !== 'countdown';
    drain.classList.toggle('run', s === 'countdown');
    el('badge').innerHTML = s === 'error' ? ICON.warn : ICON.check;
    set('statusTitle', info?.title ?? '');
    set('statusSub', info?.sub ?? '');
    // Masqué tant que l'activité n'a pas d'adresse ; le lien par défaut (journal d'entraînement) n'est là que pour qu'il
    // reste un vrai lien (robots, audit SEO « crawlable-anchors »).
    if (info?.url) viewLink.href = info.url;
    // Ce qui ne sert pas dans l'état courant est masqué ; la disposition suit `data-state` (recap.css).
    const show: Record<string, SendState[]> = {
      status: ['sent', 'error'],
      send: ['countdown', 'manual', 'sending', 'error'],
      view: info?.url ? ['sent'] : [],
      nameRow: ['countdown', 'manual', 'error'],
      skip: ['countdown'],
      calibOpen: ['countdown', 'manual', 'error', 'none'],
      // Sortie déjà arrêtée : « Terminer » reste proposé partout, sinon fermer obligerait à la relancer.
      finish: content?.rideRunning ? ['sent', 'none'] : ['countdown', 'manual', 'sending', 'sent', 'error', 'none'],
    };
    for (const [k, states] of Object.entries(show)) el(k).hidden = !states.includes(s);
    // L'étalonnage ne vaut que pour une course arrêtée qui n'est pas encore partie.
    if (!calibratable()) calibOpen.hidden = true;
    if (calibOpen.hidden) closeCalibration();
    // Échec définitif (Strava a refusé le fichier) : plus d'envoi possible, mais le message reste affiché.
    if (s === 'none' && info?.title) el('status').hidden = false;
  }

  const calibOpen = el<HTMLButtonElement>('calibOpen');
  /** La feuille d'étalonnage : son code et son gabarit ne se chargent qu'au premier « Étalonner ». */
  let sheet: CalibrationSheet | undefined;

  /** Une course arrêtée qui a assez de distance pour être étalonnée. */
  function calibratable(): boolean {
    const s = content?.summary;
    return !!s && isRunSummary(s) && !content?.rideRunning && (s.distanceKm ?? 0) >= 0.2;
  }

  /** « Étalonner », ou le coefficient que cet écran vient de retenir. */
  const showFactor = (factor?: number) => (calibOpen.textContent = factor ? tr('Étalonné × {n}', { n: decimalMark(factor.toFixed(3)) }) : tr('Étalonner'));

  const closeCalibration = () => sheet?.close();

  calibOpen.addEventListener('click', () => {
    const s = content?.summary as RunRecapSummary; // le lien n'est visible que pour une course (`calibratable`)
    // Corriger la distance demande une saisie : l'envoi automatique attend, il partira d'un geste avec la bonne distance.
    sender.hold();
    void import('./recap-calibration').then((m) => {
      sheet ??= m.createCalibrationSheet(el('card'), {
        calibrate: (km) => actions.calibrate(km),
        applied: (res) => {
          if (content) {
            content = { ...content, summary: res.summary };
            fill(content);
          }
          showFactor(res.factor);
        },
        closed: () => calibOpen.focus(),
      });
      sheet.open(s.distanceKm ?? 0);
    });
  });

  sender.on('state', (s, out) => render(s, describe(s, out)));
  sender.on('tick', (left, waiting) => {
    set('secs', String(left));
    set('secs2', String(left));
    el('countLong').hidden = waiting;
    el('waitLong').hidden = !waiting;
    // La barre se vide avec le décompte : retenue pleine tant que le cycliste pédale, elle repart de zéro ensuite.
    drain.classList.toggle('run', !waiting);
  });

  sendBtn.addEventListener('click', () => void sender.send());
  el('skip').addEventListener('click', () => sender.hold());
  el('fit').addEventListener('click', () => {
    sender.hold();
    actions.downloadFit();
  });
  el('garmin').addEventListener('click', () => {
    sender.hold();
    actions.exportGarmin();
  });
  // Modifier le nom suspend l'envoi automatique : il partira d'un geste, sous le nom choisi.
  nameInput.addEventListener('input', () => sender.hold());
  nameInput.addEventListener('pointerdown', () => sender.hold());

  /** Ferme la boîte ; `settle` règle d'abord le sort d'un envoi programmé. */
  function leave(settle: () => void, then: () => void) {
    carry.stop();
    settle();
    if (dialog.open) dialog.close();
    then();
  }
  const planBtn = el<HTMLButtonElement>('plan');
  planBtn.addEventListener('click', () => actions.sendToPlan());
  function showPlan(s: PlanReturnState) {
    const label = planLabel(s);
    planBtn.hidden = !label;
    planBtn.dataset.kind = s.kind;
    if (!label) return;
    el('planIcon').innerHTML = label.icon;
    set('planText', label.text);
    planBtn.title = label.title;
    // Bouton seulement quand un geste a un sens (envoi proposé, nouvel essai) ; sinon une simple information.
    planBtn.disabled = !label.enabled;
    planBtn.setAttribute('aria-label', s.kind === 'error' && label.title ? tr('{label} : {value}', { label: label.text, value: label.title }) : label.text);
  }

  const archBtn = el<HTMLButtonElement>('arch');
  archBtn.addEventListener('click', () => actions.toggleArchive());
  function showArchive(s: ArchiveState) {
    archBtn.hidden = s.kind === 'none';
    archBtn.dataset.kind = s.kind;
    archBtn.textContent = s.kind === 'archived' ? tr('✓ Archivée · Annuler') : s.kind === 'offer' ? tr('Archiver quand même') : '';
  }

  // Qui pédale encore continue sa sortie : annoncé, puis le récapitulatif se ferme comme par « Continuer ».
  const carry = new RideCarryOn({ pedaling: () => actions.pedaling() });
  const carryKind = () => (content?.afterGroup ? 'group' : content && isRunSummary(content.summary) ? 'run' : 'bike');
  carry.on('countdown', (left) => {
    el('carry').hidden = left === undefined;
    if (left === undefined) return;
    // Le texte ne change pas d'une seconde à l'autre : seul le chiffre, muet pour le lecteur d'écran, est réécrit.
    const { soon } = carryOnText(carryKind());
    if (el('carryText').textContent !== soon) set('carryText', soon);
    set('carrySecs', `(${left} s)`);
  });
  // Se servir du récapitulatif (nom, étalonnage, bouton) le garde ouvert.
  for (const gesture of ['pointerdown', 'keydown']) dialog.addEventListener(gesture, () => carry.hold());
  const dismissByPedaling = () => {
    if (!dialog.open) return;
    carryOn();
    actions.onCarriedOn(carryOnText(carryKind()).done);
  };
  carry.on('carried', dismissByPedaling);

  // « Continuer » et Échap annulent l'envoi programmé : la sortie continue et partira entière. « Terminer » l'envoie.
  const carryOn = () => leave(() => sender.hold(), actions.onContinue);
  el('continue').addEventListener('click', carryOn);
  el('finish').addEventListener('click', () => leave(() => sender.release(), actions.onFinish));
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    carryOn();
  });

  /** Course : la vitesse au fil de la course, en couleur de zone d'allure, et la ligne du seuil en pointillé. */
  function drawRunChart(s: RunRecapSummary) {
    const svg = el<SVGSVGElement>('chart');
    svg.replaceChildren();
    const n = s.chart.length;
    if (!n) return;
    const bw = CHART_W / n;
    const y = (kmh: number) => +(CHART_H - (kmh / s.chartPeakKmh) * CHART_H).toFixed(1);
    s.chart.forEach((b, i) => {
      if (b.speedKmh === undefined || b.speedKmh <= 0) return;
      const r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('x', (i * bw).toFixed(1));
      r.setAttribute('y', String(y(b.speedKmh)));
      r.setAttribute('width', (bw + 0.6).toFixed(1));
      r.setAttribute('height', (CHART_H - y(b.speedKmh)).toFixed(1));
      r.setAttribute('class', paceZoneOf(b.speedKmh / 3.6, s.thresholdPaceSPerKm));
      r.setAttribute('shape-rendering', 'crispEdges');
      svg.append(r);
    });
    const thresholdKmh = 3600 / s.thresholdPaceSPerKm;
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', '0');
    line.setAttribute('x2', String(CHART_W));
    line.setAttribute('y1', String(y(thresholdKmh)));
    line.setAttribute('y2', String(y(thresholdKmh)));
    line.setAttribute('class', 'rc-ftp');
    svg.append(line);
    svg.setAttribute('aria-label', tr('Vitesse au fil de la course, par zone d’allure'));
    set('legend', tr('Vitesse en couleur de zone d’allure · pointillé : seuil {pace} /km', { pace: formatPace(s.thresholdPaceSPerKm) }));
  }

  /** Libellés et unités des chiffres selon le sport. */
  function labelFor(sport: 'bike' | 'run') {
    for (const [k, label, unit] of LABELS[sport]) {
      set(`${k}Lab`, label);
      set(`${k}Unit`, unit);
    }
    dialog.dataset.sport = sport;
  }

  /** Les chiffres et la courbe d'une course à pied. */
  function fillRun(s: RunRecapSummary) {
    const dur = formatDuration(s.durationS);
    const pace = s.avgPaceSPerKm !== undefined ? formatPace(s.avgPaceSPerKm) : '–';
    set('meta', [dur, s.distanceKm !== undefined ? `${fmtNum(s.distanceKm, 2)} km` : '', s.avgPaceSPerKm !== undefined ? `${pace} /km` : ''].filter(Boolean).join(' · '));
    el('chip').hidden = true;
    set('duration', dur);
    set('distance', fmtNum(s.distanceKm, 2));
    set('avgPower', pace);
    set('tss', fmtNum(s.climbM));
    const more: [string, string | undefined][] = [
      [tr('Vitesse moy.'), s.avgSpeedKmh !== undefined ? tr('{avgSpeedKmh} km/h', { avgSpeedKmh: fmtNum(s.avgSpeedKmh, 1) }) : undefined],
      [tr('FC moy.'), s.avgHeartRate !== undefined ? `${s.avgHeartRate} bpm` : undefined],
      [tr('Cadence'), s.avgCadenceSpm !== undefined ? tr('{avgCadenceSpm} pas/min', { avgCadenceSpm: s.avgCadenceSpm }) : undefined],
      [tr('Énergie'), s.kcal !== undefined ? `${s.kcal} kcal` : undefined],
      [tr('Puissance'), s.avgPowerW !== undefined ? `${s.avgPowerW} W` : undefined],
    ];
    const moreEl = el('more');
    moreEl.replaceChildren();
    for (const [k, v] of more) {
      if (v === undefined) continue;
      const span = document.createElement('span');
      const b = document.createElement('b');
      b.textContent = v;
      span.append(`${k} `, b);
      moreEl.append(span);
    }
    set('tAvg', pace);
    set('tNp', fmtNum(s.avgSpeedKmh, 1));
    set('tTss', fmtNum(s.avgCadenceSpm));
    set('tIf', fmtNum(s.steps));
    set('tKj', fmtNum(s.kcal));
    set('tCad', fmtNum(s.avgPowerW));
    // Sans capteur de puissance (Stryd), pas d'unité sous le tiret.
    if (s.avgPowerW === undefined) set('tCadUnit', '');
    set('tHr', fmtNum(s.avgHeartRate));
    set('tHrMax', fmtNum(s.maxHeartRate));
    // Dernière tuile : le dénivelé positif.
    const last = el('lastTile');
    last.dataset.ok = 'false';
    last.innerHTML = '<span class="rc-lab">D+</span><span class="rc-num"><span></span><span class="rc-unit">m</span></span>';
    last.querySelector('.rc-num > span')!.textContent = fmtNum(s.climbM);
    drawRunChart(s);
    set('end', dur);
    const zbar = el('zbar');
    zbar.replaceChildren();
    const zl = el('zlegend');
    zl.replaceChildren();
    const top = PACE_ZONE_IDS.reduce((a, z) => (s.zones[z] > s.zones[a] ? z : a), PACE_ZONE_IDS[0]!);
    for (const z of PACE_ZONE_IDS) {
      const secs = s.zones[z];
      if (!secs) continue;
      const seg = document.createElement('span');
      seg.className = z;
      seg.style.flexGrow = String(secs);
      zbar.append(seg);
      const item = document.createElement('span');
      item.textContent = `${z.toUpperCase()} ${formatDuration(secs)}`;
      if (z === top) item.className = 'top';
      zl.append(item);
    }
  }

  function drawChart(s: RecapSummary) {
    const svg = el<SVGSVGElement>('chart');
    svg.replaceChildren();
    const n = s.chart.length;
    if (!n) return;
    const bw = CHART_W / n;
    const y = (w: number) => +(CHART_H - (w / s.chartPeakW) * CHART_H).toFixed(1);
    const withTarget = s.chart.some((b) => b.targetW !== undefined);
    // Séance : la consigne en blocs de couleur de zone, comme le profil de séance du HUD ; sortie libre : la puissance elle-même.
    // Les points voisins de même valeur (un palier constant) forment un seul bloc : pas de filet entre deux tranches.
    const runs: { from: number; to: number; v: number }[] = [];
    s.chart.forEach((b, i) => {
      const v = withTarget ? b.targetW : b.powerW;
      if (v === undefined) return;
      const last = runs.at(-1);
      if (last && last.to === i && Math.abs(last.v - v) <= 1) last.to = i + 1;
      else runs.push({ from: i, to: i + 1, v });
    });
    for (const run of runs) {
      const r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('x', (run.from * bw).toFixed(1));
      r.setAttribute('y', String(y(run.v)));
      r.setAttribute('width', ((run.to - run.from) * bw + 0.6).toFixed(1)); // léger recouvrement avec le bloc suivant
      r.setAttribute('height', (CHART_H - y(run.v)).toFixed(1));
      r.setAttribute('class', zoneOf(run.v / s.ftpW));
      r.setAttribute('shape-rendering', 'crispEdges');
      svg.append(r);
    }
    const ftp = document.createElementNS(SVG_NS, 'line');
    ftp.setAttribute('x1', '0');
    ftp.setAttribute('x2', String(CHART_W));
    ftp.setAttribute('y1', String(y(s.ftpW)));
    ftp.setAttribute('y2', String(y(s.ftpW)));
    ftp.setAttribute('class', 'rc-ftp');
    svg.append(ftp);
    if (withTarget) {
      const pts = s.chart
        .map((b, i) => (b.powerW === undefined ? undefined : `${((i + 0.5) * bw).toFixed(1)},${y(b.powerW)}`))
        .filter(Boolean)
        .join(' ');
      for (const cls of ['rc-halo', 'rc-power']) {
        const p = document.createElementNS(SVG_NS, 'polyline');
        p.setAttribute('points', pts);
        p.setAttribute('class', cls);
        svg.append(p);
      }
    }
    svg.setAttribute(
      'aria-label',
      withTarget ? tr('Consignes de la séance par zone et puissance mesurée') : tr('Puissance mesurée au fil de la sortie, par zone'),
    );
    set(
      'legend',
      withTarget
        ? tr('Consigne en couleur de zone · puissance réelle · pointillé : FTP {ftpW} W', { ftpW: s.ftpW })
        : tr('Puissance en couleur de zone · pointillé : FTP {ftpW} W', { ftpW: s.ftpW }),
    );
  }

  function fill(c: RecapContent) {
    const any = c.summary;
    set('eyebrow', c.eyebrow);
    set('title', c.title);
    const day = new Date(c.startMs).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    // En sortie libre, le titre est déjà le parcours : on ne le répète pas.
    set('when', [c.place !== c.title ? c.place : '', day, fmtClock(c.startMs)].filter(Boolean).join(' · '));
    labelFor(isRunSummary(any) ? 'run' : 'bike');
    if (isRunSummary(any)) return fillRun(any);
    const s = any;
    const dur = formatDuration(s.durationS);
    set('meta', [dur, s.distanceKm !== undefined ? `${fmtNum(s.distanceKm, 1)} km` : '', s.climbM !== undefined ? `D+ ${s.climbM} m` : '']
      .filter(Boolean)
      .join(' · '));
    const chip = el('chip');
    chip.hidden = !s.efforts;
    if (s.efforts) {
      const { held, total } = s.efforts;
      chip.textContent = trn(held, '{n} bloc tenu sur {total}', '{n} blocs tenus sur {total}', { total });
      chip.dataset.all = String(held === total);
    }

    set('duration', dur);
    set('distance', fmtNum(s.distanceKm, 1));
    set('avgPower', fmtNum(s.avgPowerW));
    set('tss', fmtNum(s.tss));
    const more: [string, string | undefined][] = [
      ['NP', s.normalizedW !== undefined ? `${s.normalizedW} W` : undefined],
      ['IF', s.intensityFactor !== undefined ? fmtNum(s.intensityFactor, 2) : undefined],
      [tr('FC moy.'), s.avgHeartRate !== undefined ? `${s.avgHeartRate} bpm` : undefined],
      [tr('Cadence'), s.avgCadence !== undefined ? tr('{avgCadence} tr/min', { avgCadence: s.avgCadence }) : undefined],
      [tr('Travail'), s.workKj !== undefined ? `${s.workKj} kJ` : undefined],
      ['D+', s.climbM !== undefined ? `${s.climbM} m` : undefined],
    ];
    const moreEl = el('more');
    moreEl.replaceChildren();
    for (const [k, v] of more) {
      if (v === undefined) continue;
      const span = document.createElement('span');
      const b = document.createElement('b');
      b.textContent = v;
      span.append(`${k} `, b);
      moreEl.append(span);
    }

    set('tAvg', fmtNum(s.avgPowerW));
    set('tNp', fmtNum(s.normalizedW));
    set('tTss', fmtNum(s.tss));
    set('tIf', fmtNum(s.intensityFactor, 2));
    set('tKj', fmtNum(s.workKj));
    set('tCad', fmtNum(s.avgCadence));
    set('tHr', fmtNum(s.avgHeartRate));
    set('tHrMax', fmtNum(s.maxHeartRate));
    // Dernière tuile : les blocs tenus en séance, la vitesse moyenne en sortie libre.
    const last = el('lastTile');
    last.dataset.ok = String(!!s.efforts);
    if (s.efforts) {
      last.innerHTML = ICON.check;
      last.append(`${s.efforts.held}/${s.efforts.total} ${trn(s.efforts.held, 'bloc tenu', 'blocs tenus')}`);
    } else {
      last.innerHTML = `<span class="rc-lab">${tr('Vitesse moy.')}</span><span class="rc-num"><span></span><span class="rc-unit">km/h</span></span>`;
      last.querySelector('.rc-num > span')!.textContent = fmtNum(s.avgSpeedKmh, 1);
    }

    drawChart(s);
    set('end', dur);
    const zbar = el('zbar');
    zbar.replaceChildren();
    const zl = el('zlegend');
    zl.replaceChildren();
    const top = POWER_ZONES.reduce((a, z) => (s.zones[z] > s.zones[a] ? z : a), POWER_ZONES[0]!);
    for (const z of POWER_ZONES) {
      const secs = s.zones[z];
      if (!secs) continue;
      const seg = document.createElement('span');
      seg.className = z;
      seg.style.flexGrow = String(secs);
      zbar.append(seg);
      const item = document.createElement('span');
      item.textContent = `${z.toUpperCase()} ${formatDuration(secs)}`;
      if (z === top) item.className = 'top';
      zl.append(item);
    }
  }

  return {
    get open() {
      return dialog.open;
    },
    show(c: RecapContent) {
      content = c;
      fill(c);
      closeCalibration();
      showFactor();
      el('progress').hidden = true;
      el('progress').replaceChildren();
      delete dialog.dataset.progress;
      nameInput.value = c.defaultName;
      const run = isRunSummary(c.summary);
      // L'icône du bouton suit le sport : un vélo ou un coureur (icônes statiques de ce fichier).
      const cont = el('continue');
      cont.querySelector('svg')?.remove();
      cont.insertAdjacentHTML('afterbegin', run ? ICON.run : ICON.ride);
      set('continueLabel', c.rideRunning ? (run ? tr('Continuer à courir') : tr('Continuer à rouler')) : run ? tr('Reprendre la course') : tr('Reprendre la sortie'));
      // Strava absent mais un carnet relié : la sortie part quand même (compte à rebours compris).
      const readiness: StravaReadiness = c.strava === 'none' && c.platforms?.length ? 'ready' : c.strava;
      sender.begin(readiness, c.defaultName, c.followUp);
      if (!dialog.open) dialog.showModal();
      // Le décompte n'a de sens que si la sortie roule encore : un arrêt demandé n'est pas défait par le pédalage qui suit.
      if (c.rideRunning) {
        void import('./recap-carry.css');
        carry.watch();
      } else carry.stop();
      // Le focus va à l'action principale (Entrée envoie tout de suite), pas au champ du nom, qui suspendrait l'envoi.
      (readiness === 'none' || c.followUp ? el<HTMLButtonElement>('continue') : sendBtn).focus();
    },
    /** Les points de la sortie partie à `startMs`, si c'est toujours elle qu'on montre (ui/progress/recap-progress.ts). */
    showProgress(startMs: number, render: (host: HTMLElement) => void) {
      if (!dialog.open || content?.startMs !== startMs) return;
      const host = el('progress');
      render(host);
      host.hidden = false;
      dialog.dataset.progress = 'true';
    },
    /** Où en est le renvoi de la sortie à la plateforme de la séance (TrainingPeaks, Final Surge). */
    showPlanReturn: showPlan,
    /** La séance planifiée roulée est rangée dans l'archive, ou peut l'être. */
    showArchive,
    /** En quittant l'écran Sortie : un envoi programmé part, sauf si le cycliste pédale encore. */
    close() {
      if (dialog.open) leave(() => sender.dismiss(), () => {});
    },
    /** La sortie continue sans geste du cycliste (départ d'un groupe) : l'envoi programmé est annulé, rien n'est relancé. */
    withdraw() {
      if (dialog.open) leave(() => sender.hold(), () => {});
    },
    /** Le cycliste est reparti (arrêt puis quelques secondes de pédalage) : comme « Continuer », et on le lui dit. */
    dismissByPedaling,
  };
}
