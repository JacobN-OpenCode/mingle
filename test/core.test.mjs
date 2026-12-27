import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { applyPatches } = require('../src/patches.cjs');
const { brandFiles, brandText } = require('../src/brand.cjs');
const { openSettings, DEFAULTS } = require('../src/settings.cjs');
const { parseTheme, themeToCss, openThemes } = require('../src/themes.cjs');

const tempDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mingle-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('patches apply once, and only to their own file', () => {
  const list = [{ id: 'a', file: 'a.js', find: /old/g, replace: '$&new' }];
  assert.equal(applyPatches('a.js', 'x old', { list }).source, 'x $&new');
  assert.deepEqual(applyPatches('b.js', 'old', { list }), { source: 'old', results: [] });
});

test('an optional patch that stops matching switches off', () => {
  const list = [{ id: 'a', file: 'a.js', find: /old/g, replace: 'new' }];
  for (const source of ['none', 'old old']) {
    const patched = applyPatches('a.js', source, { list });
    assert.equal(patched.source, source);
    assert.equal(patched.results[0].ok, false);
  }
});

test('a required patch that stops matching blocks the launch, even in safe mode', () => {
  const list = [{ id: 'a', file: 'a.js', required: true, find: /old/g, replace: 'new' }];
  assert.throws(() => applyPatches('a.js', 'none', { list, safeMode: true }), /Required patch "a"/);
});

test('safe mode skips optional patches', () => {
  const list = [{ id: 'a', file: 'a.js', find: /old/g, replace: 'new' }];
  assert.equal(applyPatches('a.js', 'old', { list, safeMode: true }).source, 'old');
});

test('a patch can use names from elsewhere, and switches off if one is missing', () => {
  const list = [{ id: 'a', file: 'a.js', find: /old/g, names: { name: /let (\w+)/g }, replace: ([old], { name }) => `${old}(${name[1]})` }];
  assert.equal(applyPatches('a.js', 'let b;old', { list }).source, 'let b;old(b)');
  assert.deepEqual(applyPatches('a.js', 'old', { list }), { source: 'old', results: [{ id: 'a', ok: false, off: 'name: 0 matches' }] });
});

test('only text about the app is renamed, never about the Signal service', () => {
  assert.equal(brandText('icu:signalDesktop', 'Signal Desktop'), 'Mingle');
  assert.equal(brandText('icu:appMenuQuit', 'Quit Signal'), 'Quit Mingle');
  const warning = 'Don’t respond to chats from Signal';
  assert.equal(brandText('icu:SafetyTipsModal__TipTitle--DontRespond', warning), warning);
});

test('only logo files are swapped, and refused requests stay refused', () => {
  const asar = path.resolve('app.asar');
  const load = (result) => brandFiles(asar, (_request, callback) => callback(result))({}, (value) => (load.result = value)) ?? load.result;
  assert.equal(path.basename(load({ path: path.join(asar, 'images/signal-logo.svg') }).path), 'mark.svg');
  assert.deepEqual(load({ path: path.join(asar, 'images/read.svg') }), { path: path.join(asar, 'images/read.svg') });
  assert.deepEqual(load({ error: -10 }), { error: -10 });
});

test('settings survive a restart and ignore values of the wrong type', (t) => {
  const file = path.join(tempDir(t), 'mingle.json');
  openSettings(file).update({ theme: 'forest' });
  assert.equal(openSettings(file).get().theme, 'forest');
  fs.writeFileSync(file, '{"theme": 5, "customCss": "a{}", "extra": 1}');
  assert.deepEqual(openSettings(file).get(), { ...DEFAULTS, customCss: 'a{}' });
});

test('a broken settings file is kept and defaults are used', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'mingle.json');
  fs.writeFileSync(file, '{oops');
  assert.deepEqual(openSettings(file).get(), DEFAULTS);
  assert.equal(fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'utf8'), '{oops');
});

test('themes only apply in their own mode', () => {
  const css = (mode) => themeToCss(parseTheme(JSON.stringify({ name: 'A', mode, vars: { '--a': 'red' } })));
  assert.match(css('dark'), /^body\.dark-theme \{\n {2}--a: red !important;/);
  assert.match(css(undefined), /^:root, body \{/);
});

test('bad themes are refused', () => {
  for (const theme of [null, {}, { name: ' ' }, { name: 'A', mode: 'blue' }, { name: 'A', vars: { a: 'red' } }, { name: 'A', vars: { '--a': 'red;}' } }, { name: 'A', css: [1] }])
    assert.throws(() => parseTheme(JSON.stringify(theme)));
});

test('themes can be imported and removed, but built-in ones stay', (t) => {
  const themes = openThemes(path.join(tempDir(t), 'themes'));
  const builtIn = themes.list().length;
  assert.equal(builtIn, 3);
  const id = themes.add('{"name": "../My Theme!"}');
  assert.equal(id, 'user-my-theme');
  assert.equal(themes.find(id).name, '../My Theme!');
  themes.remove(id);
  themes.remove('midnight');
  assert.equal(themes.list().length, builtIn);
});
