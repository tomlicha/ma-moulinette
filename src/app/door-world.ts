/** Ce que la porte du garage demande à la page. */
export interface DoorWorldDeps {
  /** La vue 3D de la route, prête à montrer sans rien compiler ; rejette quand on y renonce. */
  worldReady(): Promise<unknown>;
  /** Le trajet au départ du parcours choisi (et le monde qui va avec). */
  place(): void;
  setDoor(s: 'off' | 'closed' | 'open'): void;
  /** Le rideau est tout en bas. */
  doorDown(): boolean;
  /** La route sous le garage, ancrée au départ, et dessinée. */
  show(): void;
  /** La route n'est plus montrée ni dessinée. */
  hide(): void;
  /** La route reste à l'écran : l'écran Sortie la prend. */
  pass(): void;
}

/**
 * Le monde se montre-t-il en direct derrière la porte ? Sans carte graphique, non : le composer sous le garage bloque la page
 * des secondes ; la porte garde son décor peint. `forced` : le scénario de bout en bout qui teste la porte, sur un runner sans GPU.
 */
export const liveDoor = (softwareRendering: boolean, forced = false): boolean => !softwareRendering || forced;

type State = 'away' | 'closing' | 'loading' | 'open' | 'failed';

/**
 * La porte du garage ouverte sur le monde du parcours (docs/superpowers/specs/2026-12-09-porte-monde-vivant-design.md) :
 * baissée tant que le monde se prépare, levée sur lui ensuite ; elle se referme seulement pour changer de monde ou de
 * place, jamais au départ.
 */
export class DoorWorld {
  private state: State = 'away';
  private visible = false;
  /** Ce qui était derrière la porte est encore bon : au retour sur l'accueil, elle ne se referme pas. */
  private current = false;
  private generation = 0;
  private place: (() => void) | undefined;
  private deferred: (() => void) | undefined;
  private waiters: { ok: () => void; ko: (e: unknown) => void }[] = [];
  private error: unknown;

  constructor(private readonly deps: DoorWorldDeps) {}

  get isOpen(): boolean {
    return this.state === 'open';
  }

  /** Se tient quand la porte est levée sur le monde ; rejette s'il est indisponible. */
  opened(): Promise<void> {
    if (this.state === 'open') return Promise.resolve();
    if (this.state === 'failed') return Promise.reject(this.error);
    return new Promise((ok, ko) => this.waiters.push({ ok, ko }));
  }

  /** Le garage est à l'écran, ou ne l'est plus. */
  setVisible(on: boolean): void {
    if (on === this.visible) return;
    this.visible = on;
    if (this.state === 'failed') return this.deps.setDoor(on ? 'off' : 'closed');
    if (on) return this.current ? this.open() : this.load();
    this.generation++;
    if (this.state === 'open' || this.state === 'closing') this.deps.hide();
    this.state = 'away';
    this.flush();
  }

  /** Autre parcours, ou autre place (`place` : derrière un ami) : le rideau descend avant que quoi que ce soit change. */
  change(place?: () => void): void {
    this.place = place;
    this.current = false;
    if (!this.visible || this.state === 'failed') return place?.();
    if (this.state === 'loading') return this.load();
    this.close();
  }

  /** La vue est jetée (GPU perdu, autre monde demandé ailleurs) : la place voulue ne change pas. */
  invalidate(): void {
    this.current = false;
    if (this.state === 'open') this.close();
  }

  /** À chaque image du garage : le rideau est-il en bas ? */
  tick(): void {
    if (this.state === 'closing' && this.deps.doorDown()) this.load();
  }

  /** Ce qui refait la vue attend que le rideau soit en bas : il la couvre. */
  defer(rebuild: () => void): void {
    if (this.state === 'closing') this.deferred = rebuild;
    else rebuild();
  }

  /** On sort par la porte : la route est à l'écran, elle y reste. */
  pass(): void {
    if (this.state !== 'open') return;
    this.state = 'away';
    this.visible = this.current = false;
    this.place = undefined;
    this.generation++;
    this.deps.pass();
  }

  private close(): void {
    this.generation++;
    this.state = 'closing';
    this.deps.setDoor('closed');
    this.tick();
  }

  private load(): void {
    const gen = ++this.generation;
    if (this.state === 'closing') this.deps.hide();
    this.state = 'loading';
    this.deps.setDoor('closed');
    this.flush();
    (this.place ?? this.deps.place)();
    // La place a pu refaire la vue et relancer le chargement : seul le dernier compte.
    if (gen !== this.generation) return;
    this.deps.worldReady().then(
      () => {
        if (gen === this.generation) this.open();
      },
      (e: unknown) => {
        if (gen === this.generation) this.fail(e);
      },
    );
  }

  private open(): void {
    this.state = 'open';
    this.current = true;
    this.deps.show();
    this.deps.setDoor('open');
    for (const w of this.waiters.splice(0)) w.ok();
  }

  private fail(e: unknown): void {
    this.state = 'failed';
    this.error = e;
    this.deps.setDoor('off');
    for (const w of this.waiters.splice(0)) w.ko(e);
  }

  private flush(): void {
    const run = this.deferred;
    this.deferred = undefined;
    run?.();
  }
}
