/**
 * Catalogue des nouveautés montrées à l'utilisateur (docs/design/nouveautes.md).
 *
 * **Seulement ce qui est utile à l'utilisateur** : une chose qu'il voit, qu'il peut faire de nouveau, ou qu'il ressent à
 * l'usage. Ni refonte interne, ni test, ni CI, ni doc. Une entrée par fonction (pas une par commit), dite par ce que le
 * cycliste y gagne. Liste écrite à la main, ancienne en premier.
 *
 * L'`id` commence par la date (`AAAA-MM-JJ-nom`) : les ids se comparent comme du texte, et le plus grand est le plus
 * récent. Il ne change jamais (corriger un texte ne ré-annonce rien) ; il suit la règle des identifiants de la
 * synchronisation (`[A-Za-z0-9_-]`, 64 caractères au plus).
 */

export type EntryKind = 'new' | 'improved';

/** Petite icône de l'entrée (la vue la dessine). */
export type EntryIcon = 'route' | 'track' | 'map' | 'sync' | 'sun' | 'home' | 'pause' | 'layers' | 'people';

/** Illustration du héros et de la vignette du journal (la vue la dessine). */
export type EntryArt = 'rainbow' | 'velodrome' | 'map' | 'home';

/** Les écrans où « Essayer » peut mener. */
export type EntryView = 'accueil' | 'sortie' | 'seances' | 'appareils';

export interface WhatsNewEntry {
  id: string;
  kind: EntryKind;
  title: string;
  /** Une phrase pour la carte, jusqu'à deux pour le journal. */
  text: string;
  icon: EntryIcon;
  /** Au plus une par lot de dates voisines : elle devient le héros de la carte. À défaut, l'entrée la plus récente. */
  featured?: boolean;
  art?: EntryArt;
  /** Où mène « Essayer ». */
  target?: { view: EntryView; label: string };
}

/**
 * Repère des utilisateurs qui existaient avant cette fonction : ils voient le récap de tout ce qui est plus récent. Ce
 * n'est pas une entrée ; il se compare comme les ids (« 2026-11-16 » < « 2026-11-17-… »).
 */
export const LEGACY_BASELINE = '2026-11-16';

