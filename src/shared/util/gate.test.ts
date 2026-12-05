import { describe, expect, it } from 'vitest';
import { Gate } from './gate';

describe('Gate', () => {
  it('ne laisse passer qu’une fois ouverte, et le reste ensuite', async () => {
    const gate = new Gate();
    let passed = 0;
    void gate.opened.then(() => passed++);
    await Promise.resolve();
    expect(passed).toBe(0);
    gate.open();
    gate.open();
    await gate.opened;
    await gate.opened.then(() => passed++);
    expect(passed).toBe(2);
  });
});
