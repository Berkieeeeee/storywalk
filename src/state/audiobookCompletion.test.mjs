import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = await readFile(new URL('./audiobookCompletion.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { hasReachedAudiobookCompletionThreshold } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

test('marks a book complete at 95 percent', () => {
  assert.equal(hasReachedAudiobookCompletionThreshold(95, 100), true);
});

test('does not complete a book before 95 percent', () => {
  assert.equal(hasReachedAudiobookCompletionThreshold(94.9, 100), false);
});

test('requires a valid positive duration', () => {
  assert.equal(hasReachedAudiobookCompletionThreshold(100, 0), false);
  assert.equal(hasReachedAudiobookCompletionThreshold(Number.NaN, 100), false);
});
