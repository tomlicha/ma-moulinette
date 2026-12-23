/** Les particules de la fête d'un niveau : des gerbes qui s'ouvrent l'une après l'autre et une pluie de confettis. Sans DOM. */

export interface Spark {
  kind: 'spark' | 'confetti';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  angle: number;
  spin: number;
  color: string;
}

export interface FireworksOptions {
  width: number;
  height: number;
  bursts: number;
  confetti: number;
  random?: () => number;
}

const COLORS = ['#FFE45C', '#FFC21A', '#FF9F00', '#FF2D55', '#2E9BFF', '#1FE07F', '#FFFFFF'];
const PER_BURST = 48;
/** Les gerbes partent sur cette durée, en s. */
const BURST_SPAN_S = 3.4;

export class Fireworks {
  private readonly random: () => number;
  private sparks: Spark[] = [];
  private t = 0;
  private fired = 0;
  private started = false;
  /** Les vitesses suivent la hauteur de la vue : le même dessin sur un téléphone et sur un grand écran. */
  private readonly k: number;

  constructor(private readonly opts: FireworksOptions) {
    this.random = opts.random ?? Math.random;
    this.k = opts.height / 400;
  }

  get done(): boolean {
    return this.started && this.fired >= this.opts.bursts && this.sparks.length === 0;
  }

  step(dtS: number): readonly Spark[] {
    if (!this.started) {
      this.started = true;
      for (let i = 0; i < this.opts.confetti; i++) this.sparks.push(this.confetto());
    }
    while (this.fired < this.opts.bursts && this.t >= (this.fired * BURST_SPAN_S) / this.opts.bursts) {
      this.burst();
      this.fired++;
    }
    this.t += dtS;
    for (const s of this.sparks) {
      s.age += dtS;
      if (s.kind === 'spark') {
        const drag = Math.max(0, 1 - 1.6 * dtS);
        s.vx *= drag;
        s.vy = s.vy * drag + 140 * this.k * dtS;
      }
      s.x += s.vx * dtS;
      s.y += s.vy * dtS;
      s.angle += s.spin * dtS;
    }
    this.sparks = this.sparks.filter((s) => s.age < s.life && s.y < this.opts.height + 20);
    return this.sparks;
  }

  private burst(): void {
    const x = this.opts.width * (0.15 + 0.7 * this.random());
    const y = this.opts.height * (0.15 + 0.3 * this.random());
    const color = COLORS[(this.fired * 3 + Math.floor(this.random() * COLORS.length)) % COLORS.length]!;
    for (let i = 0; i < PER_BURST; i++) {
      const a = (i / PER_BURST) * Math.PI * 2 + this.random() * 0.2;
      const speed = (110 + 150 * this.random()) * this.k;
      this.sparks.push({ kind: 'spark', x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, age: 0, life: 1.1 + 0.6 * this.random(), size: 2 + 2 * this.random(), angle: 0, spin: 0, color });
    }
  }

  private confetto(): Spark {
    return {
      kind: 'confetti',
      x: this.opts.width * this.random(),
      y: -this.opts.height * 0.5 * this.random(),
      vx: (this.random() - 0.5) * 60 * this.k,
      vy: (90 + 80 * this.random()) * this.k,
      age: 0,
      life: 3.5 + 1.5 * this.random(),
      size: 6 + 5 * this.random(),
      angle: this.random() * Math.PI,
      spin: (this.random() - 0.5) * 10,
      color: COLORS[Math.floor(this.random() * COLORS.length)]!,
    };
  }
}
