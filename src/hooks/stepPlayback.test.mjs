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
  MAX_PLAY_WITHOUT_STEPS_MS,
  nextMovement,
  nextStepCount,
  phaseAfterControlTap,
  phaseAfterPlayerChange,
  phaseAfterSteps,
  playerCommand,
  rememberStepGap,
  shouldAutoPause,
  stepIdleTimeoutMs,
} = await import(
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

test('waits five seconds on iPhone, which reports steps in batches every few seconds', () => {
  const ios = stepIdleTimeoutMs('ios');
  assert.equal(shouldAutoPause('playing', 10_000, 14_999, ios), false);
  assert.equal(shouldAutoPause('playing', 10_000, 15_000, ios), true);
  assert.equal(stepIdleTimeoutMs('android'), 2_000);
});

test('keeps playing on a phone that reports steps every three seconds', () => {
  let gaps = [];
  for (const gap of [3_000, 2_800, 3_100]) gaps = rememberStepGap(gaps, gap);
  const timeout = stepIdleTimeoutMs('android', gaps);
  assert.equal(timeout, 6_200);
  // The next batch arrives 3.1 s after the previous one: no pause in between.
  assert.equal(shouldAutoPause('playing', 10_000, 13_100, timeout), false);
  // The child really stopped: pause.
  assert.equal(shouldAutoPause('playing', 10_000, 16_200, timeout), true);
});

test('never waits longer than ten seconds, and ignores real stops when learning the gap', () => {
  assert.equal(stepIdleTimeoutMs('android', [8_000]), 10_000);
  assert.deepEqual(rememberStepGap([2_000], 30_000), [2_000]);
  assert.deepEqual(rememberStepGap([1, 2, 3, 4], 5), [2, 3, 4, 5]);
});

// Feeds accelerometer samples at 10 per second and returns which samples counted as walking movement.
function movementFor(magnitudes) {
  let filter = null;
  return magnitudes.map((magnitude) => {
    const next = nextMovement(filter, 0, 0, magnitude);
    filter = next.filter;
    return next.moving;
  });
}

test('sees walking in the accelerometer, but not a phone that is held still or only turned', () => {
  // Held still in a hand: a few thousandths of a g of noise.
  const still = Array.from({ length: 50 }, (_, i) => 1 + 0.01 * Math.sin(i * 2.3));
  assert.equal(movementFor(still).some(Boolean), false);
  // Turned around without walking: gravity moves between the axes, the total stays 1 g.
  let filter = null;
  for (let i = 0; i < 50; i++) {
    const angle = i / 10;
    const next = nextMovement(filter, Math.sin(angle), 0, Math.cos(angle));
    filter = next.filter;
    assert.equal(next.moving, false);
  }
  // Walking with the phone in a hand: about two steps per second, the total bobs by 0.15 g.
  const walking = Array.from({ length: 50 }, (_, i) => 1 + 0.15 * Math.sin((2 * Math.PI * 2 * i) / 10 + 0.5));
  const moving = movementFor([...walking, ...still]);
  assert.equal(moving.slice(10, 50).every(Boolean), true);
  // Standing still again: no movement after about a second.
  assert.equal(moving.slice(60).some(Boolean), false);
});

test('keeps playing while the phone still moves like walking, even when the iPhone reports no steps yet', () => {
  // 12 s after the last steps, but the phone moved 0.5 s ago: the child is still walking.
  assert.equal(shouldAutoPause('playing', 10_000, 22_000, 5_000, 21_500), false);
  // The phone stopped moving 2 s ago: pause.
  assert.equal(shouldAutoPause('playing', 10_000, 22_000, 5_000, 20_000), true);
  // Movement alone never keeps the book playing longer than this without any step.
  assert.equal(shouldAutoPause('playing', 10_000, 10_000 + MAX_PLAY_WITHOUT_STEPS_MS, 5_000, 10_000 + MAX_PLAY_WITHOUT_STEPS_MS), true);
  // Without a movement sensor (Android), only the steps count.
  assert.equal(shouldAutoPause('playing', 10_000, 15_000, 5_000, null), true);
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

test('pauses the player as soon as walking stops, and plays only while walking', () => {
  assert.equal(playerCommand('autoPaused', true, true), 'pause');
  assert.equal(playerCommand('manualPaused', true, true), 'pause');
  assert.equal(playerCommand('waiting', true, true), 'pause');
  assert.equal(playerCommand('idle', true, true), 'pause');
  assert.equal(playerCommand('playing', false, true), 'pause');
  assert.equal(playerCommand('playing', true, false), 'play');
  assert.equal(playerCommand('playing', true, true), null);
  assert.equal(playerCommand('autoPaused', true, false), null);
});

test('treats only player changes the app did not ask for as lock-screen taps', () => {
  assert.equal(phaseAfterPlayerChange('playing', false, true), 'manualPaused');
  assert.equal(phaseAfterPlayerChange('autoPaused', true, false), 'playing');
  assert.equal(phaseAfterPlayerChange('manualPaused', true, false), 'playing');
  // The app paused itself, and the child walked on before the player reported the pause.
  assert.equal(phaseAfterPlayerChange('playing', false, false), 'playing');
  // The app started playing, and walking stopped before the player reported it.
  assert.equal(phaseAfterPlayerChange('autoPaused', true, true), 'autoPaused');
});
