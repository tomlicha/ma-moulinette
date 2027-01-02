/** Suit les tâches GPU asynchrones et diffère la destruction du moteur jusqu'à leur résolution. */
export class GpuTaskQueue {
  private readonly pending = new Set<Promise<unknown>>();
  private closed = false;

  track<T>(start: () => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('file de tâches GPU fermée');
    const task = start();
    this.pending.add(task);
    const settled = () => this.pending.delete(task);
    // Gérer les deux issues sans créer une promesse rejetée orpheline (contrairement à un .finally() ignoré).
    void task.then(settled, settled);
    return task;
  }

  close(dispose: () => void): void {
    if (this.closed) return;
    this.closed = true;
    void Promise.allSettled([...this.pending]).then(dispose);
  }
}
