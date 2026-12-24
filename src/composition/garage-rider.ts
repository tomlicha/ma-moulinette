import { GarageRiderSheet, type RiderSheetDeps } from '../app/garage-rider-sheet';
import { riderTag } from '../domain/garage/rider-tag';
import { GarageRiderView } from '../ui/home/garage-rider-view';
import { byId as $ } from '../ui/shared/dom';
import type { HeartRate } from './heart-rate';
import { saveRunPace } from './rider';
import type { Wiring } from './wiring';

/**
 * La fiche du coureur au garage et l'étiquette posée sur lui : ses valeurs, écrites par le même chemin que les fenêtres
 * « Mon coureur » et « Zones de course ». Ce qui touche à la scène et au panneau vient de garage-kit.ts.
 */
export function composeGarageRider(
  w: Wiring,
  o: {
    stage: RiderSheetDeps['stage'];
    view: RiderSheetDeps['view'];
    panel: { show(): void; hide(): void };
    tag(text: string): void;
  },
): GarageRiderSheet {
  let heart: HeartRate | undefined;
  const loadHeart = async () => (heart ??= await w.heartRate());
  /** Écrit un champ de la sortie et prévient ceux qui l'écoutent, comme la fiche « Mon coureur ». */
  const commit = (input: HTMLInputElement, value: number) => {
    input.value = String(value);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const values: RiderSheetDeps['values'] = {
    sport: () => w.devicesView.sport,
    chooseSport: (s) => w.devicesView.chooseSport(s),
    ftpW: () => w.readFtp(),
    massKg: () => w.riderInputs.massKg,
    massLocked: () => w.riderInputs.massInput.readOnly,
    setFtp: (v) => commit(w.riderInputs.ftpInput, v),
    setMass: (v) => commit(w.riderInputs.massInput, v),
    paceSPerKm: () => w.settings.runPace(),
    setPace: (v) => saveRunPace(w, v),
  };
  const sheet = new GarageRiderSheet({
    values,
    heart: {
      current: (sport) => heart?.zones.current()?.[sport],
      load: async () => void (await loadHeart()),
      set: (sport, scale) => void loadHeart().then((h) => h.zones.set(sport, scale)),
      import: (done) => void loadHeart().then((h) => h.open(done)),
    },
    stage: o.stage,
    view: o.view,
    panel: {
      show: (s) => {
        panelView.render(s);
        o.panel.show();
      },
      hide: () => o.panel.hide(),
    },
  });
  const panelView = new GarageRiderView($('garage-rider-body'), $('garage-rider-kicker'), sheet, w.wheel);
  w.riderChanged = () => {
    o.tag(riderTag(values.sport(), { ftpW: values.ftpW(), massKg: values.massKg(), paceSPerKm: values.paceSPerKm() }));
    sheet.refresh();
  };
  w.riderChanged();
  return sheet;
}
