import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = await readFile(new URL('./audiobookUnlocks.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { getUnlockedAudiobookIds } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

const books = [{ id: 'one' }, { id: 'two' }, { id: 'three' }];

test('unlocks only the first allowed book initially', () => {
  assert.deepEqual([...getUnlockedAudiobookIds(books, new Set(), new Set())], ['one']);
});

test('unlocks the next allowed book after the previous book is completed', () => {
  assert.deepEqual([...getUnlockedAudiobookIds(books, new Set(), new Set(['one']))], ['one', 'two']);
});

test('skips books blocked by a parent when deciding which book comes next', () => {
  assert.deepEqual([...getUnlockedAudiobookIds(books, new Set(['two']), new Set(['one']))], ['one', 'three']);
});
