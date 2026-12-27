// Checks that Mingle still fits a Signal build: node scripts/check-signal.mjs [app.asar] [electron binary]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findAsar } = require('../src/signal.cjs');
const { patches, applyPatches } = require('../src/patches.cjs');
const { IMAGES, TEXT } = require('../src/brand.cjs');
const { openThemes } = require('../src/themes.cjs');

const asarPath = process.argv[2] ?? findAsar();
const asar = fs.readFileSync(asarPath);
const header = JSON.parse(asar.toString('utf8', 16, 16 + asar.readUInt32LE(12)));
const read = (file) => {
  const entry = file.split('/').reduce((node, name) => node?.files?.[name], header);
  if (!entry) return '';
  const from = 8 + asar.readUInt32LE(4) + Number(entry.offset);
  return asar.toString('utf8', from, from + entry.size);
};

const problems = [];
for (const file of new Set(patches.map((patch) => patch.file))) {
  try {
    for (const { id, ok, off } of applyPatches(file, read(file)).results) if (!ok) problems.push(`patch "${id}" does not fit ${file} (${off})`);
  } catch (error) {
    problems.push(error.message);
  }
}

for (const file of [...Object.keys(IMAGES), 'images/tray-icons/base/signal-tray-icon-32x32-base.png']) {
  if (!read(file)) problems.push(`missing ${file}`);
}
const keys = JSON.parse(read('_locales/keys.json'));
for (const key of TEXT) if (!keys.includes(key)) problems.push(`missing text ${key}`);

const css = read('stylesheets/manifest.css') + read('stylesheets/tailwind.css');
for (const { id, vars } of openThemes('').list()) {
  for (const name of Object.keys(vars)) if (!css.includes(`${name}:`)) problems.push(`theme "${id}" uses missing ${name}`);
}

const binary = process.argv[3] ?? (process.platform === 'win32' ? path.join(path.dirname(asarPath), '../Signal.exe') : undefined);
const ours = require('../package.json').devDependencies.electron;
const theirs = binary && fs.readFileSync(binary).toString('latin1').match(/Electron\/(\d+\.\d+\.\d+)/)?.[1];
if (binary && !theirs) problems.push('could not find which Electron version Signal uses');
if (theirs && theirs !== ours) problems.push(`Signal uses Electron ${theirs}, Mingle uses ${ours}`);

const { version } = JSON.parse(read('package.json'));
console.log(`Signal ${version}, Electron ${theirs ?? 'not checked'}`);
if (process.env.GITHUB_OUTPUT && theirs && theirs !== ours) fs.appendFileSync(process.env.GITHUB_OUTPUT, `electron=${theirs}\nsignal=${version}\n`);
for (const problem of problems) console.error(`- ${problem}`);
console.log(problems.length ? 'Mingle needs an update' : 'Mingle fits this version');
process.exit(problems.length ? 1 : 0);
