/** Les étapes réelles du chargement du garage, dans l'ordre, chacune racontée comme un geste d'atelier. */
import { tr } from '../shared/i18n/tr';

const STAGES = [
  { stage: 'open', at: 0.05, label: tr('On ouvre le garage') }, // la page est là
  { stage: 'kit', at: 0.15, label: tr('Changement de pneu') }, // le garage et le moteur 3D se téléchargent
  { stage: 'models', at: 0.3, label: tr('Graissage de la chaîne') }, // les modèles : vélo, personnage
  { stage: 'room', at: 0.55, label: tr('Réglage du dérailleur') }, // la pièce, le tableau, l'affiche
  { stage: 'paint', at: 0.65, label: tr('Serrage des freins') }, // les matières se compilent
  { stage: 'image', at: 0.88, label: tr('On gonfle les pneus') }, // la première image
  { stage: 'wardrobe', at: 0.94, label: tr('On range la penderie') }, // les photos des pièces du vestiaire
] as const;

export type GarageStageName = (typeof STAGES)[number]['stage'];

export interface GarageLoadingScreen {
  /** `done` de 0 à 1. */
  show(done: number, step: string): void;
  hide(): void;
}

/** L'avancement du chargement du garage (docs/design/accueil-garage.md) : la barre ne recule jamais. */
export class GarageLoading {
  private index = 0;
  private done = 0;

  constructor(private readonly screen: GarageLoadingScreen) {}

  /** Au début, et à chaque retour de la sortie. */
  start(): void {
    this.index = 0;
    this.done = STAGES[0].at;
    this.render();
  }

  reach(stage: GarageStageName): void {
    const index = STAGES.findIndex((s) => s.stage === stage);
    if (index <= this.index) return;
    this.index = index;
    this.done = Math.max(this.done, STAGES[index]!.at);
    this.render();
  }

  /** Avancement (0 à 1) à l'intérieur de l'étape en cours, jusqu'à la suivante. */
  within(ratio: number): void {
    const from = STAGES[this.index]!.at;
    const to = STAGES[this.index + 1]?.at ?? 1;
    const done = from + (to - from) * Math.min(1, Math.max(0, ratio));
    if (done <= this.done) return;
    this.done = done;
    this.render();
  }

  finish(): void {
    this.screen.hide();
  }

  private render(): void {
    this.screen.show(this.done, STAGES[this.index]!.label);
  }
}
