/** La progression à l'écran : calcul à partir du carnet, pastille, écrans et récapitulatif. Chargé à part (composition/progress.ts). */
import { ChallengeWatch } from '../app/challenge-watch';
import { LevelWatch } from '../app/level-watch';
import { teasedChallenge } from '../domain/progress/climb';
import { creditsBetween, earningsOf, totalCredits } from '../domain/progress/credits/earnings';
import { balanceOf, buy } from '../domain/progress/credits/wallet';
import { courseLoops } from '../domain/progress/course-loops';
import { levelAt } from '../domain/progress/level';
import { gainsBetween, overviewOf } from '../domain/progress/overview';
import type { RideEntry } from '../domain/progress/ride-entry';
import { progressionOf, rewardsOf, unlockedBetween } from '../domain/progress/progression';
import { metPieces } from '../domain/progress/wardrobe/encounters';
import { SHOP_PIECES, type Slot, type WardrobeSport } from '../domain/progress/wardrobe/pieces';
import { figureOf, withFigure } from '../domain/progress/wardrobe/saved';
import { choose, offerAt, outfitOf, ownedPieces, paintsOf, pendingLevels, wear } from '../domain/progress/wardrobe/wardrobe';
import { localDay } from '../domain/workout/plan-return';
import type { Figure } from '../shared/figure';
import { RideLog } from '../infra/storage/ride-log';
import { setupChallengeBanner } from '../ui/progress/challenge-banner';
import { setupClosetScreen, type ClosetContent } from '../ui/progress/closet-screen';
import { composeWardrobeScreen } from './wardrobe-screen-kit';
import { setupDiscoveryScreen } from '../ui/progress/discovery-screen';
import { LevelBar } from '../ui/progress/level-bar';
import { setupLevelParty } from '../ui/progress/level-party';
import { LevelChip } from '../ui/progress/level-chip';
import { RIDES_SHOWN, setupProgressScreen } from '../ui/progress/progress-screen';
import { renderRecapProgress } from '../ui/progress/recap-progress';
import { byId as $ } from '../ui/shared/dom';
import type { Wiring } from './wiring';

