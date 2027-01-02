'use strict';
// Quels scénarios de bout en bout un changement touche-t-il ? (voir README, « En CI »)
//
// Un scénario pilote toute l'application : il n'importe pas le code qu'il vérifie. Le lien « fichier → scénario » est donc
// écrit à la main ici, un bloc par scénario (globs : `*` = un nom de fichier, `**` = n'importe quelle profondeur).
// Garde-fous (impact.test.ts) : chaque scénario de scenarios/ a son bloc, et inversement.
//
// Règles de sélection (selectScenarios) :
//  1. un fichier de CORE (composition, stockage, outillage e2e, build…) change : tous les scénarios. Deux exceptions, jugées
//     sur le contenu avant/après : package.json dont seuls des scripts que les e2e n'exécutent pas ont changé ne réveille
//     rien ; ce fichier-ci, quand seuls des blocs de SCENARIOS ont changé, ne rejoue que les scénarios de ces blocs ;
//  2. sinon chaque fichier source (hors *.test.ts, hors docs) réveille les scénarios dont un glob le désigne ;
//  3. un fichier de src/ que personne ne désigne réveille la FUMÉE (démarrage + démarrage au pédalage) : on ne laisse
//     jamais un changement de code sans aucun scénario ;
//  4. les docs, tests unitaires et le catalogue des nouveautés ne réveillent rien.
// La nuit et à la demande, tout est joué (e2e.yml) : c'est le filet de ce qu'une carte incomplète laisserait passer.

const { isDeepStrictEqual } = require('node:util');

/** Scénarios joués par la fumée (règle 3). */
const SMOKE = ['boot', 'autostart'];

/** Un changement ici rejoue tout. */
const CORE = [
  'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig*.json', 'index.html', 'public/**',
  'src/main.ts', 'src/style.css', 'src/shared/**', 'src/env.d.ts',
  'src/composition/index.ts', 'src/composition/wiring.ts', 'src/composition/launch.ts', 'src/composition/platform.ts',
  'src/composition/screens.ts', 'src/infra/storage/**', 'src/ui/shared/**',
  'tools/e2e/lib.cjs', 'tools/e2e/run.cjs', 'tools/e2e/impact.cjs', 'tools/e2e/select.cjs',
  '.github/workflows/e2e.yml',
];

/** Ne réveille rien (règle 4). */
const IGNORED = [
  '**/*.test.ts', '**/*.md', 'docs/**', 'src/domain/whatsnew/**', 'src/app/whats-new*.ts', 'src/ui/whatsnew/**',
  'src/composition/whatsnew*.ts', 'src/server/**', 'worker/**', 'ios/**', 'samples/**', 'tools/audit/**', 'tools/perf/**',
  'tools/preview/**', 'tools/logs/**', 'tools/ci/**', 'tools/ios/**', 'tools/e2e/compare.mjs',
  '.github/workflows/!(e2e).yml', 'wrangler*.toml', 'eslint.config.js', 'capacitor.config.ts',
];

