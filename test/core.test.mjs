import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { applyPatches } = require('../src/patches.cjs');
const { brandFiles, brandText } = require('../src/brand.cjs');
const { pickSignal, saveCopy } = require('../src/signal.cjs');
const { createUpdater } = require('../src/updates.cjs');
const { toMingle, toSignal } = require('../src/links.cjs');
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

test('only notification links are swapped, both ways', () => {
  for (const link of ['://show-conversation?token=a%3Db', '://start-call-lobby?token=a', '://show-window', '://show-window/', '://cancel-presenting']) {
    assert.equal(toMingle(`sgnl${link}`), `mingle${link}`);
    assert.equal(toSignal(`mingle${link}`), `sgnl${link}`);
  }
  for (const link of ['mingle://addstickers?pack_id=a&pack_key=b', 'mingle://signal.me/#p/+1', 'mingle://show-window.evil', 'x mingle://show-window', '--safe-mode'])
    assert.equal(toSignal(link), link);
});

test('a Signal update that does not fit falls back to the last version that did', async (t) => {
  const dir = tempDir(t);
  fs.mkdirSync(path.join(dir, 'real'));
  fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'signal'), 'junction');
  const asar = path.join(dir, 'signal/app.asar');
  const folder = path.join(dir, 'copy');
  const settings = openSettings(path.join(dir, 'mingle.json'));
  const release = (version, code) => {
    fs.mkdirSync(path.join(asar, 'bundles'), { recursive: true });
    fs.writeFileSync(path.join(asar, 'package.json'), JSON.stringify({ version }));
    fs.writeFileSync(path.join(asar, 'bundles/main.js'), code);
  };
  const good = 'return!a.app.isPackaged||!b.default.get(`updatesEnabled`)';
  const pick = (electron = '45.8.2') => pickSignal({ folder, settings, electron, needsUpdate: () => new Error('update Mingle') });
  process.env.MINGLE_SIGNAL_ASAR = asar;
  t.after(() => delete process.env.MINGLE_SIGNAL_ASAR);

  release('1.0.0', 'changed');
  assert.throws(() => pick(), /update Mingle/);

  release('1.0.0', good);
  const first = pick();
  assert.deepEqual([first.version, first.isCopy], ['1.0.0', undefined]);
  assert.equal(first.asar, fs.realpathSync(asar));
  settings.update({ signalRan: '1.0.0' });
  await saveCopy({ ...first, electron: '45.8.2' }, folder);

  release('1.1.0', 'changed');
  const copy = pick();
  assert.deepEqual([copy.version, copy.isCopy, copy.skipped], ['1.0.0', true, '1.1.0']);
  assert.throws(() => pick('46.0.0'), /update Mingle/, 'the copy needs a matching Electron too');

  // Once a newer Signal has used the chats, an older one can't open them.
  settings.update({ signalRan: '1.0.5' });
  assert.throws(() => pick(), /update Mingle/);
});

test('updates are offered, checked and refused if the checksum is wrong', async (t) => {
  const setup = Buffer.from('installer');
  const release = { tag_name: 'v0.10.0', assets: [] };
  let status = 200;
  const server = http.createServer((request, response) => {
    response.statusCode = status;
    response.end(request.url === '/latest' ? JSON.stringify(release) : setup);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const digest = `sha256:${crypto.createHash('sha256').update(setup).digest('hex')}`;
  const asset = { name: 'Mingle-Setup-0.10.0.exe', browser_download_url: `${url}/setup`, size: setup.length, digest };
  release.assets = [asset];
  const folder = path.join(tempDir(t), 'update');
  const make = (options) => createUpdater({ fetch, api: `${url}/latest`, version: '0.9.0', platform: 'win32', installed: true, folder, ...options });

  assert.equal((await make({ version: '0.10.0' }).check()).status, 'current');
  assert.equal((await make({ version: '1.0.0' }).check()).status, 'current');
  assert.equal((await make({ installed: false }).check()).status, 'source');
  assert.equal((await make({ platform: 'darwin' }).check()).canInstall, false);

  const updater = make();
  assert.deepEqual(await updater.check(), { status: 'available', version: '0.10.0', canInstall: true });
  assert.deepEqual(fs.readFileSync(await updater.download()), setup);

  for (const wrong of [`sha256:${'0'.repeat(64)}`, undefined]) {
    release.assets = [{ ...asset, digest: wrong }];
    const bad = make();
    await bad.check();
    assert.equal(await bad.download(), undefined);
    assert.equal(bad.state().failed, true);
    assert.equal(fs.existsSync(folder), false);
  }

  status = 404;
  assert.equal((await make().check()).status, 'failed');
});
