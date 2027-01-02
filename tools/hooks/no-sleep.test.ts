import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HOOK = fileURLToPath(new URL('./no-sleep.mjs', import.meta.url));
const run = (command: string) => spawnSync('node', [HOOK], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8' });

describe('le hook sans sleep', () => {
  it.each([
    'sleep 590; tail -8 build.log',
    'npm run build && sleep 60',
    'cd /tmp\nsleep 240\ncat log',
    'sleep 5m',
    'sleep $DELAI; cat log',
    'nohup sleep 100 &',
    'for f in a b; do echo $f; done; sleep 30',
  ])('refuse %j', (command) => {
    const { status, stderr } = run(command);
    expect(status).toBe(2);
    expect(stderr).toContain('run_in_background');
  });

  it.each([
    'ls -l',
    'npx vite & sleep 3; curl -s localhost:5173',
    'until [ -f out.glb ]; do sleep 30; done',
    'for i in 1 2 3; do git push && break; sleep 60; done',
    'git commit -m "plus de sleep 600"',
    "cat > run.sh <<'EOF'\nsleep 600\nEOF",
    'echo ok # sleep 600',
    'grep -rn sleep src',
  ])('laisse passer %j', (command) => {
    expect(run(command).status).toBe(0);
  });
});
