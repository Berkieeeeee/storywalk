import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = await readFile(new URL('./stepPlayback.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { nextStepCount, phaseAfterControlTap, phaseAfterSteps, shouldAutoPause } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

test('requires three new steps before starting playback', () => {
  assert.deepEqual(phaseAfterSteps('waiting', 0, 2), { phase: 'waiting', pendingSteps: 2 });
  assert.deepEqual(phaseAfterSteps('waiting', 2, 1), { phase: 'playing', pendingSteps: 3 });
});

test('pauses only after two seconds without steps and resumes on movement', () => {
  assert.equal(shouldAutoPause('playing', 10_000, 11_999), false);
  assert.equal(shouldAutoPause('playing', 10_000, 12_000), true);
  assert.deepEqual(phaseAfterSteps('autoPaused', 3, 1), { phase: 'playing', pendingSteps: 3 });
});

test('playback control cycles from idle to waiting and active states back to idle', () => {
  assert.equal(phaseAfterControlTap('idle'), 'waiting');
  assert.equal(phaseAfterControlTap('waiting'), 'idle');
  assert.equal(phaseAfterControlTap('playing'), 'idle');
  assert.equal(phaseAfterControlTap('autoPaused'), 'idle');
});

test('ignores a sensor count that falls or repeats, preventing step-count jitter duplicates', () => {
  const first = nextStepCount(0, 1);
  assert.deepEqual(first, { highestCount: 1, delta: 1 });
  assert.deepEqual(nextStepCount(first.highestCount, 0), { highestCount: 1, delta: 0 });
  assert.deepEqual(nextStepCount(first.highestCount, 1), { highestCount: 1, delta: 0 });
  assert.deepEqual(nextStepCount(first.highestCount, 2), { highestCount: 2, delta: 1 });
});