const SCENARIOS = {
  boot: ['src/composition/**', 'src/ui/home/**', 'src/app/settings-store.ts'],
  pages: ['public/*.html', 'public/pages.css', 'src/ui/home/home.css'],
  reprise: ['index.html', 'src/infra/offline/**'],
  autostart: [
    'src/app/{auto-start,ride-session,workout-session,trainer-controller,garage-departure}.ts', 'src/domain/workout/runner.ts',
    'src/composition/{departure-kit,ride,hud}.ts', 'src/ui/ride/{start-prompt-view,ride-controls-view,hud-presenter}.ts',
  ],
  app: [
    'src/app/{ride-session,workout-session,trainer-controller,manual-control,grade-controller,sensor-readings,ride-export,recap-sender,device-manager,settings-store}.ts',
    'src/domain/sim/**', 'src/domain/workout/{runner,erg-follower,zones,profile}.ts', 'src/domain/course/**',
    'src/infra/sensors/**', 'src/infra/export/**', 'src/render/**', 'src/ui/ride/**', 'src/ui/recap/**',
    'src/composition/{ride,trainer,hud,workout,recap,rider}.ts',
  ],
  resolution: ['src/render/core/{resolution-governor,resolution-memory,frame-cadence,shadow-relief,sun-shadow,quality}.ts', 'src/render/ride-view.ts'],
  gpu: ['src/render/**', 'src/app/ride-view-loader.ts', 'src/ui/ride/ride-loading-view.ts', 'src/composition/ride.ts'],
  recap: ['src/ui/recap/**', 'src/app/{recap-sender,ride-export,ride-carry-on}.ts', 'src/infra/export/**', 'src/composition/recap.ts', 'src/infra/net/activity-upload.ts'],
  account: [
    'src/app/{account-session,account-removal,rider-settings-sync,settings-store}.ts', 'src/ui/account/**', 'src/infra/net/{account,account-removal}.ts', 'src/infra/sync/**',
    'src/composition/{account,account-data,rider,garage-kit}.ts', 'src/infra/export/strava/**', 'src/ui/home/garage-*',
    'src/ui/editor/seances.css', // l'en-tête de Séances loge le bouton Strava
  ],
  garage: [
    'src/domain/garage/**', 'src/app/{garage-stage,garage-departure,view-prepared,first-stride}.ts', 'src/render/garage/**', 'src/render/riders/{garage-pose,rider-pose,run-pose,rider}.ts',
    'src/render/core/{assets,renderer,region-material,merge-static,garage-preload,precompile,release}.ts', 'src/assets/garage.glb', 'src/ui/home/**', 'src/ui/account/account-chip.ts',
    'src/composition/{garage,garage-kit,garage-rider,departure,departure-kit,account,devices,workout,wardrobe,rider}.ts', 'src/app/{device-manager,garage-rider-sheet}.ts', 'tools/assets/{avatar,build}.ts',
    'src/app/today-choice.ts', 'src/composition/today-kit.ts', 'src/domain/workout/{today-choice,schedule,schedule-labels}.ts',
    'src/app/garage-door.ts', 'src/ui/calendar/**', 'src/composition/{calendar,calendar-kit,online}.ts',
  ],
  gears: [
    'src/app/{virtual-gearbox,shift-controllers}.ts', 'src/infra/sensors/{zwift-click,shifter-registry}.ts', 'src/ui/ride/{gears-view,click-lost-view}.ts',
    'src/ui/devices/cog*',
    'src/domain/sim/virtual-gears.ts', 'src/composition/ride.ts',
  ],
  editor: [
    'src/ui/editor/**', 'src/domain/workout/**', 'src/app/{editor-session,workout-catalog}.ts', 'src/composition/workout.ts',
    'src/ui/home/home-workouts-*.ts',
  ],
  schedule: [
    'src/ui/editor/{library-view,planned-rows,plan-badge,workout-editor,lazy-editor}.ts', 'src/ui/editor/seances.css', 'src/ui/shared/day-tile.*',
    'src/domain/workout/{schedule,schedule-labels,library}.ts', 'src/app/{plan-progress,editor-session,workout-catalog}.ts',
    'src/ui/home/home-workouts-*.ts', 'src/composition/{workout,recap}.ts',
  ],
  finish: ['src/domain/workout/gate.ts', 'src/ui/ride/hud.css', 'src/render/world/{interval-gate,finish-garland}.ts', 'src/composition/{workout,recap}.ts', 'src/app/ride-carry-on.ts', 'src/ui/recap/**'],
  group: [
    'src/app/{group-session,group-departure,warm-up,follow-session,friends-list}.ts', 'src/domain/group/**', 'src/ui/online/**', 'src/ui/ride/{follow-view,near-riders,rider-tags}.ts',
    'src/infra/net/{world-client,group-protocol,protocol,friends,interpolation}.ts', 'src/composition/{group,online,online-kit,group-ride-kit,ride}.ts',
    'src/app/ride-session.ts', 'src/domain/sim/ride.ts', 'src/composition/virtual-riders.ts', 'src/render/riders/group-formation.ts',
    'src/render/core/chase-pack.ts', 'src/render/ride-view.ts', 'src/render/riders/leader-marker.ts',
  ],
  calendar: [
    'src/ui/calendar/**', 'src/composition/{calendar,calendar-kit,garage-kit,group,online-kit}.ts', 'src/app/{events-book,group-session,invite-flow}.ts',
    'src/domain/group/{calendar,ics}.ts', 'src/infra/net/{events,events-protocol,world-client,group-protocol,protocol}.ts',
    'src/domain/garage/**', 'src/render/garage/{garage-room,garage-view,garage-textures}.ts', 'src/ui/home/garage-spots.ts',
    'src/app/today-choice.ts', 'src/domain/workout/today-choice.ts', 'src/composition/{workout,today-kit,recap}.ts',
    'src/app/garage-door.ts', 'src/ui/home/{garage-visitors-view.ts,garage-door.css}', 'src/composition/online.ts',
    'src/app/{ride-wall,wall-plan,wall-invite,poster-share}.ts', 'src/composition/{ride-wall,wall-forms,plan-ride,poster-share}.ts', 'src/domain/group/{ride-wall,ride-actions,plan-days}.ts', 'src/render/garage/{ride-poster,session-mounts,garage-camera}.ts',
    'src/infra/share/**',
  ],
  online: [
    'src/app/{group-session,group-departure,warm-up,friends-list,ride-session}.ts', 'src/domain/group/**', 'src/ui/online/**',
    'src/infra/net/{world-client,group-protocol,protocol,friends,interpolation}.ts', 'src/composition/{group,online,online-kit,group-ride-kit,ride,recap}.ts',
    'src/app/ride-carry-on.ts', 'src/ui/recap/{recap,carry-on-text}.ts',
  ],
  tenue: [
    'src/domain/progress/wardrobe/look.ts', 'src/app/{look-announcer,garage-door}.ts', 'src/composition/{presence,presence-kit,run,ride,online,garage-kit,wardrobe}.ts',
    'src/render/riders/{others,others-model,rider-kit,rider,runner,chest-logo,suit-print,light-assets}.ts', 'src/render/garage/{garage-outside,garage-view}.ts',
    'src/render/core/{precompile,over-frames,bike-options}.ts', 'src/render/ride-view.ts',
    'src/infra/net/{world-client,stay-visible,group-protocol,protocol}.ts', 'src/ui/ride/{rider-tags,near-riders}.ts', 'src/ui/home/garage-visitors-view.ts',
  ],
  passing: [
    'src/domain/sim/{passing,lane-fit,lane-motion}.ts', 'src/render/{ride-view.ts,core/chase-lane.ts,riders/{traffic,others,others-model,road-pose}.ts}',
    'src/infra/net/{world-client,protocol,interpolation}.ts', 'src/composition/{hud,online}.ts',
  ],
  route: [
    'src/app/{group-session,group-departure}.ts', 'src/domain/group/**', 'src/domain/course/{network,network-map,route,hairpins,road-features,track}.ts',
    'src/infra/net/{world-client,group-protocol,protocol}.ts', 'src/ui/ride/ride-map*.ts', 'src/composition/{group,online-kit,group-ride-kit}.ts',
  ],
  integrations: [
    'src/ui/account/{final-surge,trainingpeaks}-dialog.ts', 'src/ui/account/integration-events.ts', 'src/app/{final-surge,trainingpeaks,provider}-*.ts',
    'src/infra/integrations/**', 'src/infra/net/{final-surge,trainingpeaks,integration-error}.ts', 'src/composition/account.ts', 'src/ui/home/garage-journey*',
  ],
  garmin: [
    'src/ui/account/garmin-dialog.ts', 'src/ui/editor/garmin-send-dialog.ts', 'src/ui/ride/garmin-export-button.ts', 'src/app/garmin-*.ts',
    'src/domain/workout/garmin.ts', 'src/infra/net/garmin.ts', 'src/composition/account.ts', 'src/ui/home/garage-journey*',
  ],
  intervals: [
    'src/ui/account/intervals-dialog.ts', 'src/ui/editor/intervals-send-dialog.ts', 'src/app/intervals-*.ts', 'src/domain/workout/intervals.ts',
    'src/infra/net/{intervals,intervals-status}.ts', 'src/infra/integrations/intervals/**', 'src/composition/account.ts', 'src/ui/home/garage-journey*',
  ],
  nolio: [
    'src/ui/account/nolio-dialog.ts', 'src/ui/editor/{platform,nolio}-send*.ts', 'src/app/nolio*.ts', 'src/app/ride-export.ts',
    'src/domain/workout/{nolio,log-platforms}.ts', 'src/infra/net/{nolio,nolio-status}.ts', 'src/infra/integrations/nolio/**',
    'src/ui/ride/export-buttons.ts', 'src/composition/{account,recap}.ts', 'src/ui/home/garage-journey*',
  ],
  planreturn: [
    'src/app/{plan-return,plan-progress,provider-sync,provider-auto-sync,provider-import,final-surge-sync,recap-sender}.ts', 'src/domain/workout/plan-return.ts',
    'src/ui/recap/**', 'src/infra/integrations/**', 'src/composition/recap.ts',
  ],
  ridelog: [
    'src/app/{ride-keeper,ride-session,workout-session}.ts', 'src/domain/progress/**', 'src/domain/sim/journey.ts',
    'src/infra/sync/rides-*.ts', 'src/composition/{ride-log,ride-log-kit,account}.ts',
  ],
  lastride: [
    'src/app/{last-ride-backup,last-ride-sync,ride-export}.ts', 'src/infra/net/last-ride.ts', 'src/infra/export/**', 'src/domain/progress/last-ride.ts',
    'src/domain/course/geo.ts',
    'src/ui/home/{last-ride*,home.css}', 'src/composition/{last-ride,last-ride-kit,account,recap}.ts',
  ],
  progress: [
    'src/domain/progress/**', 'src/ui/progress/**', 'src/ui/recap/**', 'src/composition/{progress,progress-kit,recap,rider,ride-log,ride-log-kit,wardrobe,devices}.ts',
    'src/app/{wardrobe-keeper,challenge-watch,ride-keeper}.ts', 'src/ui/ride/hud.{ts,css}', 'src/render/riders/{rider-stage,rider-portrait,rider-portrait-render}.ts', 'src/render/core/region-material.ts',
    'src/ui/home/home.css', 'src/ui/account/account-chip.ts', 'src/composition/garage-rider.ts', 'src/app/garage-rider-sheet.ts',
  ],
  levelup: [
    'src/domain/progress/**', 'src/ui/progress/{level-bar,level-party,party-queue,fireworks-model}*', 'src/app/{level-watch,ride-keeper}.ts',
    'src/composition/{progress,progress-kit,ride-log,ride-log-kit}.ts', 'src/ui/ride/{hud.ts,hud.css,sortie.css}',
  ],
  segments: [
    'src/domain/segments/**', 'src/app/{segment-*,hall-of-fame}.ts', 'src/ui/ride/{segment-*,segment.css}', 'src/ui/segments/**', 'src/composition/segments*.ts',
    'src/render/world/segment-arches.ts', 'src/ui/ride/ride-map.ts', 'src/composition/ride-log-kit.ts',
  ],
  casque: [
    'src/domain/progress/wardrobe/**', 'src/ui/home/garage-wardrobe-*.ts', 'src/ui/progress/{closet-model,piece-art,piece-tile-art}.ts', 'src/app/{garage-dressing,dressing-state}.ts',
    'src/render/core/{helmet-assets,region-material,asset-contract}.ts', 'src/render/riders/{helmet-swap,rider,light-assets,piece-framing,piece-studio,posed-figure,rider-stage}.ts',
    'src/render/garage/garage-rider.ts', 'src/assets/helmet-{climb,chrono,screen,leather,retro,tt89}.glb', 'tools/assets/{helmet,helmet-cage,helmet-glb,head}.ts',
  ],
  tribike: [
    'src/domain/progress/wardrobe/**', 'src/ui/home/garage-wardrobe-*.ts', 'src/ui/progress/{closet-model,piece-art,piece-tile-art}.ts', 'src/app/garage-dressing.ts',
    'src/render/core/{assets,bike-options,region-material}.ts', 'src/render/riders/{rider,piece-framing,piece-studio,piece-shots,posed-figure,rider-stage}.ts',
    'src/render/garage/{garage-view,garage-bike,garage-rider}.ts', 'src/render/ride-view.ts', 'src/composition/{garage-kit,wardrobe}.ts', 'src/assets/bike-tri.glb',
    'tools/assets/{tri-bike,bike}.ts',
  ],
  boutique: [
    'src/domain/progress/credits/**', 'src/domain/progress/wardrobe/**', 'src/ui/home/garage-wardrobe-*.ts', 'src/app/garage-dressing.ts',
    'src/ui/progress/{closet-model,closet-screen,dialog-life,drops-balance,mirror-stage,wardrobe-screen,piece-art,piece-tile-art,progress-text,recap-progress}.ts',
    'src/ui/progress/{drops-balance,wardrobe-screen}.css', 'src/composition/{garage-kit,progress-kit,wardrobe-screen-kit}.ts',
    'src/render/core/{assets,wheel-swap}.ts', 'src/assets/{bike-classic,wheels-deep}.glb', 'tools/assets/{bike-classic,wheels-deep,bike}.ts',
  ],
  balance: [
    'src/domain/balance/**', 'src/app/power-meter-link.ts', 'src/infra/sensors/{power-meter,simulated-power-meter}.ts', 'src/infra/sensors/protocols/decoders.ts',
    'src/ui/devices/power-meter*', 'src/ui/ride/{meter-card*,hud*}', 'src/composition/power-meter.ts',
  ],
  devices: [
    'src/ui/devices/**', 'src/app/{device-manager,settings-store}.ts', 'src/infra/sensors/**', 'src/domain/devices/**', 'src/composition/devices.ts',
    'src/ui/home/home-devices-chips.ts',
  ],
  bluetooth: [
    'src/app/{bluetooth-status,connection-reporter,launch-reporter,power-loss-diagnostics,cog-diagnostics,drop-diagnostics}.ts', 'src/ui/devices/bluetooth-*.ts',
    'src/app/{grade-controller,trainer-controller,workout-session}.ts',
    'src/infra/sensors/ble/**', 'src/infra/telemetry/**', 'src/composition/bluetooth.ts', 'tools/e2e/scenarios/bluefy.cjs',
  ],
  bluefy: ['src/infra/sensors/ble/**', 'src/composition/{bluetooth,browser-gate}.ts', 'src/infra/native/**'],
  gate: ['src/composition/browser-gate.ts', 'src/infra/sensors/ble/bluetooth-support.ts', 'src/infra/native/**', 'src/ui/devices/**'],
  carte: [
    'src/domain/course/**', 'src/app/{world-map-session,garage-stage}.ts', 'src/ui/home/world-map/**', 'src/ui/home/{course-*,home-course-art,home-view,garage-panels}.ts',
    'src/composition/{world-map,garage-kit}.ts',
  ],
  alpe: ['src/domain/course/**', 'src/ui/home/{course-*,home-course-art}.ts'],
  tremblant: ['src/domain/course/**', 'src/ui/home/{course-*,home-course-art}.ts', 'src/render/world/{tremblant-*,road-signs,real-buildings,near-field,nearby-instances,storefront-parts,street-parts,part-shapes}.ts'],
  montreal: ['src/domain/course/**', 'src/ui/home/{course-*,home-course-art}.ts', 'src/render/world/{city-*,road-signs,nearby-instances,street-*,winter-{street,parts},race-day*,crowd,cross-*,junction-items,storefront*,terraces,mural-parts,block-letters,part-shapes}.ts'],
  noel: ['src/render/world/{christmas,christmas-layout,fairy-lights,world-layout}.ts'],
  monde: ['src/render/world/{decor,terrain,world,vegetation}.ts', 'src/render/core/{palette,ambiance,renderer,geometry-utils}.ts', 'src/render/ride-view.ts', 'src/composition/ride.ts'],
  hiver: [
    'src/domain/season/winter.ts', 'src/render/world/{winter,snow-cover,snowfall,terrain,decor,world,ground-wear,city-buildings,real-buildings,real-sites,real-mountains,ski-area}.ts',
    'src/render/ride-view.ts', 'src/composition/{ride,platform,screens}.ts', 'src/ui/home/{home-view,course-selection}.ts', 'src/domain/course/courses/{montreal,tremblant}.ts',
  ],
  son: [
    'src/domain/sound/**', 'src/app/{soundscape,sound-settings,garage-scape}.ts', 'src/infra/audio/**', 'src/composition/{sound,sound-kit}.ts', 'src/ui/ride/{sound-view,ride-menu}.ts',
    'src/render/riders/others-model.ts', 'src/render/ride-view.ts', 'src/render/world/surroundings.ts', 'src/assets/sounds/**',
    'src/render/garage/{garage-view,garage-rider,garage-doorway}.ts', 'src/composition/garage-kit.ts', 'src/app/door-world.ts',
  ],
  journey: ['src/ui/home/garage-journey*', 'src/ui/account/{account-chip,connection-rows,integration-events}.ts', 'src/composition/{garage-kit,account}.ts'],
  langues: [
    'src/domain/language/**', 'src/app/language-choice.ts', 'src/composition/language.ts', 'src/ui/shared/language-offer.*',
    'src/ui/home/{language-select-view.ts,garage-menu.css,garage-menu-view.ts}', 'tools/i18n/**', 'src/composition/garage-kit.ts',
  ],
  news: ['src/ui/whatsnew/**', 'src/app/{whats-new,whats-new-marks}.ts', 'src/composition/{whatsnew,whatsnew-ready}.ts', 'src/domain/whatsnew/{entries,unseen}.ts'],
  demenagement: ['worker/front-door.ts', 'tools/offline/departure.mjs', 'tools/offline/sw.js'],
  update: [
    'src/app/app-updater.ts', 'src/infra/offline/**', 'src/ui/shared/update-chip.*', 'src/ui/shared/update-invite*', 'src/app/{update-invite,incoming-news}.ts', 'src/composition/{update,update-invite,platform}.ts', 'tools/offline/**',
    'tools/news/**', 'src/infra/net/news-feed.ts', 'src/domain/whatsnew/incoming.ts', 'src/ui/whatsnew/{news-card-body.ts,whats-new-art.ts,whatsnew.css}',
  ],
  runzones: [
    'src/ui/devices/run-zones{-view.ts,.css}', 'src/composition/{run-zones,rider,heart-rate}.ts', 'src/app/{settings-store,heart-rate-zones}.ts',
    'src/domain/run/{pace,pace-zones,runner-params}.ts', 'src/domain/hr/**', 'src/ui/devices/rider-profile.ts',
    'src/app/garage-rider-sheet.ts', 'src/composition/{garage-rider,garage-kit,progress-kit}.ts', 'src/ui/home/garage-rider*',
  ],
  runcalib: [
    'src/ui/recap/**', 'src/app/{run-calibrator,settings-store,ride-export}.ts', 'src/domain/run/calibration.ts', 'src/infra/export/recorder.ts',
    'src/infra/sensors/run-sensors.ts', 'src/composition/{recap,run-garage}.ts',
  ],
  hrzones: [
    'src/domain/hr/**', 'src/app/heart-rate-zones.ts', 'src/composition/{heart-rate,devices}.ts', 'src/ui/devices/hr-zones{-view.ts,.css}',
    'src/infra/net/hr-zones.ts', 'src/infra/export/strava/zones.ts', 'src/infra/integrations/intervals/hr-zones.ts', 'src/ui/ride/{hud,hud-presenter}.ts',
  ],
  cabines: [
    'src/render/world/cabins/**', 'src/render/world/{cable-car,sky-road,world}.ts', 'src/render/ride-view.ts',
    'src/render/core/{ambiance,precompile}.ts', 'src/domain/course/courses/{arc-en-ciel,alpe-dhuez}.ts',
  ],
  'panneau-seance': ['src/ui/ride/{hud,hud-model}.ts', 'src/ui/ride/hud.css', 'src/style.css', 'src/composition/{hud,workout}.ts'],
  run: [
    'src/domain/run/**', 'src/app/run-session.ts', 'src/composition/run.ts', 'src/render/riders/{runner,run-pose}.ts',
    'src/infra/sensors/{footpod,treadmill,simulated-treadmill,run-kit,run-sensors}.ts', 'src/infra/sensors/protocols/{running,walkingpad}.ts',
    'src/ui/ride/{hud,hud-model,hud-presenter}.ts', 'src/ui/devices/**', 'src/ui/home/home-view.ts',
  ],
  stade: [
    'src/domain/course/athletics-track.ts', 'src/render/world/{athletics-infield,velodrome}.ts', 'src/render/ride-view.ts',
    'src/ui/home/{course-picker,course-selection,home-view,home-course-art,home-scenes}.ts',
  ],
  coquille: ['src/infra/sensors/ble/{install-native-bluetooth,native-bluetooth,uuid}.ts', 'src/infra/native/**', 'src/ui/devices/device-chooser.*', 'src/ui/devices/devices-view.ts', 'src/ui/account/account-chip.ts', 'src/app/account-session.ts'],
};