export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    id: '2026-11-17-blocs-par-zone',
    kind: 'new',
    title: 'Blocs « Par zone »',
    text: "Dans l'éditeur, un bloc simple et un bloc d'intervalles pour chaque zone de puissance.",
    icon: 'layers',
    target: { view: 'seances', label: "Ouvrir l'éditeur" },
  },
  {
    id: '2026-11-17-carte-carrefour',
    kind: 'new',
    title: 'Carte du carrefour',
    text: "Elle s'affiche 250 m avant chaque intersection, avec les routes proposées et leur montée.",
    icon: 'map',
    art: 'map',
    target: { view: 'sortie', label: 'Voir la sortie' },
  },
  {
    id: '2026-11-17-reglages-synchronises',
    kind: 'new',
    title: 'Réglages synchronisés',
    text: "FTP, poids et séances se retrouvent sur chacun de tes appareils quand tu te connectes avec ton compte.",
    icon: 'sync',
  },
  {
    id: '2026-11-17-trainer-perdu-pause',
    kind: 'improved',
    title: 'Trainer perdu : la sortie attend',
    text: 'Si le trainer se déconnecte, la sortie se met en pause pendant la reconnexion, puis reprend toute seule.',
    icon: 'pause',
  },
  {
    id: '2026-11-18-route-arc-en-ciel',
    kind: 'new',
    title: 'La route arc-en-ciel',
    text: "Une route de lumière dans le ciel de nuit. Un ascenseur céleste t'y emmène en 40 secondes, sans compter la montée.",
    icon: 'route',
    featured: true,
    art: 'rainbow',
    target: { view: 'accueil', label: 'Essayer cette route' },
  },
  {
    id: '2026-11-18-theme-clair-sortie',
    kind: 'improved',
    title: 'Thème clair en sortie',
    text: 'La sortie suit le mode clair ou sombre de ton appareil.',
    icon: 'sun',
  },
  {
    id: '2026-11-18-velodrome-roubaix',
    kind: 'new',
    title: 'Vélodrome de Roubaix',
    text: "Une piste à l'est du Moulin : le parcours « Vélodrome » est dans le menu, son icône sur la carte du monde.",
    icon: 'track',
    art: 'velodrome',
    target: { view: 'accueil', label: 'Choisir la piste' },
  },
  {
    id: '2026-11-20-accueil-refait',
    kind: 'new',
    title: 'Un accueil refait',
    text: "Parcours en vignettes, séances détaillées : tout se choisit sans ouvrir de fenêtre.",
    icon: 'home',
    art: 'home',
    target: { view: 'accueil', label: "Voir l'accueil" },
  },
  {
    id: '2026-11-20-seance-de-groupe',
    kind: 'new',
    title: 'Séance de groupe',
    text: 'Lance une séance à plusieurs : tout le monde part ensemble et reste groupé sur la route, quelle que soit la puissance de chacun, à l’allure du créateur. Aux carrefours, c’est lui qui choisit.',
    icon: 'people',
    target: { view: 'accueil', label: 'Voir les groupes' },
  },
  {
    id: '2026-11-20-suivre-un-coureur',
    kind: 'new',
    title: 'Rouler avec quelqu’un',
    text: 'Dans « En ligne » sur l’accueil, ajoute des amis d’une étoile et rejoins un coureur en sortie : l’écart s’affiche et un coup de pouce t’aide à recoller.',
    icon: 'people',
    target: { view: 'accueil', label: 'Voir qui est en ligne' },
  },
  {
    id: '2026-11-20-velodrome-accueil',
    kind: 'improved',
    title: 'Le vélodrome a son image',
    text: 'Sur l’accueil, le fond et la vignette du vélodrome montrent maintenant la piste, la tribune et l’arche d’arrivée.',
    icon: 'track',
    target: { view: 'accueil', label: 'Choisir la piste' },
  },
  {
    id: '2026-11-20-vos-comptes-telephone',
    kind: 'improved',
    title: 'Strava et Final Surge, bien visibles',
    text: 'Sur téléphone, le bouton Strava et le menu de ton compte sont de nouveau en haut à droite. Strava et Final Surge y montrent leur logo quand ils sont connectés : un toucher ouvre leurs infos et leur déconnexion.',
    icon: 'sync',
    target: { view: 'accueil', label: 'Ouvrir l’accueil' },
  },
  {
    id: '2026-11-24-enregistrement-premier-coup-de-pedale',
    kind: 'improved',
    title: 'L’enregistrement part au premier coup de pédale',
    text: 'Le fichier FIT et l’envoi à Strava ne commencent plus quand tu rejoins la sortie, mais au premier coup de pédale, comme la séance : plus de minutes à l’arrêt au début.',
    icon: 'sync',
  },
  {
    id: '2026-11-24-pause-auto-a-zero-watt',
    kind: 'new',
    title: 'Pause automatique à l’arrêt',
    text: 'Quand tu arrêtes de pédaler 3 secondes, la séance se met en pause et ton fichier FIT aussi ; elles repartent toutes seules au coup de pédale suivant.',
    icon: 'sync',
  },
  {
    id: '2026-11-24-pause-avant-envoi-strava',
    kind: 'improved',
    title: 'Plus de temps avant l’envoi à Strava',
    text: 'En fin de séance, l’envoi automatique à Strava attend 30 secondes au lieu de 8 : le temps de renommer ton activité ou de renoncer.',
    icon: 'sync',
  },
  {
    id: '2026-11-24-trainingpeaks-import',
    kind: 'new',
    title: 'Tes séances TrainingPeaks arrivent toutes seules',
    text: 'Connecte ton compte TrainingPeaks depuis le menu du compte : tes séances vélo des 14 prochains jours apparaissent dans tes séances, prêtes à rouler, et se mettent à jour à chaque ouverture.',
    icon: 'sync',
    target: { view: 'accueil', label: 'Ouvrir l’accueil' },
  },
  {
    id: '2026-11-25-garmin-export-sortie',
    kind: 'new',
    title: 'Ta sortie prête pour Garmin Connect',
    text: 'À la fin de ta sortie, « Garmin » télécharge ton fichier FIT et ouvre la page d’import de Garmin Connect : il ne te reste qu’à le déposer.',
    icon: 'sync',
    target: { view: 'sortie', label: 'Voir la sortie' },
  },
  {
    id: '2026-11-25-garmin-seances',
    kind: 'new',
    title: 'Tes séances partent sur ta montre Garmin',
    text: 'Connecte Garmin Connect depuis le menu du compte : « Envoyer à Garmin », dans l’éditeur, place ta séance dans ton calendrier, et elle arrive sur ta montre ou ton compteur.',
    icon: 'sync',
    target: { view: 'seances', label: 'Ouvrir l’éditeur' },
  },
  {
    id: '2026-11-25-intervals-icu',
    kind: 'new',
    title: 'intervals.icu : séances et sorties dans les deux sens',
    text: 'Connecte intervals.icu depuis le menu du compte : tes séances vélo des 14 prochains jours arrivent toutes seules, « Envoyer à intervals.icu » place une séance de l’éditeur dans ton calendrier, et ta sortie terminée s’y dépose d’un bouton.',
    icon: 'sync',
    target: { view: 'seances', label: 'Ouvrir l’éditeur' },
  },
  {
    id: '2026-11-25-seances-renvoyees',
    kind: 'new',
    title: 'Tes séances repartent chez ton coach',
    text: 'Une séance venue de TrainingPeaks ou de Final Surge, menée au bout, y est renvoyée toute seule : roulée le jour prévu, elle s’affiche comme réalisée dans ton calendrier TrainingPeaks. Arrêtée avant la fin, le bilan te propose de l’envoyer.',
    icon: 'sync',
  },
  {
    id: '2026-11-25-ton-garage',
    kind: 'improved',
    title: 'Ton garage, tes appareils en grand',
    text: 'Ton home trainer et ton capteur cardiaque ont chacun leur affiche : tu vois d’un coup d’œil s’ils sont connectés, et juste dessous le seul bouton utile, Chercher, Reconnecter ou Déconnecter.',
    icon: 'layers',
    target: { view: 'appareils', label: 'Ouvrir mon garage' },
  },
  {
    id: '2026-11-26-intervals-un-bouton',
    kind: 'improved',
    title: 'intervals.icu se connecte en un bouton',
    text: 'Plus de clé à aller copier : touche « Connecter intervals.icu » dans le menu du compte, accepte sur leur site, et tes séances arrivent.',
    icon: 'sync',
  },
  {
    id: '2026-11-27-alpe-dhuez',
    kind: 'new',
    title: 'L’Alpe d’Huez, la vraie',
    text: 'Monte les 14 km du Bourg-d’Oisans à la station sur le vrai tracé et le vrai relief, en comptant les 21 virages sur leurs panneaux, puis redescends : le home trainer te fait sentir la pente jusqu’à 10 %.',
    icon: 'route',
    target: { view: 'accueil', label: 'Choisir l’Alpe d’Huez' },
  },
  {
    id: '2026-11-27-en-ligne-sans-doublon',
    kind: 'improved',
    title: 'Chaque coureur une seule fois',
    text: 'Dans « Rouler avec d’autres », un coureur passé d’un appareil à un autre n’apparaît plus deux fois dans la liste.',
    icon: 'sync',
  },
  {
    id: '2026-11-27-strava-route-et-lien',
    kind: 'improved',
    title: 'Ta route racontée sur Strava',
    text: 'Chaque sortie envoyée à Strava affiche dans sa description la route roulée, avec son emoji, et le lien vers Ma Moulinette.',
    icon: 'sync',
  },
  {
    id: '2026-11-27-zwift-click',
    kind: 'new',
    title: 'Ta manette Zwift Click change les vitesses',
    text: 'Avec un Zwift Cog, connecte ton Click depuis le menu de la sortie : ses boutons + et − passent les vitesses sans lâcher le guidon.',
    icon: 'layers',
    target: { view: 'sortie', label: 'Aller à la sortie' },
  },
  {
    id: '2026-11-27-zz-alpe-depuis-le-village',
    kind: 'improved',
    title: 'L’Alpe au bout de la route',
    text: 'Pars du Village vers l’ouest et monte à l’Alpe d’Huez sans repasser par l’accueil : au sommet, un téléphérique te ramène en 90 s, ou tu redescends à vélo.',
    icon: 'route',
    target: { view: 'accueil', label: 'Aller rouler' },
  },
  {
    id: '2026-11-27-zz-alpe-versants',
    kind: 'improved',
    title: 'Des montagnes plus belles à l’Alpe',
    text: 'En montant l’Alpe d’Huez, les versants sont couverts de forêts, les parois de roche ont leurs strates nettes, et entre deux lacets le talus descend en pente douce au lieu de tomber sur la route.',
    icon: 'route',
  },
  {
    id: '2026-11-28-connexion-trainer-sans-alerte',
    kind: 'improved',
    title: 'Un home trainer qui se connecte sans fausse alerte',
    text: 'Si la liaison saute pendant que ton home trainer se connecte, tu ne vois plus de message d’échec : l’application réessaie toute seule jusqu’à le retrouver.',
    icon: 'sync',
  },
  {
    id: '2026-11-28-panneau-bluetooth',
    kind: 'new',
    title: 'Bluetooth éteint ? On te dit quoi faire',
    text: 'Si le Bluetooth est éteint ou bloqué, l’écran Appareils te guide pas à pas et, sur Mac et Windows, ouvre les réglages pour toi.',
    icon: 'sync',
    target: { view: 'appareils', label: 'Voir mes appareils' },
  },
  {
    id: '2026-11-28-zz-mont-tremblant',
    kind: 'new',
    title: 'Le 70.3 de Mont-Tremblant',
    text: 'Roule les 90 km du parcours vélo de l’IRONMAN 70.3 Mont-Tremblant sur le vrai tracé et le vrai relief : la 117 jusqu’à Labelle, Saint-Jovite, puis les bosses du chemin Duplessis, avec un demi-tour au bout de chaque aller.',
    icon: 'route',
    target: { view: 'accueil', label: 'Choisir Mont-Tremblant' },
  },
  {
    id: '2026-11-28-zz-montagnes-de-loin',
    kind: 'improved',
    title: 'Des versants plus vrais, même de loin',
    text: 'Vus du départ de l’Alpe, les versants ont leurs bosses et leurs creux, la roche ne se montre plus que sur les vraies falaises, et ses strates restent nettes au lieu de se brouiller en rayures.',
    icon: 'route',
  },
  {
    id: '2026-11-28-zzz-carrefour-lisible',
    kind: 'improved',
    title: 'Des carrefours lisibles',
    text: 'Quand quatre ou cinq routes s’offrent à toi, comme au Village en revenant en téléphérique, leurs noms s’affichent en entier avant que tu choisisses.',
    icon: 'route',
  },
  {
    id: '2026-11-28-zzzz-sortie-fluide',
    kind: 'improved',
    title: 'Une sortie plus fluide sur ordinateur portable',
    text: 'Sur un portable sans carte graphique dédiée, l’image ne se fige plus une fraction de seconde à chaque seconde : la route défile d’un trait.',
    icon: 'route',
  },
  {
    id: '2026-11-29-bluefy-ecran-allume',
    kind: 'improved',
    title: 'Sur iPad et iPhone, l’écran reste allumé',
    text: 'Dans Bluefy, l’écran ne s’éteint plus pendant ta séance, et si la recherche d’appareils est refusée, des étapes t’indiquent quoi vérifier.',
    icon: 'route',
  },
  {
    id: '2026-11-29-cardio-du-trainer',
    kind: 'improved',
    title: 'Le cardio qui passe par ton home trainer',
    text: 'Si ta ceinture est reliée à ton home trainer, ton cardio arrive avec lui, même en pilotage Wahoo ou Tacx, et l’écran Appareils te confirme qu’il n’y a rien d’autre à connecter.',
    icon: 'sync',
    target: { view: 'appareils', label: 'Voir mes appareils' },
  },
  {
    id: '2026-11-29-iphone-bluefy-ou-safari',
    kind: 'improved',
    title: 'Sur iPad et iPhone, le Bluetooth en un toucher',
    text: 'Un bouton ouvre Ma Moulinette directement dans Bluefy, et tu peux aussi rester dans Safari avec l’extension beacio.',
    icon: 'route',
  },
  {
    id: '2026-11-29-zz-gp-montreal',
    kind: 'new',
    title: 'Le Grand Prix de Montréal',
    text: 'Roule le circuit des pros autour du mont Royal sur le vrai tracé et le vrai relief : la côte Camillien-Houde, la Polytechnique, l’avenue Pagnuelo, puis le demi-tour et l’arrivée en montée sur l’avenue du Parc, 12,6 km par tour.',
    icon: 'route',
    target: { view: 'accueil', label: 'Choisir Montréal' },
  },
  {
    id: '2026-11-29-zzz-carte-lisible',
    kind: 'improved',
    title: 'Une carte des parcours plus lisible',
    text: 'Sur la carte d’un parcours, les noms des carrefours, des routes et les kilomètres se posent à côté du tracé et ne se recouvrent plus, même dans les boucles serrées du mont Royal.',
    icon: 'route',
  },
];