export function createProgressKit(w: Wiring) {
  const rides = new RideLog(w.prefs);
  const network = w.journey.network;
  const loops = courseLoops(network);
  const courseName = (id: string) => network.courses.find((c) => c.id === id)?.name;
  const progression = () => progressionOf(rides.list(), loops);
  /** Les pièces gagnées : par les défis réussis, et celles réservées à ce compte (`User.pieces`, en base). */
  const earned = (p = progression()) => [...rewardsOf(p.challenges), ...(w.accountPieces ?? []), ...metPieces(rides.list(), w.accountMeetGifts)];
  const rewards = () => earned();
  /** Les gouttes gagnées depuis le début, recalculées du carnet. */
  const gouttes = (p = progression()) => totalCredits(earningsOf(p.scored, loops));
  const riderBrief = () => `${w.readFtp()} W · ${w.riderInputs.massKg} kg`;

  /** Le sport du garage : la tenue qu'on regarde, qu'on change et qu'on prend est celle de ce sport. */
  const sport = (): WardrobeSport => (w.devicesView.sport === 'run' ? 'run' : 'bike');

  function closetContent(p = progression()): ClosetContent {
    const wardrobe = w.wardrobe.current();
    const level = levelAt(p.scored.at(-1)?.total ?? 0);
    const pending = pendingLevels(wardrobe, level.level);
    return {
      level,
      owned: ownedPieces(wardrobe, earned(p)),
      sport: sport(),
      outfit: outfitOf(wardrobe, sport()),
      figure: figureOf(wardrobe),
      pending: pending.length ? { count: pending.length, level: pending[0]!, offer: offerAt(wardrobe, pending[0]!) } : undefined,
      challenges: p.challenges,
      balance: balanceOf(gouttes(p), wardrobe.bought),
      shop: SHOP_PIECES.filter((s) => !Object.hasOwn(wardrobe.bought ?? {}, s.id)),
      ...(sport() === 'bike' && w.ownJersey?.() ? { record: w.ownJersey() } : {}),
    };
  }

  /** L'écran qui remplace le garage absent : « Ta tenue » ou les défis. */
  const openScreen = (tab: 'outfit' | 'challenges') => (tab === 'outfit' ? wardrobeScreen.open() : closet.show());

  const take = (level: number, pieceId: string) => w.wardrobe.save(choose(w.wardrobe.current(), level, closetContent().level.level, pieceId, sport()));

  const access = {
    content: () => closetContent(),
    current: () => w.wardrobe.current(),
    wear: (slot: Slot, pieceId: string | undefined) => w.wardrobe.save(wear(w.wardrobe.current(), rewards(), slot, pieceId, sport())),
    choose: take,
    buy: (pieceId: string) => w.wardrobe.save(buy(w.wardrobe.current(), pieceId, gouttes())),
    chooseFigure: (figure: Figure) => w.wardrobe.save(withFigure(w.wardrobe.current(), figure)),
  };
  // « Ta tenue » sans le garage (ancien menu, pas de 3D) : le même panneau qu'au garage, sur son écran.
  const wardrobeScreen = composeWardrobeScreen(access, (s) => w.devicesView.chooseSport(s));
  const closet = setupClosetScreen({
    content: access.content,
    // « Ta tenue » des défis : au garage, la Progression ouverte dessous se ferme aussi.
    openOutfit: () => (w.openGarageWardrobe?.() ? screen.hide() : wardrobeScreen.open()),
  });
  const discovery = setupDiscoveryScreen({ wear: (piece) => w.wardrobe.save(wear(w.wardrobe.current(), rewards(), piece.slot, piece.id, sport())) });

  const watch = new ChallengeWatch();
  const banner = setupChallengeBanner($('hud'));
  w.rideSession.on('stopped', () => banner.clear());

  // La barre de niveau du HUD. Le carnet est lu une fois et gardé : il ne change pas entre deux écritures.
  let past: RideEntry[] | undefined;
  let current: RideEntry | undefined;
  const levels = new LevelWatch({ past: () => (past ??= rides.list()), loops });
  const bar = new LevelBar($('hud').querySelector<HTMLElement>('.hud-center')!);
  const onHud = (selector: string) => document.querySelector<HTMLElement>(`#hud ${selector}`)?.hidden === false;
  /** La vue 3D se prépare par-dessus le HUD ; en panne pour de bon, la sortie continue sans elle et l'écran reste lisible. */
  const loading = () => {
    const veil = document.getElementById('ride-loading');
    return !!veil && !veil.hidden && veil.dataset.state !== 'error';
  };
  /** La fête attend qu'on puisse la voir : écran de la sortie devant soi et dégagé, sans carrefour à choisir ni bandeau de défi. */
  const partyBusy = () => document.hidden || w.router.current() !== 'sortie' || loading() || onHud('[data-h="junction"]') || onHud('.hud-challenge');
  const party = setupLevelParty($('hud'), {
    wardrobeOffer: (level) => offerAt(w.wardrobe.current(), level),
    busy: partyBusy,
    light: w.quality === 'low',
    reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  function paintLevel(): void {
    const { level, fresh } = levels.update(current);
    bar.show(level);
    party.show(fresh);
  }
  w.rideSession.on('stopped', () => {
    party.clear();
    current = undefined;
    paintLevel();
  });

  const chip = new LevelChip($('home-rider-open'));
  const screen = setupProgressScreen({
    openRider: () => (w.openGarageRider?.() ? screen.hide() : w.riderProfile.open()),
    // « Ta fiche », « Vestiaire » et « Défis » : au garage s'il est là (penderie, vitrine), la Progression se ferme ; sinon l'ancien écran.
    openCloset(tab) {
      if (tab === 'outfit' ? w.openGarageWardrobe?.() : w.openGarageShowcase?.()) screen.hide();
      else openScreen(tab);
    },
    choose(level, pieceId) {
      take(level, pieceId);
      refresh();
    },
  });
  $<HTMLDialogElement>('rider-dialog').addEventListener('close', () => screen.setRiderBrief(riderBrief()));

  function content(p = progression()) {
    const { level, outfit, pending } = closetContent(p);
    return {
      overview: overviewOf(p.scored, localDay(Date.now()), Date.now(), RIDES_SHOWN),
      courseName,
      riderBrief: riderBrief(),
      paints: paintsOf(outfit),
      pending,
      nextOffer: offerAt(w.wardrobe.current(), level.level + 1),
      teaser: teasedChallenge(p.challenges, level.level),
    };
  }

  /** Le carnet ou le vestiaire ont changé (sortie écrite, reçue du compte) : la pastille et les écrans ouverts suivent. */
  function refresh(): void {
    past = undefined;
    paintLevel();
    const p = progression();
    chip.show(levelAt(p.scored.at(-1)?.total ?? 0));
    if (screen.open) screen.show(content(p));
    closet.refresh();
    wardrobeScreen.refresh();
  }
  refresh();
  // La vitrine du garage : déclarée d'ici, rien de plus au lancement ; le garage déjà là la remplit aussitôt. Sans garage, l'écran des défis.
  w.challenges = { states: () => progression().challenges, open: () => closet.show() };
  w.closet = { ...access, openScreen };
  w.progressChanged();

  return {
    refresh,
    /** La sortie en cours, telle qu'elle est en mémoire. */
    tally(entry: RideEntry): void {
      if (!w.rideSession.active) return;
      current = entry;
      paintLevel();
    },
    /** La sortie en cours vient de s'écrire : ce qu'elle a réussi passe au bandeau. */
    live(rideId: string): void {
      if (w.rideSession.active) banner.show(watch.fresh(progression().challenges, rideId));
    },
    open: () => screen.show(content()),
    recap(fromMs: number, toMs: number): void {
      const p = progression();
      const gains = gainsBetween(p.scored, fromMs, toMs);
      if (!gains) return;
      w.recap.showProgress(fromMs, (host) => {
        renderRecapProgress(host, gains, courseName, creditsBetween(earningsOf(p.scored, loops), fromMs, toMs));
        discovery.show(unlockedBetween(p, fromMs, toMs));
      });
    },
  };
}