// Chaque scénario est aussi réveillé par son propre fichier.
for (const name of Object.keys(SCENARIOS)) SCENARIOS[name].push(`tools/e2e/scenarios/${name}.cjs`);

/** Étapes de e2e.yml : la vue 3D en rendu continu (--out .e2e/3d), et les longs (desktop seulement, nuit et à la demande). */
const THREE_D = ['app', 'gpu', 'monde', 'cabines', 'son'];
const LONG = ['recap'];
/**
 * Scénarios qui suivent l'horloge réelle (un groupe créé « en retard » pour arriver à 300 m d'un carrefour, des dépassements
 * qui durent quelques secondes, la fin d'une séance, la cadence des images de la vue) : joués SEULS, un à la fois, dans le job de la vue 3D. Mesure du 17 décembre
 * 2026 : sur un processeur partagé à 3 scénarios ils échouaient deux fois de suite (sur mac surtout, densité 2).
 * Depuis le 23 décembre 2026 aussi : `bluetooth` (10 s de puissance nulle puis des envois attendus à l'heure ; sur mac, 325 s
 * et un échec contre 129 s les jours où il passe) et les vues de Montréal, la ville la plus lourde à construire (`montreal`,
 * `hiver` : sur iPad à 3, pas prête au bout de 150 s).
 * `online` : son invitation s'efface au bout de 20 s et le grand décompte du départ dure 10 s d'horloge réelle, écran Sortie
 * ouvert ; une page figée par les voisins les laisse passer sans les voir.
 * `progress` : son bandeau de défi vient après 30 s de sortie comptées, qui avancent au rythme des images ; sur mac à 3,
 * processeur à 99 %, plus de 3 min deux fois de suite (24 décembre 2026, 831 s).
 * `tenue` : deux vues 3D (garage et route) et des coureurs à préparer ; à 3 sur iphone13 et ipad, la vue de la route n'était
 * pas prête au bout de 600 s au premier essai (24 décembre 2026).
 */
