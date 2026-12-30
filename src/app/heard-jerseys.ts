import type { Look } from '../domain/progress/wardrobe/look';
import type { JerseyKind } from '../domain/segments/jerseys';

type Dress = (outfit: Look['outfit'], kind: JerseyKind) => Look['outfit'];

/** Les maillots des autres tels que la salle les dit (`jerseys`), posés sur leur tenue à vélo. */
export class HeardJerseys {
  private slots: Record<number, JerseyKind> = {};
  /** La tenue habillée de chaque tenue reçue : la même d'une image à l'autre, la vue ne la redessine pas. */
  private readonly worn = new WeakMap<Look['outfit'], { kind: JerseyKind; outfit: Look['outfit'] }>();

  /** Un message de la salle ; vrai si les maillots ont changé. */
  hear(msg: Record<string, unknown>): boolean {
    const slots = msg.type === 'jerseys' && typeof msg.slots === 'object' ? (msg.slots as Record<number, JerseyKind> | null) : null;
    if (!slots || JSON.stringify(slots) === JSON.stringify(this.slots)) return false;
    this.slots = slots;
    return true;
  }

  /** Le maillot que la salle donne au coureur `slot`. */
  of(slot: number): JerseyKind | undefined {
    return this.slots[slot];
  }

  dress(slot: number, look: Look, dress: Dress): Look {
    const kind = look.sport === 'bike' ? this.slots[slot] : undefined;
    if (!kind) return look;
    let worn = this.worn.get(look.outfit);
    if (worn?.kind !== kind) this.worn.set(look.outfit, (worn = { kind, outfit: dress(look.outfit, kind) }));
    return { ...look, outfit: worn.outfit };
  }
}
