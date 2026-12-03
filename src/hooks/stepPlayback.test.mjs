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
const { phaseAfterControlTap, phaseAfterPlayerChange, phaseAfterWalkingUpdate, playerCommand } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('requires a walking state before starting playback', () => {
  assert.equal(phaseAfterControlTap('idle'), 'waiting');
  assert.equal(phaseAfterWalkingUpdate('waiting', 'unknown'), 'waiting');
  assert.equal(phaseAfterWalkingUpdate('waiting', 'still'), 'waiting');
  assert.equal(phaseAfterWalkingUpdate('waiting', 'walking'), 'playing');
});

test('pauses only after receiving the native still event', () => {
  assert.equal(phaseAfterWalkingUpdate('playing', 'still'), 'autoPaused');
  assert.equal(phaseAfterWalkingUpdate('playing', 'unknown'), 'playing');
});

test('resumes when native walking detection returns after an automatic pause', () => {
  assert.equal(phaseAfterWalkingUpdate('autoPaused', 'walking'), 'playing');
  assert.equal(phaseAfterWalkingUpdate('autoPaused', 'still'), 'autoPaused');
});

test('walking detection never overrides a manual pause', () => {
  assert.equal(phaseAfterWalkingUpdate('manualPaused', 'walking'), 'manualPaused');
  assert.equal(phaseAfterWalkingUpdate('manualPaused', 'still'), 'manualPaused');
  assert.equal(phaseAfterWalkingUpdate('playing', 'walking', true), 'manualPaused');
  assert.equal(phaseAfterPlayerChange('playing', false, true), 'manualPaused');
  assert.equal(phaseAfterPlayerChange('playing', false, true, 'still'), 'autoPaused');
});

test('reconciles an Android-native automatic pause after the app returns', () => {
  assert.equal(phaseAfterWalkingUpdate('manualPaused', 'still', false), 'autoPaused');
});

test('does not send redundant player commands', () => {
  assert.equal(playerCommand('playing', true, true), null);
  assert.equal(playerCommand('autoPaused', true, false), null);
  assert.equal(playerCommand('manualPaused', true, true), 'pause');
  assert.equal(playerCommand('playing', true, false), 'play');
});

test('treats a lock-screen resume as an explicit resume from a manual pause', () => {
  assert.equal(phaseAfterPlayerChange('manualPaused', true, false), 'playing');
  assert.equal(phaseAfterPlayerChange('autoPaused', true, false), 'autoPaused');
});
