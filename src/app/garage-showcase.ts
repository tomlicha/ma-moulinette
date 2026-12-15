import { stepPlace } from '../domain/garage/showcase';
import type { ChallengeState } from '../domain/progress/challenges/challenges';

/** Ce que le panneau de la vitrine montre : les défis, et la place choisie. */
export interface ShowcaseState {
  states: readonly ChallengeState[];
  selected: number;
}

export type PlaceKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

export interface ShowcaseDeps {
  states(): readonly ChallengeState[];
  stage: { visit(spot: 'board'): void; leave(): void };
  view: { setFocus(f: 'room' | 'showcase'): void; highlight(index: number | undefined): void };
  panel: { show(s: ShowcaseState): void; hide(): void };
}

/**
 * La vitrine des défis du garage (docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md) : il s'approche du
 * tableau pour la regarder, la caméra monte vers elle ; la place choisie s'éclaire et le panneau la raconte. Au départ,
 * le premier défi à mi-chemin, sinon le premier ; le carnet qui change garde le même défi choisi.
 */
export class GarageShowcase {
  private open_ = false;
  private states: readonly ChallengeState[] = [];
  private selected = 0;

  constructor(private readonly deps: ShowcaseDeps) {}

  get isOpen(): boolean {
    return this.open_;
  }

  /** Ouvre la vitrine, sur le défi `id` s'il est donné ; déjà ouverte, elle va à ce défi. */
  open(id?: string): void {
    const states = this.deps.states();
    const at = id === undefined ? -1 : states.findIndex((s) => s.challenge.id === id);
    if (this.open_) {
      this.states = states;
      if (at >= 0) this.selected = at;
      return this.show();
    }
    this.open_ = true;
    this.states = states;
    this.selected = at >= 0 ? at : Math.max(0, states.findIndex((s) => s.hinted));
    this.deps.stage.visit('board');
    this.deps.view.setFocus('showcase');
    this.show();
  }

  select(index: number): void {
    if (!this.open_ || index < 0 || index >= this.states.length) return;
    this.selected = index;
    this.show();
  }

  step(key: PlaceKey): void {
    if (this.open_) this.select(stepPlace(this.selected, key, this.states.length));
  }

  /** Le carnet a changé : les places suivent, le même défi reste choisi (ou la place la plus proche). */
  refresh(): void {
    if (!this.open_) return;
    const id = this.states[this.selected]?.challenge.id;
    this.states = this.deps.states();
    const at = this.states.findIndex((s) => s.challenge.id === id);
    this.selected = at >= 0 ? at : Math.max(0, Math.min(this.selected, this.states.length - 1));
    this.show();
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false; // d'abord : le panneau qui se cache peut rappeler close()
    this.deps.view.highlight(undefined);
    this.deps.view.setFocus('room');
    this.deps.stage.leave();
    this.deps.panel.hide();
  }

  private show(): void {
    this.deps.view.highlight(this.selected);
    this.deps.panel.show({ states: this.states, selected: this.selected });
  }
}
