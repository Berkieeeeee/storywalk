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
const {
  isCurrentStepSession,
  isNewStepEvent,
  nextRawStepCount,
  nextStepCount,
  phaseAfterControlTap,
  phaseAfterSteps,
  shouldEndLoopOnAppState,
  shouldAutoPause,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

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
  assert.equal(phaseAfterControlTap('playing'), 'manualPaused');
  assert.equal(phaseAfterControlTap('manualPaused'), 'playing');
  assert.equal(phaseAfterControlTap('autoPaused'), 'idle');
  assert.deepEqual(phaseAfterSteps('manualPaused', 3, 2), {
    phase: 'manualPaused',
    pendingSteps: 3,
  });
});

test('ignores a sensor count that falls or repeats, preventing step-count jitter duplicates', () => {
  const first = nextStepCount(0, 1);
  assert.deepEqual(first, { highestCount: 1, delta: 1 });
  assert.deepEqual(nextStepCount(first.highestCount, 0), { highestCount: 1, delta: 0 });
  assert.deepEqual(nextStepCount(first.highestCount, 1), { highestCount: 1, delta: 0 });
  assert.deepEqual(nextStepCount(first.highestCount, 2), { highestCount: 2, delta: 1 });
});

test('raw Android counter establishes a baseline and ignores resets and repeats', () => {
  assert.deepEqual(nextRawStepCount(null, 120), { lastCount: 120, delta: 0 });
  assert.deepEqual(nextRawStepCount(120, 120), { lastCount: 120, delta: 0 });
  assert.deepEqual(nextRawStepCount(120, 123), { lastCount: 123, delta: 3 });
  assert.deepEqual(nextRawStepCount(123, 2), { lastCount: 2, delta: 0 });
  assert.deepEqual(nextRawStepCount(2, 4), { lastCount: 4, delta: 2 });
});

test('rejects duplicate events and updates from a stale loop session', () => {
  assert.equal(isNewStepEvent(3, 4), true);
  assert.equal(isNewStepEvent(4, 4), false);
  assert.equal(isNewStepEvent(4, 3), false);
  assert.equal(isCurrentStepSession('session-2', 'session-2'), true);
  assert.equal(isCurrentStepSession('session-2', 'session-1'), false);
  assert.equal(isCurrentStepSession(null, 'session-1'), false);
});

test('keeps an Android loop alive in background but stops it on iOS', () => {
  assert.equal(shouldEndLoopOnAppState('android', 'background'), false);
  assert.equal(shouldEndLoopOnAppState('android', 'inactive'), false);
  assert.equal(shouldEndLoopOnAppState('ios', 'background'), true);
  assert.equal(shouldEndLoopOnAppState('ios', 'inactive'), true);
  assert.equal(shouldEndLoopOnAppState('android', 'active'), false);
});
