import { describe, expect, it, vi } from 'vitest';
import { GpuTaskQueue } from './gpu-task-queue';

describe('GpuTaskQueue', () => {
  it('attend la fin des compilations en cours avant de détruire le moteur', async () => {
    const queue = new GpuTaskQueue();
    let finish!: () => void;
    const compilation = queue.track(() => new Promise<void>((resolve) => (finish = resolve)));
    const dispose = vi.fn();
    queue.close(dispose);

    expect(dispose).not.toHaveBeenCalled();
    finish();
    await compilation;
    await Promise.resolve();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('détruit le moteur même si une compilation échoue', async () => {
    const queue = new GpuTaskQueue();
    const dispose = vi.fn();
    const compilation = queue.track(() => Promise.reject(new Error('GPU validation')));
    queue.close(dispose);

    await expect(compilation).rejects.toThrow('GPU validation');
    await Promise.resolve();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('refuse toute nouvelle compilation après fermeture', async () => {
    const queue = new GpuTaskQueue();
    queue.close(() => {});
    expect(() => queue.track(() => Promise.resolve())).toThrow('file de tâches GPU fermée');
  });
});