const ALONE = ['route', 'group', 'online', 'passing', 'finish', 'resolution', 'bluetooth', 'montreal', 'hiver', 'levelup', 'progress', 'tenue', 'segments'];
/**
 * Joués seuls aussi, mais à la suite de la perte GPU : le job « seuls » durait déjà 47 à 50 min sur iPad (24 décembre 2026),
 * sur 60 permises ; celui de la perte GPU, 35 min au plus. Un job de plus par appareil dépasserait les machines du compte.
 */
const AFTER_GPU = ['tenue'];
/**
 * Sous WebKit, le job « seuls » durait 40 à 60 min, et plus avec un seul second essai (25 décembre 2026) : ces trois-là, les plus
 * longs (construction de la vue 3D sans carte graphique), y ont leur propre job, joué en parallèle.
 * Sur mac aussi (30 décembre 2026) : à densité 2, son job « seuls » (29 à 35 min) était le plus long de toute la suite.
 */
const HEAVY = ['resolution', 'levelup', 'cabines', 'segments'];

/** Glob → RegExp : `**` traverse les dossiers, `*` et `?` non ; `{a,b}` = alternative ; `!(x)` = tout nom sauf x. */
function globToRegExp(glob) {
  let re = '';
  let depth = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') {
        i++;
        re += '(?:.*/)?';
      } else re += '.*';
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') {
      depth++;
      re += '(?:';
    } else if (c === '}') {
      depth--;
      re += ')';
    } else if (c === ',' && depth > 0) re += '|';
    else if (c === '!' && glob[i + 1] === '(') {
      const end = glob.indexOf(')', i);
      re += `(?!${glob.slice(i + 2, end)}(?![\\w-]))[^/]*`;
      i = end;
    } else re += c.replace(/[.+^$|()[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

const compiled = (globs) => globs.map(globToRegExp);
const matches = (res, file) => res.some((re) => re.test(file));

/** Les scripts de package.json que la CI des e2e exécute : `npm ci` puis `npm run e2e`. */
const E2E_SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepare', 'pree2e', 'e2e', 'poste2e'];

/** package.json : le changement peut-il se voir dans les e2e ? Tout compte, sauf les autres scripts. */
function packageMatters(before, after) {
  const seen = (source) => {
    const { scripts = {}, ...rest } = JSON.parse(source);
    return { ...rest, scripts: E2E_SCRIPTS.map((name) => scripts[name] ?? null) };
  };
  return !isDeepStrictEqual(seen(before), seen(after));
}

const BLOCKS = /^const SCENARIOS = \{$[\s\S]*?^\};$/m;

/** Ce fichier a changé : les scénarios dont le bloc diffère, ou `null` si les règles de sélection elles-mêmes ont changé. */
function changedBlocks(before, after) {
  const rules = (source) => source.replace(/\r\n/g, '\n').replace(BLOCKS, '');
  if (rules(before) !== rules(after)) return null;
  const blocks = (source) => {
    const module = { exports: {} };
    new Function('module', 'require', source)(module, require);
    return module.exports.SCENARIOS;
  };
  const was = blocks(before);
  const is = blocks(after);
  return Object.keys(is).filter((name) => !isDeepStrictEqual(was[name], is[name]));
}

const SELF = 'tools/e2e/impact.cjs';

/**
 * Les deux exceptions de la règle 1 : les scénarios que le changement de `file` réveille, ou `null` s'il faut tout rejouer.
 * Sans le contenu avant/après (fichier nouveau, illisible), on rejoue tout.
 */
function judgeByContent(file, read) {
  if (!read || (file !== 'package.json' && file !== SELF)) return null;
  try {
    const { before, after } = read(file);
    if (file === SELF) return changedBlocks(before, after);
    return packageMatters(before, after) ? null : [];
  } catch {
    return null;
  }
}

/**
 * @param {string[]} changedFiles
 * @param {{ read?: (file: string) => { before: string, after: string } }} [options]
 * @returns {{ all: boolean, names: string[], reason: Record<string, string[]> }}
 */
function selectScenarios(changedFiles, { read, scenarios = SCENARIOS, core = CORE, ignored = IGNORED, smoke = SMOKE } = {}) {
  const files = changedFiles.map((f) => f.replace(/\\/g, '/').trim()).filter(Boolean);
  const coreRe = compiled(core);
  const ignoredRe = compiled(ignored);
  const byScenario = Object.entries(scenarios).map(([name, globs]) => [name, compiled(globs)]);
  const reason = {};
  const picked = new Set();
  const add = (name, file) => {
    picked.add(name);
    (reason[name] ||= []).push(file);
  };
  let all = false;
  for (const file of files) {
    if (matches(coreRe, file)) {
      const woken = judgeByContent(file, read);
      if (woken) {
        for (const name of woken) if (name in scenarios) add(name, file);
        continue;
      }
      all = true;
      (reason['*'] ||= []).push(file);
      continue;
    }
    if (matches(ignoredRe, file)) continue;
    let hit = false;
    for (const [name, res] of byScenario) {
      if (matches(res, file)) {
        add(name, file);
        hit = true;
      }
    }
    if (hit) continue;
    if (file.startsWith('src/') || file.startsWith('tools/e2e/')) for (const name of smoke) add(name, file);
  }
  const names = all ? Object.keys(scenarios) : Object.keys(scenarios).filter((n) => picked.has(n));
  return { all, names, reason };
}

/** Découpe en étapes de e2e.yml : rapides (en parallèle), vue 3D, joués seuls, longs. */
function splitSteps(names) {
  return {
    fast: names.filter((n) => !THREE_D.includes(n) && !LONG.includes(n) && !ALONE.includes(n)),
    threeD: names.filter((n) => THREE_D.includes(n)),
    alone: names.filter((n) => ALONE.includes(n)),
    long: names.filter((n) => LONG.includes(n)),
  };
}

/** Profils de CI et leur moteur : un job par profil et par étape (voir e2e.yml). */
const CI_PROFILES = [
  { profile: 'desktop', engine: 'chromium' },
  { profile: 'mac', engine: 'chromium' },
  { profile: 'pixel9', engine: 'chromium' },
  { profile: 'iphone13', engine: 'webkit' },
  { profile: 'ipad', engine: 'webkit' },
];

/**
 * Scénarios « rapides » joués à la fois dans un job (`run.cjs --workers`). Ils passent leur temps à charger l'accueil, dont la
 * 3D est dessinée par le processeur (pas de GPU sur un runner). Mesures du 17 décembre 2026, runners de 4 cœurs : à 3 le
 * processeur est occupé à plus de 90 % (téléphones : durées individuelles inchangées, 3 fois plus vite ; desktop, mac, iPad :
 * chaque scénario s'étire de ×1,5 à ×2, le job gagne 30 à 40 %) ; à 5 il est saturé et les gestes dépassent leurs délais.
 * La vue 3D en rendu continu, la perte GPU et le récapitulatif : un seul à la fois, leurs délais sont ceux du cycliste.
 */
const RAPIDES_WORKERS = 3;

/**
 * Matrice de jobs de e2e.yml : un job par (profil, étape) qui a des scénarios à jouer. Les étapes d'un même appareil
 * tournent en parallèle, pas l'une après l'autre : le job le plus long ne dure que la plus longue des étapes.
 * Le récapitulatif ne se joue que sur desktop (pas encore mesuré sur les quatre autres profils).
 */
function buildMatrix(steps) {
  const parts = [
    { part: 'rapides', names: steps.fast, only: null },
    // `gpu` (4 reconstructions de la vue, ~500 s sous WebKit sans GPU) a son job : il ne retarde pas `app`.
    // La vue 3D en rendu continu et les scénarios de l'horloge réelle : un seul à la fois, la machine pour eux.
    { part: 'seuls', names: [...steps.threeD.filter((n) => n !== 'gpu'), ...(steps.alone ?? []).filter((n) => !AFTER_GPU.includes(n))], only: null },
    { part: 'perte GPU', names: [...steps.threeD.filter((n) => n === 'gpu'), ...(steps.alone ?? []).filter((n) => AFTER_GPU.includes(n))], only: null },
    { part: 'récapitulatif', names: steps.long, only: 'desktop' },
  ];
  const include = [];
  for (const { part, names, only } of parts) {
    if (!names.length) continue;
    for (const p of CI_PROFILES) {
      if (only && p.profile !== only) continue;
      const job = (part, list, dir) => include.push({ ...p, part, scenarios: list.join(' '), workers: part === 'rapides' ? RAPIDES_WORKERS : 1, out: `.e2e/${dir}` });
      const heavy = part === 'seuls' && (p.engine === 'webkit' || p.profile === 'mac') ? names.filter((n) => HEAVY.includes(n)) : [];
      const rest = names.filter((n) => !heavy.includes(n));
      if (rest.length) job(part, rest, { rapides: 'last', seuls: '3d', 'perte GPU': 'gpu', 'récapitulatif': 'long' }[part]);
      if (heavy.length) job('seuls lourds', heavy, '3d-lourds');
    }
  }
  return { include };
}

module.exports = { SCENARIOS, CORE, IGNORED, SMOKE, THREE_D, LONG, ALONE, AFTER_GPU, HEAVY, CI_PROFILES, globToRegExp, packageMatters, changedBlocks, selectScenarios, splitSteps, buildMatrix, RAPIDES_WORKERS };
